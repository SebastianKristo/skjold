import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, enc, makeApp, setupAdmin, type TestApp } from './helpers.js';
import { falskSmtp } from './smtp-falsk.js';
import { gyldigeDager, lagNokkel, lesEpostOppsett, lesNokkel, lesSmtpUrl, maskerIp, rensNavn, Teller } from '../src/epost/index.js';
import { invitasjonMal } from '../src/epost/mal.js';
import { lagMelding } from '../src/epost/smtp.js';

/** Deling med e-post til gjester uten konto (docs/epost.md): nøkkel, tilgang, utløp, tilbaketrekking og rettigheter. */

const cookieFra = (h: unknown) => String(Array.isArray(h) ? h[0] : h).split(';')[0];

describe('felles e-postkode', () => {
  it('leser SMTP-adressen og oppsettet', () => {
    expect(lesSmtpUrl('smtps://kari%40eksempel.no:p%40ss@smtp.eksempel.no')).toEqual({ sikker: true, vert: 'smtp.eksempel.no', port: 465, bruker: 'kari@eksempel.no', passord: 'p@ss' });
    expect(lesSmtpUrl('smtp://smtp.eksempel.no')).toMatchObject({ sikker: false, port: 587 });
    expect(lesSmtpUrl('http://smtp.eksempel.no')).toBeNull();
    expect(lesSmtpUrl('')).toBeNull();
    expect(lesEpostOppsett({})).toBeNull();
    expect(lesEpostOppsett({ SKJOLD_EPOST_SMTP_URL: 'smtps://a%40eksempel.no:x@smtp.eksempel.no' })?.fra).toBe('Skjold <a@eksempel.no>');
    expect(lesEpostOppsett({ SKJOLD_EPOST_SMTP_URL: 'smtps://bruker:x@smtp.eksempel.no' })).toBeNull(); // ingen avsender
    expect(lesEpostOppsett({ SKJOLD_EPOST_SMTP_URL: 'smtps://bruker:x@smtp.eksempel.no', SKJOLD_EPOST_FRA: 'Skjold <ikke-svar@eksempel.no>\r\nBcc: x@y' })).toBeNull();
  });

  it('nøkkelen er signert, bundet til tjenesten og utløper', () => {
    const n = lagNokkel('hemmelig', { tjeneste: 'drive', id: 'i1', ressurs: 'f1', epost: 'Gjest@Eksempel.no', utloper: Date.now() + 60_000 });
    expect(lesNokkel('hemmelig', n, 'drive')).toMatchObject({ i: 'i1', r: 'f1' });
    expect(lesNokkel('annen', n, 'drive')).toBeNull();
    expect(lesNokkel('hemmelig', n, 'bilder')).toBeNull();
    const [data, sig] = n.split('.');
    const endret = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(data, 'base64url').toString()), r: 'f2' })).toString('base64url');
    expect(lesNokkel('hemmelig', `${endret}.${sig}`, 'drive')).toBeNull();
    expect(lesNokkel('hemmelig', n, 'drive', Date.now() + 120_000)).toBeNull();
    expect(lesNokkel('hemmelig', 'tull', 'drive')).toBeNull();
    expect(lesNokkel('hemmelig', 42, 'drive')).toBeNull();
  });

  it('små hjelpere', () => {
    expect(gyldigeDager(undefined)).toBe(30);
    expect(gyldigeDager(0)).toBe(1);
    expect(gyldigeDager(9999)).toBe(365);
    expect(rensNavn('  <b>Kari</b>\n Nordmann ')).toBe('bKari/b Nordmann');
    expect(rensNavn('   ')).toBe('');
    expect(maskerIp('192.168.1.20')).toBe('192.168.1.x');
    const t = new Teller(2, 1000);
    expect([t.ok('a'), t.ok('a'), t.ok('a'), t.ok('b')]).toEqual([true, true, false, true]);
  });

  it('malen escaper og har en ren tekst-utgave', () => {
    const m = invitasjonMal({ tjeneste: 'Skjold Drive', avsender: 'Kari <script>', tittel: 'Plan "1"', hva: 'en fil', rettighet: 'se', melding: '<img src=x>', url: 'https://drive.eksempel.no/g/abc', utloper: Date.UTC(2027, 0, 11) });
    expect(m.emne).toBe('Kari <script> har delt «Plan "1"» med deg');
    expect(m.html).not.toContain('<script>');
    expect(m.html).not.toContain('<img');
    expect(m.html).toContain('&lt;img src=x&gt;');
    expect(m.tekst).toContain('Åpne: https://drive.eksempel.no/g/abc');
    expect(m.tekst).toContain('Lenken virker til 11. januar 2027.');
    expect(() => lagMelding({ fra: 'a@eksempel.no', til: 'b@eksempel.no', emne: 'x\r\nBcc: c@eksempel.no', tekst: '', html: '' })).toThrow();
  });
});

