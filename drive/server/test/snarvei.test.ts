import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adresseTillatt, adresseliste, lesSnarvei, nyDokumentAdresse, skrivSnarvei, snarveiAppFor, snarveiFilnavn, snarveiTittel } from '../src/snarvei.js';
import { kindOf, mimeFor } from '../src/mime.js';
import { addUser, enc, makeApp, setupAdmin, type TestApp } from './helpers.js';

// Snarveier til Skjold Skriv og Skjold Notat (docs/KONTRAKT.md, «Snarveier til Skriv og Notat»).

const gyldig = { skjold: 'snarvei', v: 1, app: 'skriv', id: 'abc-123', url: 'https://skriv.eksempel.no/?doc=abc-123', tittel: 'Rapport', endret: '2026-11-30T12:00:00Z' };

describe('snarvei: lesing og sjekk', () => {
  it('leser en gyldig snarvei og normaliserer den', () => {
    const s = lesSnarvei(JSON.stringify({ ...gyldig, tittel: '  Rapport\n om  lyd ', utdrag: 'Første avsnitt' }));
    expect(s).toEqual({ ...gyldig, tittel: 'Rapport om lyd', endret: '2026-11-30T12:00:00.000Z', utdrag: 'Første avsnitt' });
    expect(lesSnarvei(skrivSnarvei(s!))).toEqual(s);
  });

  it('avviser feil format, ukjent app, manglende id og farlige adresser', () => {
    expect(lesSnarvei('ikke json')).toBeNull();
    expect(lesSnarvei('[]')).toBeNull();
    expect(lesSnarvei({ ...gyldig, skjold: 'noe' })).toBeNull();
    expect(lesSnarvei({ ...gyldig, v: 2 })).toBeNull();
    expect(lesSnarvei({ ...gyldig, app: 'regneark' })).toBeNull();
    expect(lesSnarvei({ ...gyldig, id: '' })).toBeNull();
    expect(lesSnarvei({ ...gyldig, id: 'x'.repeat(201) })).toBeNull();
    expect(lesSnarvei({ ...gyldig, url: 'javascript:alert(1)' })).toBeNull();
    expect(lesSnarvei({ ...gyldig, url: 'data:text/html,hei' })).toBeNull();
    expect(lesSnarvei({ ...gyldig, url: 'https://bruker:passord@skriv.eksempel.no/' })).toBeNull();
    expect(lesSnarvei('x'.repeat(20000))).toBeNull();
  });

  it('tittel mangler eller endret er ugyldig: standardverdier', () => {
    const s = lesSnarvei({ ...gyldig, tittel: undefined, endret: 'i går' })!;
    expect(s.tittel).toBe('Uten tittel');
    expect(s.endret).toBe('1970-01-01T00:00:00.000Z');
  });

  it('kjenner igjen endelsen og MIME-typen, og lager filnavn', () => {
    expect(snarveiAppFor('Rapport.skjold-skriv')).toBe('skriv');
    expect(snarveiAppFor('Møte.SKJOLD-NOTAT')).toBe('notat');
    expect(snarveiAppFor('x.bin', 'application/vnd.skjold.notat+json')).toBe('notat');
    expect(snarveiAppFor('rapport.pdf', 'application/pdf')).toBeNull();
    expect(snarveiFilnavn('A/B: «utkast»?', 'skriv')).toBe('A-B- «utkast»-.skjold-skriv');
    expect(snarveiFilnavn('  ', 'notat')).toBe('Uten tittel.skjold-notat');
    expect(snarveiFilnavn('..', 'notat')).toBe('Uten tittel.skjold-notat');
    expect(snarveiTittel('Møtenotat.skjold-notat')).toBe('Møtenotat');
    expect(mimeFor('Rapport.skjold-skriv')).toBe('application/vnd.skjold.skriv+json');
    expect(kindOf('application/vnd.skjold.notat+json', 'file')).toBe('document');
  });

  it('tillatte adresser: samme opphav og sti, ikke lignende verter', () => {
    const baser = adresseliste('https://skriv.eksempel.no, http://192.168.1.20:8090/skriv/ ugyldig javascript:x');
    expect(baser).toEqual(['https://skriv.eksempel.no', 'http://192.168.1.20:8090/skriv']);
    expect(adresseTillatt('https://skriv.eksempel.no/?doc=1', baser)).toBe(true);
    expect(adresseTillatt('https://skriv.eksempel.no', baser)).toBe(true);
    expect(adresseTillatt('http://192.168.1.20:8090/skriv/?doc=1', baser)).toBe(true);
    expect(adresseTillatt('http://192.168.1.20:8090/skrivx/?doc=1', baser)).toBe(false);
    expect(adresseTillatt('http://192.168.1.20:8091/skriv/', baser)).toBe(false);
    expect(adresseTillatt('http://skriv.eksempel.no/?doc=1', baser)).toBe(false);
    expect(adresseTillatt('https://skriv.eksempel.no.ond.example/?doc=1', baser)).toBe(false);
    expect(adresseTillatt('https://ond.example/?u=https://skriv.eksempel.no', baser)).toBe(false);
    expect(adresseTillatt('https://skriv.eksempel.no@ond.example/', baser)).toBe(false);
    expect(adresseTillatt('https://skriv.eksempel.no/', [])).toBe(false);
  });

  it('lager adressen for «Ny» i appen', () => {
    const u = new URL(nyDokumentAdresse('https://notat.eksempel.no/', { tittel: 'Møte', mappe: 'm1', drive: 'https://drive.eksempel.no' }));
    expect(u.origin + u.pathname).toBe('https://notat.eksempel.no/');
    expect(Object.fromEntries(u.searchParams)).toEqual({ ny: '1', tittel: 'Møte', drive_mappe: 'm1', drive: 'https://drive.eksempel.no' });
  });
});

