// Import fra nettverksdeling (SMB) med en falsk SMB-klient: struktur, duplikater, kvote, avbryt og stirensing.
import { readFileSync, statSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, enc, makeApp, setupAdmin, type TestApp } from './helpers.js';
import { SmbFeil, lesAdresse, lesLs, renSti, type SmbKlient, type SmbMål, type SmbOppføring } from '../src/smb/klient.js';
import { SmbKrypto } from '../src/routes/smb.js';

/** En deling i minnet. Nøkkel: sti i delingen (`/a/b.txt`). Mapper har data = null. */
class FalskDeling implements SmbKlient {
  filer = new Map<string, { data: Buffer | null; mtime: number }>();
  /** Stier som feiler ved nedlasting. */
  feiler = new Set<string>();
  /** Navn som returneres i lista for roten i tillegg (for å teste stirensing). */
  ekstraNavn: SmbOppføring[] = [];
  /** Venter før hver nedlasting til denne er løst (for avbryt). */
  vent: Promise<void> | null = null;
  hentet: string[] = [];
  sist: SmbMål | null = null;

  legg(sti: string, innhold: string | Buffer | null, mtime = Date.UTC(2024, 0, 2, 3, 4, 5)) {
    const deler = sti.split('/').filter(Boolean);
    for (let i = 1; i < deler.length; i++) {
      const m = '/' + deler.slice(0, i).join('/');
      if (!this.filer.has(m)) this.filer.set(m, { data: null, mtime });
    }
    this.filer.set(sti, { data: innhold === null ? null : Buffer.from(innhold), mtime });
  }

  async tilgjengelig() {
    return true;
  }

  private sjekk(m: SmbMål) {
    this.sist = m;
    if (m.passord === 'feil') throw new SmbFeil('Feil brukernavn eller passord', 'NT_STATUS_LOGON_FAILURE');
  }

  async liste(m: SmbMål, sti: string): Promise<SmbOppføring[]> {
    this.sjekk(m);
    if (sti !== '/' && this.filer.get(sti)?.data !== null) throw new SmbFeil('Mappa finnes ikke i delingen', 'NT_STATUS_OBJECT_PATH_NOT_FOUND');
    const pre = sti === '/' ? '/' : sti + '/';
    const ut: SmbOppføring[] = [];
    for (const [p, f] of this.filer) {
      if (!p.startsWith(pre) || p.slice(pre.length).includes('/')) continue;
      ut.push({ navn: p.slice(pre.length), type: f.data === null ? 'folder' : 'file', size: f.data?.length ?? 0, mtime: f.mtime });
    }
    return sti === '/' ? [...ut, ...this.ekstraNavn] : ut;
  }

  async hent(m: SmbMål, sti: string, lokal: string, signal?: AbortSignal): Promise<void> {
    this.sjekk(m);
    if (this.vent) {
      await Promise.race([this.vent, new Promise((_, nei) => {
        if (signal?.aborted) nei(new SmbFeil('Avbrutt', 'AVBRUTT'));
        signal?.addEventListener('abort', () => nei(new SmbFeil('Avbrutt', 'AVBRUTT')));
      })]);
    }
    if (this.feiler.has(sti)) throw new SmbFeil('Ingen tilgang. Brukeren har ikke lov til å lese dette.', 'NT_STATUS_ACCESS_DENIED');
    const f = this.filer.get(sti);
    if (!f?.data) throw new SmbFeil('Finnes ikke i delingen', 'NT_STATUS_OBJECT_NAME_NOT_FOUND');
    this.hentet.push(sti);
    await writeFile(lokal, f.data);
  }
}