describe('gjester i Drive', () => {
  let t: TestApp;
  let smtp: Awaited<ReturnType<typeof falskSmtp>>;
  let ola: { token: string };

  beforeAll(async () => {
    smtp = await falskSmtp();
    t = await makeApp({ env: { PUBLIC_URL: 'https://drive.eksempel.no', SKJOLD_EPOST_SMTP_URL: smtp.url, SKJOLD_EPOST_FRA: 'Skjold <ikke-svar@eksempel.no>', SKJOLD_EPOST_SVAR_TIL: 'post@eksempel.no' } });
    await setupAdmin(t);
    ola = await addUser(t, 'ola');
    await t.put(`/api/files/upload?path=${enc('/Ferie/plan.txt')}`, 'planen');
    await t.put(`/api/files/upload?path=${enc('/Ferie/Bilder/strand.txt')}`, 'sand');
    await t.put(`/api/files/upload?path=${enc('/Hemmelig/passord.txt')}`, 'ikke del');
  });
  afterAll(async () => {
    await t.stop();
    await smtp.lukk();
  });

  const inviter = (body: Record<string, unknown>, token?: string) => t.api('POST', '/api/shares/email', body, token);
  const nokkelFra = (url: string) => url.split('/g/')[1]!;
  const apne = async (nokkel: string, navn = 'Gjest Gjestesen') => {
    const r = await t.api('POST', '/api/gjest/apne', { nokkel, navn }, '');
    return { ...r, cookie: r.status === 200 ? cookieFra(r.headers['set-cookie']) : '' };
  };

  it('GET /api/epost sier hvordan e-post sendes', async () => {
    expect((await t.api('GET', '/api/epost')).json).toEqual({ oppsett: 'smtp', fra: 'Skjold <ikke-svar@eksempel.no>' });
    expect((await t.api('GET', '/api/epost', undefined, '')).status).toBe(401);
  });

  it('invitasjonen sendes med SMTP: norsk mal, lenke med offentlig HTTPS-adresse, ingen passord', async () => {
    const r = await inviter({ path: '/Ferie', email: 'Gjest@Eksempel.no', role: 'viewer', message: 'Her er planene!', password: 'ikke-i-eposten' });
    expect(r.status).toBe(200);
    expect(r.json.email).toEqual({ sent: true, via: 'smtp' });
    expect(r.json.url).toMatch(/^https:\/\/drive\.eksempel\.no\/g\/[\w-]+\.[\w-]+$/);
    expect(r.json.invitasjon).toMatchObject({ email: 'gjest@eksempel.no', status: 'invitert', rolle: 'viewer', navn: null, sendt_antall: 1 });
    // Standard utløp: 30 dager.
    expect(Math.round((r.json.invitasjon.utloper - Date.now()) / 86_400_000)).toBe(30);
    const b = smtp.brev.at(-1)!;
    expect(b.fra).toBe('<ikke-svar@eksempel.no>');
    expect(b.til).toEqual(['<gjest@eksempel.no>']);
    expect(b.auth[0]).toBe('\0ikke-svar@eksempel.no\0hemmelig');
    expect(b.emne).toBe('Kari Nordmann har delt «Ferie» med deg');
    expect(b.data).toMatch(/^Reply-To: <post@eksempel\.no>/m);
    expect(b.tekst).toContain(r.json.url);
    expect(b.tekst).toContain('Her er planene!');
    expect(b.tekst).toContain('Du trenger ingen konto');
    expect(b.html).toContain('Skjold Drive');
    expect(b.data + b.tekst + b.html).not.toContain('ikke-i-eposten');
    // Delelenken er en invitasjon (så klientene kan skjule den under «Lenker»).
    expect(r.json.share).toMatchObject({ kind: 'link', invitasjon: true });
  });

  it('gjesten må skrive navnet sitt; uten økt virker ikke delelenken', async () => {
    const r = await inviter({ path: '/Ferie', email: 'nina@eksempel.no', message: 'Hei' });
    const nokkel = nokkelFra(r.json.url);
    const token = r.json.share.token;
    // Delelenken alene gir ingenting.
    for (const url of [`/api/public/${token}`, `/api/public/${token}/files?path=/`, `/api/public/${token}/download?path=/plan.txt`]) {
      const x = await t.api('GET', url, undefined, '');
      expect(x.status).toBe(401);
      expect(x.json.needs_guest).toBe(true);
    }
    const info = await t.api('POST', '/api/gjest/info', { nokkel }, '');
    expect(info.json).toMatchObject({ tjeneste: 'Skjold Drive', tittel: 'Ferie', type: 'folder', eier: { name: 'Kari Nordmann' }, rolle: 'viewer', navn: null });
    expect((await t.api('POST', '/api/gjest/apne', { nokkel, navn: '   ' }, '')).status).toBe(400);
    const a = await apne(nokkel, 'Nina Nabo');
    expect(a.status).toBe(200);
    // Ingen åpen omdirigering: målet er alltid en sti her, regnet ut på serveren.
    expect(a.json.til).toBe(`/s/${token}`);
    expect(String(a.headers['set-cookie'])).toMatch(/skjold_gjest=[\w-]{43}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=\d+; Secure/);
    const h = { cookie: a.cookie };
    const pub = await t.api('GET', `/api/public/${token}`, undefined, '', h);
    expect(pub.status).toBe(200);
    expect(pub.json.share.gjest).toEqual({ navn: 'Nina Nabo' });
    expect(pub.json.entries.map((e: any) => e.name).sort()).toEqual(['Bilder', 'plan.txt']);
    expect((await t.api('GET', `/api/public/${token}/download?path=/plan.txt`, undefined, '', h)).body).toBe('planen');
    expect((await t.api('GET', `/api/public/${token}/files?path=/Bilder`, undefined, '', h)).json.entries[0].name).toBe('strand.txt');
    // Bare det som er delt: ikke resten av eierens filer.
    expect([400, 404]).toContain((await t.api('GET', `/api/public/${token}/download?path=${enc('/../Hemmelig/passord.txt')}`, undefined, '', h)).status);
    expect((await t.api('GET', '/api/files?path=/', undefined, '', h)).status).toBe(401);
    // Kan ikke laste opp med «se».
    expect((await t.put(`/api/public/${token}/upload?path=/ny.txt`, 'x', h, '')).status).toBe(403);
    // Status hos eieren.
    const liste = await t.api('GET', `/api/invitasjoner?path=${enc('/Ferie')}`);
    const inv = liste.json.invitasjoner.find((i: any) => i.email === 'nina@eksempel.no');
    expect(inv).toMatchObject({ navn: 'Nina Nabo', status: 'apnet' });
    expect(inv.sist_sett).toBeGreaterThan(Date.now() - 10_000);
    // Loggen har åpnet og nedlasting, med maskert IP.
    const logg = t.app.ctx.db.all<{ hva: string; ip: string }>('SELECT hva, ip FROM invitasjon_logg WHERE invitasjon_id = ? ORDER BY id', inv.id);
    expect(logg.map((l) => l.hva)).toEqual(['sendt', 'apnet', 'lastet_ned']);
    expect(logg[1].ip).toMatch(/x$/);
  });

  it('økten gjelder bare invitasjonen den hører til', async () => {
    const a = await inviter({ path: '/Ferie', email: 'en@eksempel.no' });
    const b = await inviter({ path: '/Hemmelig', email: 'to@eksempel.no' });
    const økt = await apne(nokkelFra(a.json.url));
    expect((await t.api('GET', `/api/public/${b.json.share.token}`, undefined, '', { cookie: økt.cookie })).status).toBe(401);
    // En falsk informasjonskapsel gir ingenting.
    expect((await t.api('GET', `/api/public/${a.json.share.token}`, undefined, '', { cookie: `skjold_gjest=${'A'.repeat(43)}` })).status).toBe(401);
  });

  it('rettigheter: redigere i en mappe gir opplasting, ikke mer', async () => {
    const r = await inviter({ path: '/Ferie', email: 'red@eksempel.no', role: 'editor' });
    const a = await apne(nokkelFra(r.json.url), 'Redaktør');
    const h = { cookie: a.cookie };
    const opp = await t.put(`/api/public/${r.json.share.token}/upload?path=/fra-gjest.txt`, 'hei', h, '');
    expect(opp.status).toBe(200);
    expect((await t.api('GET', `/api/files?path=${enc('/Ferie')}`)).json.entries.some((e: any) => e.name === 'fra-gjest.txt')).toBe(true);
    const logg = t.app.ctx.db.all<{ hva: string }>('SELECT l.hva FROM invitasjon_logg l JOIN invitasjoner i ON i.id = l.invitasjon_id WHERE i.email = ?', 'red@eksempel.no');
    expect(logg.map((l) => l.hva)).toContain('lastet_opp');
  });

  it('feil, endret og utløpt nøkkel virker ikke', async () => {
    const r = await inviter({ path: '/Ferie/plan.txt', email: 'kort@eksempel.no', dager: 1 });
    expect(Math.round((r.json.invitasjon.utloper - Date.now()) / 86_400_000)).toBe(1);
    const nokkel = nokkelFra(r.json.url);
    expect((await t.api('POST', '/api/gjest/info', { nokkel: nokkel.slice(0, -2) + 'xx' }, '')).status).toBe(404);
    expect((await t.api('POST', '/api/gjest/info', {}, '')).status).toBe(404);
    // Nøkkel signert med en annen hemmelighet.
    const falsk = lagNokkel('feil', { tjeneste: 'drive', id: r.json.invitasjon.id, ressurs: r.json.share.file_id, epost: 'kort@eksempel.no', utloper: Date.now() + 86_400_000 });
    expect((await t.api('POST', '/api/gjest/apne', { nokkel: falsk, navn: 'X' }, '')).status).toBe(404);
    // Utløpt: både lenken og økten.
    const a = await apne(nokkel);
    expect(a.status).toBe(200);
    t.app.ctx.db.run('UPDATE invitasjoner SET expires_at = ? WHERE id = ?', Date.now() - 1000, r.json.invitasjon.id);
    t.app.ctx.db.run('UPDATE shares SET expires_at = ? WHERE id = ?', Date.now() - 1000, r.json.share.id);
    expect((await t.api('POST', '/api/gjest/info', { nokkel }, '')).status).toBe(404);
    expect((await t.api('GET', `/api/public/${r.json.share.token}`, undefined, '', { cookie: a.cookie })).status).toBe(410);
    const liste = await t.api('GET', `/api/invitasjoner?path=${enc('/Ferie/plan.txt')}`);
    expect(liste.json.invitasjoner[0].status).toBe('utlopt');
    expect((await t.api('POST', `/api/invitasjoner/${r.json.invitasjon.id}/send`, {})).status).toBe(410);
  });

  it('send på nytt (med ny melding) og «Fjern tilgang»', async () => {
    const r = await inviter({ path: '/Ferie', email: 'igjen@eksempel.no' });
    const id = r.json.invitasjon.id;
    const nytt = await t.api('POST', `/api/invitasjoner/${id}/send`, { message: 'Glemte du denne?' });
    expect(nytt.status).toBe(200);
    expect(nytt.json.url).toBe(r.json.url);
    expect(nytt.json.invitasjon).toMatchObject({ melding: 'Glemte du denne?', sendt_antall: 2 });
    expect(smtp.brev.at(-1)!.tekst).toContain('Glemte du denne?');
    // Andre brukere kan ikke se, sende eller fjerne.
    expect((await t.api('POST', `/api/invitasjoner/${id}/send`, {}, ola.token)).status).toBe(404);
    expect((await t.api('DELETE', `/api/invitasjoner/${id}`, undefined, ola.token)).status).toBe(404);
    expect((await t.api('GET', `/api/invitasjoner?path=${enc('/Ferie')}`, undefined, ola.token)).status).toBe(404);
    const a = await apne(nokkelFra(r.json.url));
    expect((await t.api('GET', `/api/public/${r.json.share.token}`, undefined, '', { cookie: a.cookie })).status).toBe(200);
    expect((await t.api('DELETE', `/api/invitasjoner/${id}`)).status).toBe(200);
    // Trukket tilbake: lenken, delelenken og økten virker ikke.
    expect((await t.api('POST', '/api/gjest/info', { nokkel: nokkelFra(r.json.url) }, '')).status).toBe(404);
    expect((await t.api('GET', `/api/public/${r.json.share.token}`, undefined, '', { cookie: a.cookie })).status).toBe(404);
    expect((await t.api('GET', `/api/invitasjoner?path=${enc('/Ferie')}`)).json.invitasjoner.some((i: any) => i.id === id)).toBe(false);
  });

  it('«Glem meg» sletter økten', async () => {
    const r = await inviter({ path: '/Ferie', email: 'glem@eksempel.no' });
    const a = await apne(nokkelFra(r.json.url));
    const g = await t.api('POST', '/api/gjest/glem', {}, '', { cookie: a.cookie });
    expect(g.status).toBe(200);
    expect(String(g.headers['set-cookie'])).toContain('Max-Age=0');
    expect((await t.api('GET', `/api/public/${r.json.share.token}`, undefined, '', { cookie: a.cookie })).status).toBe(401);
    // Navnet kan skrives inn igjen med lenken.
    expect((await apne(nokkelFra(r.json.url))).status).toBe(200);
  });

  it('grenser: åpne og feil nøkler', async () => {
    const r = await inviter({ path: '/Ferie', email: 'mange@eksempel.no' });
    const nokkel = nokkelFra(r.json.url);
    const svar: number[] = [];
    for (let i = 0; i < 11; i++) svar.push((await t.api('POST', '/api/gjest/apne', { nokkel, navn: `N${i}` }, '')).status);
    expect(svar.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(svar[10]).toBe(429);
    const feil: number[] = [];
    for (let i = 0; i < 25; i++) feil.push((await t.api('POST', '/api/gjest/info', { nokkel: `x${i}.y` }, '')).status);
    expect(feil).toContain(429);
  });

  it('en bruker på serveren får vanlig deling, og bare eieren kan invitere', async () => {
    const r = await inviter({ path: '/Ferie/plan.txt', email: 'ola@eksempel.no' });
    expect(r.json.share).toMatchObject({ kind: 'user' });
    expect(r.json.invitasjon).toBeUndefined();
    expect(r.json.url).toBe('https://drive.eksempel.no/delt-med-meg');
    expect((await inviter({ path: '/Ferie', email: 'x@eksempel.no' }, ola.token)).status).toBe(404);
  });

  it('SMTP-feil: delingen lages, eieren får lenken', async () => {
    const dårlig = await falskSmtp({ avvis: true });
    const t2 = await makeApp({ env: { PUBLIC_URL: 'https://drive.eksempel.no', SKJOLD_EPOST_SMTP_URL: dårlig.url } });
    try {
      await setupAdmin(t2);
      await t2.put(`/api/files/upload?path=${enc('/a.txt')}`, 'a');
      const r = await t2.api('POST', '/api/shares/email', { path: '/a.txt', email: 'g@eksempel.no' });
      expect(r.json.email).toEqual({ sent: false, reason: 'smtp_feil' });
      expect(r.json.url).toMatch(/\/g\//);
      expect(r.json.invitasjon.sendt_antall).toBe(0);
    } finally {
      await t2.stop();
      await dårlig.lukk();
    }
  });

  it('uten HTTPS-adresse sendes ingen e-post', async () => {
    const t2 = await makeApp({ env: { PUBLIC_URL: 'http://drive.eksempel.no', SKJOLD_EPOST_SMTP_URL: smtp.url } });
    try {
      await setupAdmin(t2);
      await t2.put(`/api/files/upload?path=${enc('/a.txt')}`, 'a');
      const før = smtp.brev.length;
      const r = await t2.api('POST', '/api/shares/email', { path: '/a.txt', email: 'g@eksempel.no' });
      expect(r.json.email).toEqual({ sent: false, reason: 'link_not_https' });
      expect(smtp.brev.length).toBe(før);
    } finally {
      await t2.stop();
    }
  });
});