describe('snarvei: API', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await makeApp({ env: { SKJOLD_SKRIV_URL: 'https://skriv.eksempel.no' } });
    await setupAdmin(t);
  });
  afterAll(async () => t.stop());

  const skriv = (id: string, tittel: string, extra: Record<string, unknown> = {}) =>
    t.api('POST', '/api/snarvei', { app: 'skriv', id, url: `https://skriv.eksempel.no/?doc=${id}`, tittel, ...extra });

  it('adressene: fra miljøet, så fra Administrasjon; /api/apps viser dem', async () => {
    expect((await t.api('GET', '/api/admin/apper')).json).toEqual({
      skriv: { adresser: ['https://skriv.eksempel.no'], fra: 'miljo' },
      notat: { adresser: [], fra: 'ingen' },
    });
    expect((await t.api('PUT', '/api/admin/apper', { notat: 'ftp://x' })).status).toBe(400);
    const r = await t.api('PUT', '/api/admin/apper', { notat: ['https://notat.eksempel.no/'] });
    expect(r.json.notat).toEqual({ adresser: ['https://notat.eksempel.no'], fra: 'innstilling' });
    const apps = (await t.api('GET', '/api/apps')).json.apps;
    expect(apps.find((a: any) => a.id === 'notat')).toMatchObject({ url: 'https://notat.eksempel.no', snarvei: { ext: '.skjold-notat', ny: true } });
    expect(apps.find((a: any) => a.id === 'skriv')).toMatchObject({ url: 'https://skriv.eksempel.no', snarvei: { ny: true } });
  });

  it('lager snarveien i «Skjold Skriv», oppdaterer den med samme id og gir nytt navn ved ny tittel', async () => {
    const a = await skriv('d1', 'Rapport');
    expect(a.status).toBe(200);
    expect(a.json.ny).toBe(true);
    expect(a.json.entry).toMatchObject({ name: 'Rapport.skjold-skriv', path: '/Skjold Skriv/Rapport.skjold-skriv', mime: 'application/vnd.skjold.skriv+json' });
    const b = await skriv('d1', 'Rapport om lyd', { utdrag: 'Innledning' });
    expect(b.json.ny).toBe(false);
    expect(b.json.entry.id).toBe(a.json.entry.id);
    expect(b.json.entry.name).toBe('Rapport om lyd.skjold-skriv');
    const les = await t.api('GET', `/api/snarvei?id=${a.json.entry.id}`);
    expect(les.json).toMatchObject({ app: 'skriv', id: 'd1', tittel: 'Rapport om lyd', utdrag: 'Innledning', kjent: true, produkt: 'Skjold Skriv' });
    // Åpnet: kommer på Hjem.
    expect((await t.api('GET', '/api/home')).json.files.some((f: any) => f.id === a.json.entry.id && f.reason === 'opened')).toBe(true);
    // Et annet dokument med samme tittel får eget navn.
    const c = await skriv('d2', 'Rapport om lyd');
    expect(c.json.entry.name).toBe('Rapport om lyd (2).skjold-skriv');
    // Søk etter dokumenter finner snarveiene.
    const s = await t.api('GET', `/api/search?q=${enc('Rapport')}&type=document`);
    expect(s.json.entries.map((e: any) => e.name)).toContain('Rapport om lyd.skjold-skriv');
  });

  it('avviser adresser som ikke hører til appen, og apper uten adresse', async () => {
    const r = await t.api('POST', '/api/snarvei', { app: 'skriv', id: 'x', url: 'https://ond.example/?doc=x', tittel: 'Lur' });
    expect(r.status).toBe(403);
    expect((await t.api('POST', '/api/snarvei', { app: 'skriv', id: 'x', url: 'javascript:alert(1)' })).status).toBe(400);
    expect((await t.api('POST', '/api/snarvei', { app: 'tegn', id: 'x', url: 'https://skriv.eksempel.no/' })).status).toBe(400);
    await t.api('PUT', '/api/admin/apper', { notat: null });
    const n = await t.api('POST', '/api/snarvei', { app: 'notat', id: 'p1', url: 'https://notat.eksempel.no/#page=p1', tittel: 'Møte' });
    expect(n.status).toBe(403);
    expect(n.json.error).toMatch(/Administrasjon/);
    await t.api('PUT', '/api/admin/apper', { notat: 'https://notat.eksempel.no' });
  });

  it('legger snarveien i oppgitt mappe, også en som er delt med meg som redaktør, men ikke som leser', async () => {
    const m = await t.api('POST', '/api/files/folder', { path: '/Prosjekt' });
    const r = await t.api('POST', '/api/snarvei', { app: 'notat', id: 'p1', url: 'https://notat.eksempel.no/#page=p1', tittel: 'Møtenotat', mappe: m.json.id });
    expect(r.json.entry.path).toBe('/Prosjekt/Møtenotat.skjold-notat');
    const root = await t.api('POST', '/api/snarvei', { app: 'notat', id: 'p9', url: 'https://notat.eksempel.no/#page=p9', tittel: 'I roten', mappe: 'root' });
    expect(root.json.entry.path).toBe('/I roten.skjold-notat');

    const ola = await addUser(t, 'ola');
    const delt = await t.api('POST', '/api/files/folder', { path: '/Felles' });
    const lest = await t.api('POST', '/api/files/folder', { path: '/Lesbar' });
    await t.api('POST', '/api/shares', { id: delt.json.id, kind: 'user', email: 'ola@eksempel.no', role: 'editor' });
    await t.api('POST', '/api/shares', { id: lest.json.id, kind: 'user', email: 'ola@eksempel.no', role: 'viewer' });
    const o = await t.api('POST', '/api/snarvei', { app: 'notat', id: 'o1', url: 'https://notat.eksempel.no/#page=o1', tittel: 'Olas side', mappe: delt.json.id }, ola.token);
    expect(o.status).toBe(200);
    expect(o.json.entry.path).toBe('/Felles/Olas side.skjold-notat');
    // Samme dokument igjen oppdaterer den i den delte mappa.
    const o2 = await t.api('POST', '/api/snarvei', { app: 'notat', id: 'o1', url: 'https://notat.eksempel.no/#page=o1', tittel: 'Olas side 2', mappe: delt.json.id }, ola.token);
    expect(o2.json).toMatchObject({ ny: false, entry: { id: o.json.entry.id, name: 'Olas side 2.skjold-notat' } });
    const v = await t.api('POST', '/api/snarvei', { app: 'notat', id: 'o2', url: 'https://notat.eksempel.no/#page=o2', tittel: 'Nei', mappe: lest.json.id }, ola.token);
    expect(v.status).toBe(404);
  });

  it('nettleserflyten: ikke innlogget går til innlogging, så lagres og sendes tilbake bare til kjente adresser', async () => {
    const q = `app=skriv&id=d3&url=${enc('https://skriv.eksempel.no/?doc=d3')}&tittel=Notat`;
    const ut = await t.api('GET', `/api/snarvei/ny?${q}`, undefined, '');
    expect(ut.status).toBe(302);
    expect(ut.headers.location).toBe(`/?neste=${enc(`/api/snarvei/ny?${q}`)}`);

    const fraSkriv = { referer: 'https://skriv.eksempel.no/?doc=d3' };
    const tilbake = await t.api('GET', `/api/snarvei/ny?${q}&tilbake=${enc('https://skriv.eksempel.no/?doc=d3')}`, undefined, undefined, fraSkriv);
    expect(tilbake.status).toBe(303);
    expect(tilbake.headers.location).toBe('https://skriv.eksempel.no/?doc=d3');

    const ond = await t.api('GET', `/api/snarvei/ny?${q}&tilbake=${enc('https://ond.example/')}`, undefined, undefined, fraSkriv);
    expect(ond.status).toBe(200);
    expect(ond.body).toContain('Oppdatert i Drive');
    expect(ond.body).not.toContain('ond.example');

    const feil = await t.api('GET', `/api/snarvei/ny?app=skriv&id=d4&url=${enc('https://ond.example/')}&tittel=${enc('<b>x</b>')}`, undefined, undefined, fraSkriv);
    expect(feil.status).toBe(403);
    expect(feil.body).toContain('Kunne ikke legge i Drive');
    expect(feil.body).not.toContain('<b>x</b>');
  });

  it('CSRF: en fremmed side kan ikke lage snarveier med en lenke (GET); brukeren må bekrefte i Drive', async () => {
    const q = `app=skriv&id=csrf1&url=${enc('https://skriv.eksempel.no/?doc=csrf1')}&tittel=${enc('<i>Ond</i>')}`;
    const ond = await t.api('GET', `/api/snarvei/ny?${q}`, undefined, undefined, { referer: 'https://ond.example/side' });
    expect(ond.status).toBe(200);
    expect(ond.body).toContain('Legge i Drive?');
    expect(ond.body).not.toContain('<i>Ond</i>');
    const finnes = await t.api('GET', `/api/search?q=${enc('Ond')}`);
    expect(JSON.stringify(finnes.json)).not.toContain('csrf1');
    const lenke = /href="([^"]+bekreft=[^"]+)"/.exec(ond.body)![1].replace(/&#38;/g, '&');
    // Feil bekreftelse virker ikke.
    const feil = await t.api('GET', lenke.replace(/bekreft=[^&]+/, 'bekreft=feil'), undefined, undefined, { referer: 'https://ond.example/side' });
    expect(feil.body).toContain('Legge i Drive?');
    const ok = await t.api('GET', lenke, undefined, undefined, { 'sec-fetch-site': 'same-origin' });
    expect(ok.body).toContain('Lagt i Drive');
    // Bekreftelsen fra én økt virker ikke i en annen.
    const annen = await t.api('POST', '/api/auth/login', { username: 'kari', password: 'hemmelig-passord' }, '');
    expect(annen.status).toBe(200);
    const x = await t.api('GET', lenke.replace('csrf1', 'csrf2'), undefined, annen.json.token, { referer: 'https://ond.example/' });
    expect(x.body).toContain('Legge i Drive?');
  });

  it('en fil som ikke er en gyldig snarvei gir 422', async () => {
    const up = await t.put(`/api/files/upload?path=${enc('/Falsk.skjold-skriv')}`, '{"skjold":"snarvei","v":1,"app":"skriv","id":"x","url":"javascript:alert(1)"}');
    expect(up.json.mime).toBe('application/vnd.skjold.skriv+json');
    expect((await t.api('GET', `/api/snarvei?id=${up.json.id}`)).status).toBe(422);
  });
});

describe('standardadresse fra Drives egen adresse', () => {
  it('bytter «drive» først i vertsnavnet', async () => {
    const { standardAdresse } = await import('../src/routes/snarvei.js');
    expect(standardAdresse('https://drive.eksempel.no', 'skriv')).toBe('https://skriv.eksempel.no');
    expect(standardAdresse('https://drive-hytta.eksempel.no/', 'notat')).toBe('https://notat-hytta.eksempel.no');
    expect(standardAdresse('https://filer.eksempel.no', 'skriv')).toBeNull();
    expect(standardAdresse('http://drive.eksempel.no', 'skriv')).toBeNull();
    expect(standardAdresse(undefined, 'skriv')).toBeNull();
    expect(standardAdresse('https://drivex.eksempel.no', 'skriv')).toBeNull();
  });
});