const vent = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('import fra nettverksdeling (SMB)', () => {
  let t: TestApp;
  const smb = new FalskDeling();
  const kobling = { adresse: '//192.168.1.20/deling', brukernavn: 'kari', passord: 'hemmelig-smb', domene: '' };

  const ferdig = async (id: string, token?: string) => {
    for (let i = 0; i < 200; i++) {
      const r = await t.api('GET', `/api/smb/jobber/${id}`, undefined, token);
      if (!['skanner', 'kopierer'].includes(r.json.status)) return r.json;
      await vent(20);
    }
    throw new Error('jobben ble aldri ferdig: ' + JSON.stringify((await t.api('GET', `/api/smb/jobber/${id}`, undefined, token)).json));
  };
  const liste = async (path: string, token?: string) => (await t.api('GET', `/api/files?path=${enc(path)}`, undefined, token)).json;

  beforeAll(async () => {
    t = await makeApp({ smbKlient: smb });
    await setupAdmin(t);
    smb.legg('/Bilder/2024/sommer.jpg', 'sol og sommer', Date.UTC(2024, 6, 1, 12, 0, 0));
    smb.legg('/Bilder/2024/vinter.jpg', 'snø');
    smb.legg('/Bilder/tom', null);
    smb.legg('/Dokumenter/rapport.pdf', 'pdf-innhold');
    smb.legg('/Dokumenter/Thumbs.db', 'skal ikke med');
    smb.legg('/notat.txt', 'hei');
  });
  afterAll(async () => {
    await t.stop();
  });

  it('krever innlogging', async () => {
    expect((await t.api('POST', '/api/smb/test', kobling, '')).status).toBe(401);
    expect((await t.api('GET', '/api/smb/jobber', undefined, '')).status).toBe(401);
  });

  it('tester tilkoblingen og gir norske feil', async () => {
    const ok = await t.api('POST', '/api/smb/test', kobling);
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({ ok: true, deling: 'deling', adresse: '//192.168.1.20/deling' });
    expect(smb.sist).toMatchObject({ vert: '192.168.1.20', deling: 'deling', brukernavn: 'kari' });
    const feil = await t.api('POST', '/api/smb/test', { ...kobling, passord: 'feil' });
    expect(feil.status).toBe(502);
    expect(feil.json.error).toBe('Feil brukernavn eller passord');
    expect((await t.api('POST', '/api/smb/test', { ...kobling, adresse: 'http://192.168.1.20/deling' })).status).toBe(400);
    expect((await t.api('POST', '/api/smb/test', { ...kobling, passord: 'a\nb' })).status).toBe(400);
  });

  it('blar i delingen: mapper først, med størrelser', async () => {
    const r = await t.api('POST', '/api/smb/bla', { ...kobling, sti: '/Bilder/2024' });
    expect(r.status).toBe(200);
    expect(r.json.oppføringer.map((e: any) => [e.navn, e.type, e.size, e.sti])).toEqual([
      ['sommer.jpg', 'file', 13, '/Bilder/2024/sommer.jpg'],
      ['vinter.jpg', 'file', 4, '/Bilder/2024/vinter.jpg'],
    ]);
    const rot = await t.api('POST', '/api/smb/bla', { ...kobling });
    expect(rot.json.oppføringer.map((e: any) => e.navn)).toEqual(['Bilder', 'Dokumenter', 'notat.txt']);
    expect((await t.api('POST', '/api/smb/bla', { ...kobling, sti: '/Bilder/../../etc' })).status).toBe(400);
  });

  it('importerer med mappestruktur og endringstid', async () => {
    const r = await t.api('POST', '/api/smb/import', { ...kobling, utvalg: ['/Bilder', '/notat.txt'] });
    expect(r.status).toBe(202);
    expect(r.json.jobb.mål.path).toBe('/deling');
    const j = await ferdig(r.json.jobb.id);
    expect(j).toMatchObject({ status: 'ferdig', filer_totalt: 3, filer_ferdig: 3, filer_hoppet: 0, filer_feilet: 0, byte_totalt: 20, byte_ferdig: 20 });
    expect((await liste('/deling')).entries.map((e: any) => e.name).sort()).toEqual(['Bilder', 'notat.txt']);
    expect((await liste('/deling/Bilder')).entries.map((e: any) => e.name).sort()).toEqual(['2024', 'tom']);
    const sommer = (await liste('/deling/Bilder/2024')).entries.find((e: any) => e.name === 'sommer.jpg');
    expect(sommer.mtime).toBe(Date.UTC(2024, 6, 1, 12, 0, 0));
    const disk = join(t.dir, 'filer', 'kari', 'deling', 'Bilder', '2024', 'sommer.jpg');
    expect(readFileSync(disk, 'utf8')).toBe('sol og sommer');
    expect(statSync(disk).mtimeMs).toBe(Date.UTC(2024, 6, 1, 12, 0, 0));
  });

  it('hopper over like filer, og lagrer endrede som «navn (2)»', async () => {
    smb.legg('/notat.txt', 'hei, endret', Date.UTC(2025, 0, 1));
    smb.hentet = [];
    const r = await t.api('POST', '/api/smb/import', { ...kobling, utvalg: ['/Bilder', '/notat.txt'] });
    const j = await ferdig(r.json.jobb.id);
    expect(j).toMatchObject({ status: 'ferdig', filer_ferdig: 1, filer_hoppet: 2 });
    expect(smb.hentet).toEqual(['/notat.txt']);
    const navn = (await liste('/deling')).entries.map((e: any) => e.name).sort();
    expect(navn).toEqual(['Bilder', 'notat (2).txt', 'notat.txt']);
    // Tredje gang: «notat (2).txt» er lik, så ingenting hentes.
    smb.hentet = [];
    const j3 = await ferdig((await t.api('POST', '/api/smb/import', { ...kobling, utvalg: ['/notat.txt'] })).json.jobb.id);
    expect(j3).toMatchObject({ filer_ferdig: 0, filer_hoppet: 1 });
    expect(smb.hentet).toEqual([]);
  });

  it('«erstatt» gir en ny versjon i stedet for en kopi', async () => {
    smb.legg('/notat.txt', 'hei, endret igjen', Date.UTC(2025, 5, 1));
    const j = await ferdig((await t.api('POST', '/api/smb/import', { ...kobling, utvalg: ['/notat.txt'], erstatt: true })).json.jobb.id);
    expect(j).toMatchObject({ status: 'ferdig', filer_ferdig: 1 });
    const filer = (await liste('/deling')).entries.filter((e: any) => e.name.startsWith('notat'));
    expect(filer.length).toBe(2);
    const v = await t.api('GET', `/api/files/versions?path=${enc('/deling/notat.txt')}`);
    expect(v.json.versions.length).toBe(1);
  });

  it('fortsetter når én fil feiler, og lister feilen', async () => {
    smb.feiler.add('/Dokumenter/rapport.pdf');
    smb.legg('/Dokumenter/annet.txt', 'annet');
    const j = await ferdig((await t.api('POST', '/api/smb/import', { ...kobling, utvalg: ['/Dokumenter'], mal_id: 'root' })).json.jobb.id);
    expect(j.status).toBe('ferdig');
    expect(j.filer_ferdig).toBe(1);
    expect(j.filer_feilet).toBe(1);
    expect(j.feil).toEqual([{ sti: '/Dokumenter/rapport.pdf', melding: 'Ingen tilgang. Brukeren har ikke lov til å lese dette.' }]);
    // Thumbs.db fra Windows tas ikke med.
    expect((await liste('/Dokumenter')).entries.map((e: any) => e.name)).toEqual(['annet.txt']);
    smb.feiler.clear();
  });

  it('renser stier: avviser «..» i utvalget og hopper over ugyldige navn fra delingen', async () => {
    for (const s of ['/../hemmelig', '..\\..\\etc', 'C:/Windows', '/a*b']) {
      const r = await t.api('POST', '/api/smb/import', { ...kobling, utvalg: [s] });
      expect(r.status, s).toBe(400);
    }
    smb.ekstraNavn = [
      { navn: '..', type: 'folder', size: 0, mtime: 0 },
      { navn: 'a/../../ut.txt', type: 'file', size: 3, mtime: 0 },
      { navn: 'ond\\sti.txt', type: 'file', size: 3, mtime: 0 },
    ];
    const r = await t.api('POST', '/api/smb/import', { ...kobling, utvalg: ['/'], mappe_navn: 'Rensing' });
    const j = await ferdig(r.json.jobb.id);
    smb.ekstraNavn = [];
    expect(j.status).toBe('ferdig');
    expect(j.feil.map((f: any) => f.melding)).toEqual(['Ugyldig navn, hoppet over', 'Ugyldig navn, hoppet over']);
    expect(j.feil.length).toBe(2);
    expect((await liste('/Rensing')).entries.map((e: any) => e.name).sort()).toEqual(['Bilder', 'Dokumenter', 'notat.txt']);
  });

  it('stopper med en tydelig melding når lagringsgrensen er nådd', async () => {
    const ola = await addUser(t, 'ola');
    await t.api('PATCH', `/api/admin/users/${ola.user.id}`, { quota_bytes: 15 });
    const r = await t.api('POST', '/api/smb/import', { ...kobling, utvalg: ['/Bilder'] }, ola.token);
    const j = await ferdig(r.json.jobb.id, ola.token);
    expect(j.status).toBe('kvote');
    expect(j.melding).toMatch(/Lagringsgrensen er nådd/);
    expect(j.filer_ferdig).toBe(1);
  });

  it('kan avbrytes', async () => {
    let slipp!: () => void;
    smb.vent = new Promise((r) => (slipp = r));
    const r = await t.api('POST', '/api/smb/import', { ...kobling, utvalg: ['/Bilder'], mappe_navn: 'Avbrutt' });
    // Bare én import om gangen per bruker.
    expect((await t.api('POST', '/api/smb/import', { ...kobling, utvalg: ['/notat.txt'] })).status).toBe(409);
    for (let i = 0; i < 100 && (await t.api('GET', `/api/smb/jobber/${r.json.jobb.id}`)).json.status !== 'kopierer'; i++) await vent(10);
    const a = await t.api('DELETE', `/api/smb/jobber/${r.json.jobb.id}`);
    expect(a.status).toBe(200);
    const j = await ferdig(r.json.jobb.id);
    expect(j.status).toBe('avbrutt');
    expect(j.filer_ferdig).toBe(0);
    smb.vent = null;
    slipp();
    // En annen bruker ser ikke jobben.
    const per = await addUser(t, 'per');
    expect((await t.api('GET', `/api/smb/jobber/${r.json.jobb.id}`, undefined, per.token)).status).toBe(404);
  });

  it('har grenser for antall filer per jobb', async () => {
    const t2 = await makeApp({ smbKlient: smb, env: { SMB_MAKS_FILER: '1' } });
    await setupAdmin(t2);
    const r = await t2.api('POST', '/api/smb/import', { ...kobling, utvalg: ['/Bilder'] });
    for (let i = 0; i < 100; i++) {
      const j = await t2.api('GET', `/api/smb/jobber/${r.json.jobb.id}`);
      if (j.json.status === 'feilet') {
        expect(j.json.melding).toMatch(/mer enn 1 filer/);
        expect(j.json.filer_ferdig).toBe(0);
        break;
      }
      expect(i).toBeLessThan(99);
      await vent(20);
    }
    await t2.stop();
  });

  it('lagrede delinger: passordet krypteres og sendes aldri tilbake', async () => {
    const r = await t.api('POST', '/api/smb/import', { ...kobling, utvalg: ['/notat.txt'], mappe_navn: 'Lagret', lagre: { navn: 'NAS-en' } });
    expect(r.status).toBe(202);
    expect(r.json.deling).toMatchObject({ navn: 'NAS-en', adresse: '//192.168.1.20/deling', brukernavn: 'kari', har_passord: true, utvalg: ['/notat.txt'] });
    expect(JSON.stringify(r.json)).not.toContain('hemmelig-smb');
    await ferdig(r.json.jobb.id);
    const id = r.json.deling.id;
    const rå = t.app.ctx.db.get<{ passord: string }>('SELECT passord FROM smb_delinger WHERE id = ?', id)!.passord;
    expect(rå).toMatch(/^v1\./);
    expect(rå).not.toContain('hemmelig-smb');
    const alle = await t.api('GET', '/api/smb/delinger');
    expect(alle.json.delinger[0]).toMatchObject({ id, mål: { path: '/Lagret' }, sist_status: 'ferdig' });
    expect(JSON.stringify(alle.json)).not.toContain('hemmelig-smb');

    // Importer på nytt: bare nye og endrede filer hentes, med det lagrede passordet.
    smb.legg('/notat.txt', 'helt nytt', Date.UTC(2026, 0, 1));
    smb.hentet = [];
    const ny = await t.api('POST', `/api/smb/delinger/${id}/import`, { erstatt: true });
    expect(ny.status).toBe(202);
    expect(smb.sist?.passord).toBe('hemmelig-smb');
    const j = await ferdig(ny.json.jobb.id);
    expect(j).toMatchObject({ status: 'ferdig', filer_ferdig: 1 });
    expect(smb.hentet).toEqual(['/notat.txt']);
    // Test og bla med den lagrede delingen.
    expect((await t.api('POST', '/api/smb/test', { deling_id: id })).status).toBe(200);

    // Endre uten passord beholder det; tomt passord fjerner det.
    const p = await t.api('PATCH', `/api/smb/delinger/${id}`, { navn: 'Hjemme-NAS' });
    expect(p.json).toMatchObject({ navn: 'Hjemme-NAS', har_passord: true });
    expect((await t.api('PATCH', `/api/smb/delinger/${id}`, { passord: '' })).json.har_passord).toBe(false);
    // Andre brukere ser den ikke.
    const per = await t.api('POST', '/api/auth/login', { username: 'per', password: 'annet-passord' }, '');
    expect((await t.api('GET', '/api/smb/delinger', undefined, per.json.token)).json.delinger).toEqual([]);
    expect((await t.api('DELETE', `/api/smb/delinger/${id}`, undefined, per.json.token)).status).toBe(404);
    expect((await t.api('DELETE', `/api/smb/delinger/${id}`)).status).toBe(200);
  });

  it('administratoren bestemmer hvem som får bruke funksjonen', async () => {
    const per = (await t.api('POST', '/api/auth/login', { username: 'per', password: 'annet-passord' }, '')).json.token;
    expect((await t.api('GET', '/api/smb', undefined, per)).json).toMatchObject({ tilgjengelig: true, tillatt: true, tilgang: 'alle' });
    expect((await t.api('PUT', '/api/admin/smb', { tilgang: 'admin' }, per)).status).toBe(403);
    expect((await t.api('PUT', '/api/admin/smb', { tilgang: 'admin' })).json.tilgang).toBe('admin');
    expect((await t.api('POST', '/api/smb/test', kobling, per)).status).toBe(403);
    expect((await t.api('GET', '/api/smb', undefined, per)).json.tillatt).toBe(false);
    expect((await t.api('POST', '/api/smb/test', kobling)).status).toBe(200);
    await t.api('PUT', '/api/admin/smb', { tilgang: null });
  });
});

