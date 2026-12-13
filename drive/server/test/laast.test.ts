import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dekrypterStrom, krypterStrom, klarStorrelse, lesDel, lesGjenopprettingsnokkel, nyGjenopprettingsnokkel, SEG } from '../src/laast/krypto.js';
import { addUser, enc, makeApp, setupAdmin, type TestApp } from './helpers.js';

const sha = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
const MAGI = Buffer.from('SKJLAAS1');
const PASSORD = 'mitt-hemmelige-passord';

async function strøm(t: NodeJS.ReadableStream & { pipe: Readable['pipe'] }, inn: Buffer): Promise<Buffer> {
  const deler: Buffer[] = [];
  await new Promise<void>((res, rej) => {
    Readable.from([inn]).pipe(t as never).on('data', (d: Buffer) => deler.push(d)).on('end', () => res()).on('error', rej);
  });
  return Buffer.concat(deler);
}

describe('krypteringen (krypto.ts)', () => {
  it('rundtur for tomme, små, nøyaktig ett segment og store filer', async () => {
    const fk = randomBytes(32);
    for (const n of [0, 1, 100, SEG - 1, SEG, SEG + 1, 3 * SEG + 17]) {
      const klar = randomBytes(n);
      const kryptert = await strøm(krypterStrom(fk), klar);
      expect(kryptert.subarray(0, 8).equals(MAGI)).toBe(true);
      expect(kryptert.includes(klar.subarray(0, Math.min(32, n))) && n >= 32).toBe(false);
      expect(klarStorrelse(kryptert.length).storrelse).toBe(n);
      expect((await strøm(dekrypterStrom(fk), kryptert)).equals(klar)).toBe(true);
    }
  });

  it('feil nøkkel, endret innhold og avkappet fil avvises', async () => {
    const fk = randomBytes(32);
    const klar = randomBytes(2 * SEG + 10);
    const k = await strøm(krypterStrom(fk), klar);
    await expect(strøm(dekrypterStrom(randomBytes(32)), k)).rejects.toThrow();
    const endret = Buffer.from(k);
    endret[100] ^= 1;
    await expect(strøm(dekrypterStrom(fk), endret)).rejects.toThrow();
    // Kappet av rett etter et helt segment: siste-flagget mangler.
    await expect(strøm(dekrypterStrom(fk), k.subarray(0, 31 + SEG + 16))).rejects.toThrow();
  });

  it('leser en del (Range) uten å dekryptere alt', async () => {
    const { mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const dir = mkdtempSync(join(tmpdir(), 'laast-'));
    const fk = randomBytes(32);
    const klar = randomBytes(3 * SEG + 5);
    writeFileSync(join(dir, 'f'), await strøm(krypterStrom(fk), klar));
    for (const [a, b] of [[0, 0], [10, 20], [SEG - 3, SEG + 3], [2 * SEG, 3 * SEG + 4]]) {
      const deler: Buffer[] = [];
      for await (const c of await lesDel(join(dir, 'f'), fk, a!, b!)) deler.push(c as Buffer);
      expect(Buffer.concat(deler).equals(klar.subarray(a!, b! + 1))).toBe(true);
    }
  });

  it('gjenopprettingsnøkkelen kan skrives av og leses tilbake', () => {
    const g = nyGjenopprettingsnokkel();
    expect(g.tekst).toMatch(/^([A-Z2-9]{4}-){11}[A-Z2-9]{4}$/);
    expect(lesGjenopprettingsnokkel(g.tekst.toLowerCase().replace(/-/g, ' '))!.equals(g.nokkel)).toBe(true);
    expect(lesGjenopprettingsnokkel('ABCD')).toBeNull();
  });
});

describe('låste mapper', () => {
  let t: TestApp;
  let annenØkt: string;
  const disk = (p: string) => join(t.dir, 'filer', 'kari', ...p.split('/').filter(Boolean));
  const låsNå = (id: string) => t.api('POST', `/api/laast/${id}/laas`);
  const låsOpp = (id: string, passord = PASSORD, token?: string) => t.api('POST', `/api/laast/${id}/opp`, { passord }, token);

  beforeAll(async () => {
    t = await makeApp({ env: { LAAST_KDF_N: '16384', MIN_LEDIG_GB: '0', VERSIONS_KEEP: '5' } });
    await setupAdmin(t);
    annenØkt = (await t.api('POST', '/api/auth/login', { username: 'kari', password: 'hemmelig-passord' }, '')).json.token;
  });
  afterAll(async () => t.stop());

  let mappe: string;
  let fil: string;
  let gjen: string;

  it('låser en mappe med filer: innholdet krypteres på disken, også eldre versjoner', async () => {
    await t.put(`/api/files/upload?path=${enc('/Hemmelig/dagbok.txt')}`, 'kjære dagbok, første versjon');
    const v2 = await t.put(`/api/files/upload?path=${enc('/Hemmelig/dagbok.txt')}`, 'kjære dagbok, andre versjon');
    await t.put(`/api/files/upload?path=${enc('/Hemmelig/Bilder/kart.txt')}`, 'skatten ligger under steinen');
    fil = v2.json.id;
    expect(readFileSync(disk('/Hemmelig/dagbok.txt'), 'utf8')).toBe('kjære dagbok, andre versjon');

    // For kort passord.
    expect((await t.api('POST', '/api/laast', { path: '/Hemmelig', passord: 'kort' })).status).toBe(400);
    const r = await t.api('POST', '/api/laast', { path: '/Hemmelig', passord: PASSORD });
    expect(r.status).toBe(200);
    mappe = r.json.mappe.id;
    gjen = r.json.gjenopprettingsnokkel;
    expect(gjen).toMatch(/^([A-Z2-9]{4}-){11}[A-Z2-9]{4}$/);
    expect(r.json.mappe).toMatchObject({ locked: true, name: 'Hemmelig' });
    expect(r.json.laast).toMatchObject({ apen: true, minutter: 15 });

    // På disken: kryptert, ingen klartekst igjen.
    for (const p of ['/Hemmelig/dagbok.txt', '/Hemmelig/Bilder/kart.txt']) {
      const b = readFileSync(disk(p));
      expect(b.subarray(0, 8).equals(MAGI)).toBe(true);
      expect(b.toString('latin1')).not.toContain('dagbok');
      expect(b.toString('latin1')).not.toContain('skatten');
    }
    const vdir = join(t.dir, 'filer', '.skjold', 'versjoner', fil);
    const versjoner = readdirSync(vdir);
    expect(versjoner.length).toBe(1);
    expect(readFileSync(join(vdir, versjoner[0]!)).subarray(0, 8).equals(MAGI)).toBe(true);

    // Passord og mappenøkkel lagres aldri i klartekst.
    const db = t.app.ctx.db;
    const rad = db.get<Record<string, string>>('SELECT * FROM laaste_mapper WHERE id = ?', mappe)!;
    expect(JSON.stringify(rad)).not.toContain(PASSORD);
    expect(rad.pakket_passord).not.toBe(rad.pakket_gjen);
    // Metadata (størrelse og etag) gjelder klarteksten, så synk og versjoner ser det samme som før.
    const info = await t.api('GET', `/api/files/info?id=${fil}`);
    expect(info.json).toMatchObject({ size: Buffer.byteLength('kjære dagbok, andre versjon'), etag: sha('kjære dagbok, andre versjon'), encrypted: true, has_thumb: false });
  });

  it('rundtur: opplåst kan filene lastes ned, også en del (Range) og eldre versjoner', async () => {
    const dl = await t.api('GET', `/api/files/download?id=${fil}`);
    expect(dl.status).toBe(200);
    expect(dl.body).toBe('kjære dagbok, andre versjon');
    expect(dl.headers['cache-control']).toContain('no-store');
    const del = await t.api('GET', `/api/files/download?id=${fil}`, undefined, undefined, { range: 'bytes=0-5' });
    expect(del.status).toBe(206);
    expect(del.body).toBe('kjære');
    const v = await t.api('GET', `/api/files/versions?id=${fil}`);
    const gammel = await t.api('GET', `/api/files/versions/${v.json.versions[0].id}/download`);
    expect(gammel.body).toBe('kjære dagbok, første versjon');
    // Ny fil inn i den opplåste mappa: kryptert med en gang.
    const ny = await t.put(`/api/files/upload?path=${enc('/Hemmelig/ny.txt')}`, 'helt ny hemmelighet');
    expect(ny.status).toBe(200);
    expect(readFileSync(disk('/Hemmelig/ny.txt')).subarray(0, 8).equals(MAGI)).toBe(true);
    expect((await t.api('GET', `/api/files/download?id=${ny.json.id}`)).body).toBe('helt ny hemmelighet');
    // Zip av mappa er dekryptert.
    const zip = await t.api('GET', `/api/files/zip?id=${mappe}`);
    expect(zip.status).toBe(200);
  });

  it('opplåsing gjelder bare økten som låste opp', async () => {
    const r = await t.api('GET', `/api/files?id=${mappe}`, undefined, annenØkt);
    expect(r.status).toBe(423);
    expect(r.json.laast).toMatchObject({ id: mappe, name: 'Hemmelig' });
    expect((await t.api('GET', `/api/files/download?id=${fil}`, undefined, annenØkt)).status).toBe(423);
    // Mappa selv vises (med lås) i lista.
    const rot = await t.api('GET', '/api/files?path=/', undefined, annenØkt);
    expect(rot.json.entries.find((e: any) => e.id === mappe)).toMatchObject({ locked: true });
  });

  it('«Lås nå» låser på alle enheter, og innholdet kan ikke nås', async () => {
    expect((await låsNå(mappe)).status).toBe(200);
    expect((await t.api('GET', `/api/files?id=${mappe}`)).status).toBe(423);
    expect((await t.api('GET', `/api/files?path=${enc('/Hemmelig')}`)).status).toBe(423);
    expect((await t.api('GET', `/api/files/download?id=${fil}`)).status).toBe(423);
    expect((await t.api('GET', `/api/files/download?path=${enc('/Hemmelig/dagbok.txt')}`)).status).toBe(423);
    expect((await t.api('GET', `/api/files/info?id=${fil}`)).status).toBe(423);
    expect((await t.api('GET', `/api/files/versions?id=${fil}`)).status).toBe(423);
    expect((await t.api('GET', `/api/files/zip?id=${mappe}`)).status).toBe(423);
    expect((await t.api('GET', `/api/files/download?id=${mappe}`)).status).toBe(423);
    // Opplasting, ny mappe og flytt inn krever opplåsing.
    expect((await t.put(`/api/files/upload?path=${enc('/Hemmelig/x.txt')}`, 'x')).status).toBe(423);
    expect((await t.api('POST', '/api/files/folder', { parent_id: mappe, name: 'Ny' })).status).toBe(423);
    await t.put(`/api/files/upload?path=${enc('/Løs.txt')}`, 'løs fil');
    expect((await t.api('POST', '/api/files/move', { from: '/Løs.txt', to: '/Hemmelig/Løs.txt' })).status).toBe(423);
    expect(existsSync(disk('/Løs.txt'))).toBe(true);
    // Hele Drive som zip: den låste mappa er ikke med.
    const alt = await t.api('GET', '/api/files/download?path=/');
    expect(alt.status).toBe(200);
    expect(alt.body).not.toContain('dagbok');
  });

  it('feil passord gir 403 med feltet (ikke 401: det ville logget ut klienten), og etter fem forsøk må det ventes (økende)', async () => {
    const r = await låsOpp(mappe, 'feil-passord-1');
    expect(r.status).toBe(403);
    expect(r.json).toMatchObject({ error: 'Feil passord', feil: 'passord' });
    for (let i = 2; i <= 4; i++) expect((await låsOpp(mappe, `feil-passord-${i}`)).status).toBe(403);
    const femte = await låsOpp(mappe, 'feil-passord-5');
    expect(femte.status).toBe(429);
    expect(femte.json.retry_after).toBeGreaterThanOrEqual(29);
    // Riktig passord hjelper ikke mens det er sperret.
    expect((await låsOpp(mappe)).status).toBe(429);
    // Hendelsene logges, uten passordet.
    const logg = await t.api('GET', `/api/laast/${mappe}/logg`);
    expect(logg.json.hendelser.filter((h: any) => h.hva === 'feil passord').length).toBe(5);
    expect(JSON.stringify(logg.json)).not.toContain('feil-passord');
    // Ventetiden ute (spoler fram i databasen): riktig passord nullstiller telleren.
    t.app.ctx.db.run('UPDATE laaste_mapper SET sperret_til = 0 WHERE id = ?', mappe);
    const ok = await låsOpp(mappe);
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({ apen: true });
    expect(t.app.ctx.db.get<{ feil: number }>('SELECT feil FROM laaste_mapper WHERE id = ?', mappe)!.feil).toBe(0);
  });

  it('økten utløper etter tiden uten aktivitet', async () => {
    expect((await t.api('GET', `/api/files?id=${mappe}`)).status).toBe(200);
    // Spol fram: sett utløpstiden for alle økter i fortiden.
    const apne = (t.app.ctx.store.laas as any).apne as Map<string, { okter: Map<string, number> }>;
    for (const [o] of apne.get(mappe)!.okter) apne.get(mappe)!.okter.set(o, Date.now() - 1);
    expect((await t.api('GET', `/api/files?id=${mappe}`)).status).toBe(423);
    expect(apne.has(mappe)).toBe(false);
    expect((await låsOpp(mappe)).status).toBe(200);
  });

  it('lekker ikke via søk, Nylige, Hjem, miniatyrer, aktivitet eller papirkurven', async () => {
    await låsNå(mappe);
    expect((await t.api('GET', '/api/search?q=dagbok')).json.entries).toEqual([]);
    expect((await t.api('GET', '/api/search?q=Hemmelig')).json.entries.map((e: any) => e.id)).toEqual([mappe]);
    expect((await t.api('GET', '/api/recent')).json.entries.some((e: any) => e.path.startsWith('/Hemmelig'))).toBe(false);
    const hjem = await t.api('GET', '/api/home');
    expect(JSON.stringify(hjem.json.files)).not.toContain('dagbok');
    expect((await t.api('GET', `/api/thumb?id=${fil}`)).status).toBe(423);
    expect(JSON.stringify((await t.api('GET', '/api/activity')).json)).not.toContain('dagbok');
    // Opplåst: med i søk, men aldri i Nylige, og miniatyrer lages aldri.
    await låsOpp(mappe);
    expect((await t.api('GET', '/api/search?q=dagbok')).json.entries.map((e: any) => e.id)).toEqual([fil]);
    expect((await t.api('GET', '/api/recent')).json.entries.some((e: any) => e.path.startsWith('/Hemmelig/'))).toBe(false);
    expect((await t.api('GET', `/api/thumb?id=${fil}`)).status).toBe(404);
    expect((await t.api('GET', `/api/files/${fil}/thumbnail`)).status).toBe(404);
    // Slettet fra den låste mappa: i papirkurven bare når den er låst opp.
    const kast = await t.put(`/api/files/upload?path=${enc('/Hemmelig/kast.txt')}`, 'skal kastes');
    expect((await t.api('DELETE', `/api/files?id=${kast.json.id}`)).status).toBe(200);
    expect((await t.api('GET', '/api/trash')).json.entries.map((e: any) => e.id)).toContain(kast.json.id);
    await låsNå(mappe);
    expect((await t.api('GET', '/api/trash')).json.entries.map((e: any) => e.id)).not.toContain(kast.json.id);
    expect((await t.api('POST', '/api/trash/restore', { ids: [kast.json.id] })).status).toBe(423);
    await låsOpp(mappe);
    expect((await t.api('POST', '/api/trash/restore', { ids: [kast.json.id] })).status).toBe(200);
    expect((await t.api('GET', `/api/files/download?id=${kast.json.id}`)).body).toBe('skal kastes');
  });

  it('lekker ikke via WebDAV eller synk, selv når mappa er låst opp', async () => {
    const ap = await t.api('POST', '/api/me/app-passwords', { name: 'Finder' });
    const basic = `Basic ${Buffer.from(`kari:${ap.json.password}`).toString('base64')}`;
    const dav = (method: string, url: string, body?: string, h: Record<string, string> = {}) =>
      t.app.f.inject({ method: method as any, url, headers: { authorization: basic, ...h }, ...(body !== undefined ? { payload: body } : {}) });
    const rot = await dav('PROPFIND', '/dav/', undefined, { depth: '1' });
    expect(rot.statusCode).toBe(207);
    expect(rot.body).not.toContain('Hemmelig');
    expect((await dav('PROPFIND', '/dav/Hemmelig/', undefined, { depth: '1' })).statusCode).toBe(404);
    expect((await dav('GET', `/dav/Hemmelig/dagbok.txt`)).statusCode).toBe(404);
    expect((await dav('PUT', '/dav/Hemmelig/inn.txt', 'via webdav')).statusCode).toBe(409);
    expect((await dav('DELETE', '/dav/Hemmelig')).statusCode).toBe(404);
    // Synk: verken mappa eller filene, og en delete da mappa ble låst.
    const full = await t.api('GET', '/api/changes?cursor=0');
    expect(full.json.changes.some((c: any) => c.path.startsWith('/Hemmelig'))).toBe(false);
    const c0 = (await t.api('GET', '/api/changes?cursor=0')).json.cursor;
    await t.put(`/api/files/upload?path=${enc('/Hemmelig/synk.txt')}`, 'synk skal ikke se meg');
    expect((await t.api('GET', `/api/changes?cursor=${c0}`)).json.changes).toEqual([]);
    const alle = await t.api('GET', '/api/changes?cursor=1&limit=5000');
    const hemmelig = alle.json.changes.filter((c: any) => c.path.startsWith('/Hemmelig') || c.from_path?.startsWith('/Hemmelig'));
    expect(hemmelig.some((c: any) => c.op === 'delete' && c.path === '/Hemmelig')).toBe(true);
    expect(hemmelig.some((c: any) => c.op !== 'delete')).toBe(false);
    expect(JSON.stringify(alle.json)).not.toContain('dagbok');
  });

  it('deles aldri: verken mappa, filene i den, eller mapper med en låst mappe i seg', async () => {
    const ola = await addUser(t, 'ola');
    expect((await t.api('POST', '/api/shares', { id: mappe, kind: 'link' })).status).toBe(409);
    expect((await t.api('POST', '/api/shares', { id: fil, kind: 'user', username: 'ola' })).status).toBe(409);
    await t.api('POST', '/api/files/folder', { path: '/Felles' });
    await t.api('POST', '/api/files/move', { id: mappe, to: '/Felles/Hemmelig' });
    expect((await t.api('POST', '/api/shares', { path: '/Felles', kind: 'link' })).status).toBe(409);
    // En delt mappe kan ikke låses, og ikke noe i den eller over den.
    await t.put(`/api/files/upload?path=${enc('/Delt/a.txt')}`, 'a');
    const s = await t.api('POST', '/api/shares', { path: '/Delt', kind: 'user', username: 'ola', role: 'editor' });
    expect(s.status).toBe(200);
    expect((await t.api('POST', '/api/laast', { path: '/Delt', passord: PASSORD })).status).toBe(409);
    expect((await t.api('POST', '/api/laast', { path: '/Delt/Under', passord: PASSORD })).status).toBe(409);
    // Flyttes den låste mappa inn i en delt mappe, ser ikke andre den (verken i lista, med id eller med lenke).
    await t.api('POST', '/api/files/move', { id: mappe, to: '/Delt/Hemmelig' });
    const delt = await t.api('GET', `/api/files?id=${s.json.file_id}`, undefined, ola.token);
    expect(delt.status).toBe(200);
    expect(delt.json.entries.map((e: any) => e.name)).toEqual(['a.txt']);
    expect((await t.api('GET', `/api/files?id=${mappe}`, undefined, ola.token)).status).toBe(404);
    expect((await t.api('GET', `/api/files/download?id=${fil}`, undefined, ola.token)).status).toBe(404);
    expect((await t.api('GET', `/api/search?q=dagbok&source=shared`, undefined, ola.token)).json.entries).toEqual([]);
    // Ola kan ikke laste opp inn i den.
    expect((await t.put(`/api/files/upload?parent_id=${mappe}&name=ola.txt`, 'fra ola', {}, ola.token)).status).toBe(404);
    // En lenke som ble laget før (direkte i databasen, som om noe hadde sluppet gjennom): mappa er usynlig.
    t.app.ctx.db.run(`INSERT INTO shares (id, file_id, owner_id, kind, token, role, created_at) VALUES ('l1', ?, ?, 'link', 'lenke-test-1', 'viewer', ?)`, s.json.file_id, t.app.ctx.db.get<{ id: string }>("SELECT id FROM users WHERE username = 'kari'")!.id, Date.now());
    const pub = await t.api('GET', '/api/public/lenke-test-1', undefined, '');
    expect(pub.json.entries.map((e: any) => e.name)).toEqual(['a.txt']);
    expect((await t.api('GET', `/api/public/lenke-test-1/files?path=${enc('/Hemmelig')}`, undefined, '')).status).toBe(404);
    expect((await t.api('GET', `/api/public/lenke-test-1/download?path=${enc('/Hemmelig/dagbok.txt')}`, undefined, '')).status).toBe(404);
    const zip = await t.api('GET', '/api/public/lenke-test-1/zip', undefined, '');
    expect(zip.body).not.toContain('dagbok');
    t.app.ctx.db.run(`DELETE FROM shares WHERE id = 'l1'`);
    await t.api('POST', '/api/files/move', { id: mappe, to: '/Hemmelig' });
  });

  it('flytting inn krypterer og ut dekrypterer; kopi likeså', async () => {
    const inn = await t.api('POST', '/api/files/move', { from: '/Løs.txt', to: '/Hemmelig/Løs.txt' });
    expect(inn.status).toBe(200);
    expect(inn.json.encrypted).toBe(true);
    expect(readFileSync(disk('/Hemmelig/Løs.txt')).subarray(0, 8).equals(MAGI)).toBe(true);
    expect((await t.api('GET', `/api/files/download?id=${inn.json.id}`)).body).toBe('løs fil');
    const ut = await t.api('POST', '/api/files/move', { id: inn.json.id, to: '/Ute.txt' });
    expect(ut.status).toBe(200);
    expect(ut.json.encrypted).toBe(false);
    expect(readFileSync(disk('/Ute.txt'), 'utf8')).toBe('løs fil');
    // En undermappe ut: alt i den dekrypteres.
    const bilder = await t.api('POST', '/api/files/move', { from: '/Hemmelig/Bilder', to: '/Bilder' });
    expect(bilder.status).toBe(200);
    expect(readFileSync(disk('/Bilder/kart.txt'), 'utf8')).toBe('skatten ligger under steinen');
    await t.api('POST', '/api/files/move', { from: '/Bilder', to: '/Hemmelig/Bilder' });
    expect(readFileSync(disk('/Hemmelig/Bilder/kart.txt')).subarray(0, 8).equals(MAGI)).toBe(true);
    // Kopi ut er klartekst, kopi inn er kryptert. Versjonene følger med ved flytt.
    const kopi = await t.api('POST', '/api/files/copy', { id: fil, to: '/Kopi.txt' });
    expect(kopi.status).toBe(200);
    expect(readFileSync(disk('/Kopi.txt'), 'utf8')).toBe('kjære dagbok, andre versjon');
    const kopiInn = await t.api('POST', '/api/files/copy', { from: '/Kopi.txt', to: '/Hemmelig/Kopi.txt' });
    expect(kopiInn.status).toBe(200);
    expect(readFileSync(disk('/Hemmelig/Kopi.txt')).subarray(0, 8).equals(MAGI)).toBe(true);
    expect((await t.api('GET', `/api/files/download?id=${kopiInn.json.id}`)).body).toBe('kjære dagbok, andre versjon');
    // En låst mappe kan ikke kopieres, og ikke legges i en annen låst mappe.
    expect((await t.api('POST', '/api/files/copy', { id: mappe, to: '/Kopi av Hemmelig' })).status).toBe(409);
    const annen = await t.api('POST', '/api/laast', { parent_id: 'root', name: 'Skattkiste', passord: 'et-annet-passord' });
    expect(annen.status).toBe(200);
    expect((await t.api('POST', '/api/files/move', { id: annen.json.mappe.id, to: '/Hemmelig/Skattkiste' })).status).toBe(409);
    // Fra én låst mappe til en annen: ny nøkkel.
    const over = await t.api('POST', '/api/files/move', { from: '/Hemmelig/Kopi.txt', to: '/Skattkiste/Kopi.txt' });
    expect(over.status).toBe(200);
    expect((await t.api('GET', `/api/files/download?id=${over.json.id}`)).body).toBe('kjære dagbok, andre versjon');
    // Låst: kan ikke flyttes ut.
    await låsNå(annen.json.mappe.id);
    expect((await t.api('POST', '/api/files/move', { from: '/Skattkiste/Kopi.txt', to: '/Kopi2.txt' })).status).toBe(423);
    // Selve den låste mappa kan gis nytt navn mens den er låst.
    expect((await t.api('POST', '/api/files/rename', { id: annen.json.mappe.id, name: 'Kiste' })).status).toBe(200);
  });

  it('skanneren rører ikke krypterte filer', async () => {
    const før = (await t.api('GET', `/api/files/info?id=${fil}`)).json;
    writeFileSync(disk('/Hemmelig/utenfra.txt'), 'lagt inn over SMB');
    const kari = t.app.ctx.db.get<{ id: string }>("SELECT id FROM users WHERE username = 'kari'")!.id;
    await t.app.ctx.store.scan(kari, '/', true);
    const etter = (await t.api('GET', `/api/files/info?id=${fil}`)).json;
    expect(etter.etag).toBe(før.etag);
    expect(etter.size).toBe(før.size);
    expect(t.app.ctx.store.byPath(kari, '/Hemmelig/utenfra.txt')).toBeUndefined();
  });

  it('endre passord: det gamle slutter å virke, filene er de samme', async () => {
    expect((await t.api('PUT', `/api/laast/${mappe}/passord`, { passord: 'feil-gammelt', nytt_passord: 'nytt-passord-123' })).status).toBe(403);
    expect((await t.api('PUT', `/api/laast/${mappe}/passord`, { passord: PASSORD, nytt_passord: 'kort' })).status).toBe(400);
    const r = await t.api('PUT', `/api/laast/${mappe}/passord`, { passord: PASSORD, nytt_passord: 'nytt-passord-123' });
    expect(r.status).toBe(200);
    await låsNå(mappe);
    expect((await låsOpp(mappe, PASSORD)).status).toBe(403);
    expect((await låsOpp(mappe, 'nytt-passord-123')).status).toBe(200);
    expect((await t.api('GET', `/api/files/download?id=${fil}`)).body).toBe('kjære dagbok, andre versjon');
    // Glemt passord: gjenopprettingsnøkkelen gir nytt passord.
    await låsNå(mappe);
    expect((await t.api('PUT', `/api/laast/${mappe}/passord`, { gjenopprettingsnokkel: 'AAAA-BBBB', nytt_passord: 'tredje-passord' })).status).toBe(403);
    const g = await t.api('PUT', `/api/laast/${mappe}/passord`, { gjenopprettingsnokkel: gjen.toLowerCase(), nytt_passord: 'tredje-passord' });
    expect(g.status).toBe(200);
    await låsNå(mappe);
    expect((await låsOpp(mappe, 'tredje-passord')).status).toBe(200);
    // Ny gjenopprettingsnøkkel: den gamle slutter å virke.
    const ny = await t.api('POST', `/api/laast/${mappe}/gjenopprettingsnokkel`, { passord: 'tredje-passord' });
    expect(ny.status).toBe(200);
    expect(ny.json.gjenopprettingsnokkel).not.toBe(gjen);
    expect((await t.api('PUT', `/api/laast/${mappe}/passord`, { gjenopprettingsnokkel: gjen, nytt_passord: 'fjerde-passord' })).status).toBe(403);
  });

  it('mange feil forsøk samtidig kommer ikke forbi telleren', async () => {
    const p = await t.api('POST', '/api/laast', { parent_id: 'root', name: 'Parallell', passord: PASSORD });
    await låsNå(p.json.mappe.id);
    const svar = await Promise.all(Array.from({ length: 8 }, (_, i) => låsOpp(p.json.mappe.id, `gjett-${i}`)));
    expect(svar.filter((r) => r.status === 429).length).toBeGreaterThanOrEqual(4);
    expect(t.app.ctx.db.get<{ feil: number }>('SELECT feil FROM laaste_mapper WHERE id = ?', p.json.mappe.id)!.feil).toBe(5);
  });

    it('etter omstart er alt låst, og passordet virker fortsatt', async () => {
    const kopi = await makeApp({ dir: t.dir, keep: true, env: { LAAST_KDF_N: '16384', MIN_LEDIG_GB: '0' } });
    // Samme database og filer, ny prosess: ingen nøkler i minnet.
    kopi.token = t.token;
    expect((await kopi.api('GET', `/api/files?id=${mappe}`)).status).toBe(423);
    expect((await kopi.api('POST', `/api/laast/${mappe}/opp`, { passord: 'tredje-passord' })).status).toBe(200);
    expect((await kopi.api('GET', `/api/files/download?id=${fil}`)).body).toBe('kjære dagbok, andre versjon');
    // Fjern låsen: filene blir vanlige igjen (krever passordet).
    expect((await kopi.api('DELETE', `/api/laast/${mappe}`, { passord: 'feil' })).status).toBe(403);
    const fjern = await kopi.api('DELETE', `/api/laast/${mappe}`, { passord: 'tredje-passord' });
    expect(fjern.status).toBe(200);
    expect(fjern.json.mappe.locked).toBe(false);
    expect(readFileSync(disk('/Hemmelig/dagbok.txt'), 'utf8')).toBe('kjære dagbok, andre versjon');
    const vdir = join(t.dir, 'filer', '.skjold', 'versjoner', fil);
    expect(readFileSync(join(vdir, readdirSync(vdir)[0]!), 'utf8')).toBe('kjære dagbok, første versjon');
    expect((await kopi.api('GET', `/api/files?id=${mappe}`)).status).toBe(200);
    // Synk får mappa tilbake.
    const full = await kopi.api('GET', '/api/changes?cursor=0');
    expect(full.json.changes.some((c: any) => c.path === '/Hemmelig/dagbok.txt')).toBe(true);
    await kopi.stop();
  });
});