describe('SMB-hjelpere', () => {
  it('leser adresser, og avviser andre protokoller', () => {
    expect(lesAdresse('//192.168.1.20/deling')).toMatchObject({ vert: '192.168.1.20', deling: 'deling', rot: '/' });
    expect(lesAdresse('smb://nas.eksempel.no:4450/Bilder/2024/')).toMatchObject({ vert: 'nas.eksempel.no', port: 4450, deling: 'Bilder', rot: '/2024', visning: '//nas.eksempel.no:4450/Bilder/2024' });
    expect(lesAdresse('\\\\NAS\\Deling med mellomrom')).toMatchObject({ vert: 'nas', deling: 'Deling med mellomrom' });
    for (const s of ['http://nas/deling', 'file:///etc', 'ftp://nas/deling', 'nas/deling', '//nas', '//kari@nas/deling', '//-o/deling', '//nas/-deling', '//nas/deling/../x', '//nas:99999/deling', '//nas/del"ing', '//999.1.1.1/d', '']) {
      expect(() => lesAdresse(s), s).toThrow();
    }
  });

  it('renser stier', () => {
    expect(renSti('')).toBe('/');
    expect(renSti('a\\b//c/./d')).toBe('/a/b/c/d');
    for (const s of ['..', '/a/../b', 'C:', 'a\nb', 'a"b', 'a?b']) expect(() => renSti(s), s).toThrow();
  });

  it('leser utskriften fra smbclient', () => {
    const ut = [
      'Try "help" to get a list of possible commands.',
      '  .                                   D        0  Mon Nov 30 21:18:42 2026',
      '  ..                                  D        0  Mon Nov 30 21:18:42 2026',
      '  blåbær.txt                        N        7  Mon Nov 30 21:18:42 2026',
      '  Mappe med mellomrom                 D        0  Mon Nov 30 21:18:42 2026',
      '  a.txt                               A        4  Sun May  3 12:34:56 2020',
      '',
      '\t\t264212084 blocks of size 1024. 33407244 blocks available',
    ].join('\n');
    expect(lesLs(ut)).toEqual([
      { navn: 'blåbær.txt', type: 'file', size: 7, mtime: Date.UTC(2026, 10, 30, 21, 18, 42) },
      { navn: 'Mappe med mellomrom', type: 'folder', size: 0, mtime: Date.UTC(2026, 10, 30, 21, 18, 42) },
      { navn: 'a.txt', type: 'file', size: 4, mtime: Date.UTC(2020, 4, 3, 12, 34, 56) },
    ]);
  });

  it('krypterer passord, og en annen nøkkel kan ikke lese dem', () => {
    const k = new SmbKrypto('nøkkel-1');
    const c = k.krypter('passord æøå');
    expect(c).not.toContain('passord');
    expect(k.dekrypter(c)).toBe('passord æøå');
    expect(new SmbKrypto('nøkkel-2').dekrypter(c)).toBeNull();
  });
});
