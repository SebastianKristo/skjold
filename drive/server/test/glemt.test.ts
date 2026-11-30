import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ventende } from '../src/glemt.js';
import { addUser, makeApp, setupAdmin, type TestApp } from './helpers.js';

/** «Glemt passordet?»: Drive lager engangsnøkkelen og ber Skjold Cloud sende lenken. */
describe('glemt passord', () => {
  let t: TestApp;
  const kall: { url: string; body: any }[] = [];
  let svar: () => Response = () => Response.json({ sendt: true });
  const ferdig = async () => {
    while (ventende.size) await Promise.all([...ventende]);
  };
  const glemt = (bruker_eller_epost: string, ip = '10.0.0.1') =>
    t.app.f.inject({ method: 'POST', url: '/api/auth/glemt', payload: { bruker_eller_epost }, remoteAddress: ip }).then((r) => ({ status: r.statusCode, json: r.json(), body: r.body }));
  const lenkeTil = (adr: string) => kall.filter((k) => k.body.til === adr && !k.body.hva).at(-1)?.body.lenke as string | undefined;
  const nøkkel = (lenke: string) => new URL(lenke).searchParams.get('t')!;
  const koble = () =>
    t.app.ctx.db.setSetting('cloud', { url: 'https://hjem.eksempel.no', server_id: 'srv_abc', server_secret: 'sks_hemmelig', oidc: null, paired_at: '', auto: false });

  beforeAll(async () => {
    t = await makeApp({ env: { PUBLIC_URL: 'https://drive.eksempel.no' } });
    await setupAdmin(t);
    await addUser(t, 'ola', 'gammelt-passord');
    (t.app.ctx as { fetch: typeof fetch }).fetch = (async (url: string, init: RequestInit) => {
      kall.push({ url: String(url), body: JSON.parse(String(init.body)) });
      return svar();
    }) as typeof fetch;
  });
  afterAll(async () => t.stop());

  it('uten Skjold Cloud: samme svar, ingenting sendt, og appene viser den gamle teksten', async () => {
    expect((await t.api('GET', '/api/auth/glemt', undefined, '')).json).toEqual({ tilgjengelig: false });
    const r = await glemt('ola', '10.0.0.9');
    expect(r.status).toBe(200);
    await ferdig();
    expect(kall).toHaveLength(0);
  });

  it('samme svar og omtrent samme tid for brukere som finnes og ikke finnes', async () => {
    koble();
    expect((await t.api('GET', '/api/auth/glemt', undefined, '')).json).toEqual({ tilgjengelig: true });
    const t0 = Date.now();
    const a = await glemt('ola', '10.0.0.2');
    const ta = Date.now() - t0;
    const t1 = Date.now();
    const b = await glemt('finnes-ikke', '10.0.0.3');
    const tb = Date.now() - t1;
    const c = await glemt('ingen@eksempel.no', '10.0.0.4');
    expect(a.status).toBe(200);
    expect(a.body).toBe(b.body);
    expect(b.body).toBe(c.body);
    expect(a.json.melding).toMatch(/Hvis kontoen finnes/);
    expect(Math.abs(ta - tb)).toBeLessThan(150);
    await ferdig();
    expect(kall.map((k) => k.body.til)).toEqual(['ola@eksempel.no']);
    const k = kall[0]!;
    expect(k.url).toBe('https://hjem.eksempel.no/api/cloud/epost/tilbakestill');
    expect(k.body).toMatchObject({ til: 'ola@eksempel.no', navn: 'ola', utloper_min: 30 });
    expect(k.body.lenke).toMatch(/^https:\/\/drive\.eksempel\.no\/tilbakestill\?t=[A-Za-z0-9_-]{43}$/);
    // bare sha256 av nøkkelen er lagret
    const rader = t.app.ctx.db.all<{ token_hash: string }>('SELECT token_hash FROM password_resets');
    expect(rader).toHaveLength(1);
    expect(rader[0]!.token_hash).not.toContain(nøkkel(k.body.lenke));
  });

  it('e-post virker også, og en ny lenke gjør den gamle ugyldig', async () => {
    const gammel = nøkkel(lenkeTil('ola@eksempel.no')!);
    await glemt('OLA@eksempel.no', '10.0.0.5');
    await ferdig();
    const ny = nøkkel(lenkeTil('ola@eksempel.no')!);
    expect(ny).not.toBe(gammel);
    expect((await t.api('POST', '/api/auth/tilbakestill/sjekk', { t: gammel }, '')).status).toBe(400);
    const s = await t.api('POST', '/api/auth/tilbakestill/sjekk', { t: ny }, '');
    expect(s.json).toMatchObject({ ok: true, brukernavn: 'ola', har_passord: true });
  });

  it('nytt passord: logger ut alle øktene, nullstiller sperren, sender kvittering, og lenken virker bare én gang', async () => {
    const økt = (await t.api('POST', '/api/auth/login', { username: 'ola', password: 'gammelt-passord' }, '')).json.token;
    expect((await t.api('GET', '/api/me', undefined, økt)).status).toBe(200);
    const ap = (await t.api('POST', '/api/me/app-passwords', { name: 'Synk' }, økt)).json.password as string;
    const dav = () => t.app.f.inject({ method: 'PROPFIND', url: '/dav/', headers: { authorization: `Basic ${Buffer.from(`ola:${ap}`).toString('base64')}`, depth: '0' } });
    expect((await dav()).statusCode).toBe(207);
    // sperr kontoen med feil passord fra en annen IP
    for (let i = 0; i < 6; i++) await t.app.f.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'ola', password: 'feil' }, remoteAddress: '10.9.9.9' });
    expect((await t.app.f.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'ola', password: 'feil' }, remoteAddress: '10.9.9.9' })).statusCode).toBe(429);

    const tok = nøkkel(lenkeTil('ola@eksempel.no')!);
    expect((await t.api('POST', '/api/auth/tilbakestill', { t: tok, passord: 'kort' }, '')).status).toBe(400);   // samme krav som før
    const r = await t.api('POST', '/api/auth/tilbakestill', { t: tok, passord: 'helt-nytt-passord' }, '');
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ok: true, brukernavn: 'ola' });
    expect((await t.api('GET', '/api/me', undefined, økt)).status).toBe(401);
    // app-passordet (WebDAV) er slettet
    expect((await dav()).statusCode).toBe(401);
    expect(t.app.ctx.db.get<{ n: number }>(`SELECT count(*) AS n FROM app_passwords a JOIN users u ON u.id = a.user_id WHERE u.username = 'ola'`)!.n).toBe(0);
    // sperren er borte, også for IP-en som feilet
    const inn = await t.app.f.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'ola', password: 'helt-nytt-passord' }, remoteAddress: '10.9.9.9' });
    expect(inn.statusCode).toBe(200);
    expect((await t.api('POST', '/api/auth/login', { username: 'ola', password: 'gammelt-passord' }, '')).status).toBe(401);
    // gjenbruk
    const igjen = await t.api('POST', '/api/auth/tilbakestill', { t: tok, passord: 'enda-et-passord' }, '');
    expect(igjen.status).toBe(400);
    expect(igjen.json.error ?? igjen.body).toMatch(/allerede brukt/);
    await ferdig();
    expect(kall.at(-1)!.body).toEqual({ til: 'ola@eksempel.no', navn: 'ola', hva: 'endret', lenke: 'https://drive.eksempel.no/' });
  });

  it('feil og utløpt nøkkel avvises', async () => {
    expect((await t.api('POST', '/api/auth/tilbakestill', { t: 'x'.repeat(43), passord: 'helt-nytt-passord' }, '')).status).toBe(400);
    expect((await t.api('POST', '/api/auth/tilbakestill', { passord: 'helt-nytt-passord' }, '')).status).toBe(400);
    await glemt('ola', '10.0.0.6');
    await ferdig();
    const tok = nøkkel(lenkeTil('ola@eksempel.no')!);
    t.app.ctx.db.run('UPDATE password_resets SET expires_at = ?', Date.now() - 1);
    const r = await t.api('POST', '/api/auth/tilbakestill', { t: tok, passord: 'helt-nytt-passord' }, '');
    expect(r.status).toBe(400);
    expect(r.body).toMatch(/utløpt/);
  });

  it('bruker uten e-post: ingenting sendes, men svaret er det samme', async () => {
    const c = await t.api('POST', '/api/admin/users', { username: 'uten', password: 'et-passord' });
    expect(c.status).toBe(200);
    const før = kall.length;
    const r = await glemt('uten', '10.0.0.7');
    expect(r.status).toBe(200);
    expect(r.json.melding).toMatch(/Hvis kontoen finnes/);
    await ferdig();
    expect(kall.length).toBe(før);
  });

  it('bruker fra «Logg inn med Skjold» uten passord kan lage et passord', async () => {
    t.app.ctx.db.run(`INSERT INTO users (id, username, email, name, role, skjold_sub, created_at) VALUES ('sk1', 'skjoldbruker', 'sk@eksempel.no', 'Skjold', 'user', 'sub-1', ?)`, Date.now());
    await glemt('sk@eksempel.no', '10.0.0.8');
    await ferdig();
    const tok = nøkkel(lenkeTil('sk@eksempel.no')!);
    expect((await t.api('POST', '/api/auth/tilbakestill/sjekk', { t: tok }, '')).json.har_passord).toBe(false);
    expect((await t.api('POST', '/api/auth/tilbakestill', { t: tok, passord: 'mitt-forste-passord' }, '')).status).toBe(200);
    expect((await t.api('POST', '/api/auth/login', { username: 'skjoldbruker', password: 'mitt-forste-passord' }, '')).status).toBe(200);
  });

  it('grenser per IP + konto og per konto', async () => {
    const s: number[] = [];
    for (let i = 0; i < 4; i++) s.push((await glemt('noen', '10.1.1.1')).status);
    expect(s).toEqual([200, 200, 200, 429]);
    // samme konto fra andre IP-er: 5 i timen til sammen
    const s2: number[] = [];
    for (let i = 0; i < 3; i++) s2.push((await glemt('noen', `10.1.2.${i}`)).status);
    expect(s2).toEqual([200, 200, 429]);
    // en konto som ikke finnes, får de samme grensene
    await ferdig();
  });

  it('administratoren: «Send lenke for nytt passord»', async () => {
    const users = (await t.api('GET', '/api/admin/users')).json.users as { id: string; username: string }[];
    const ola = users.find((u) => u.username === 'ola')!;
    const uten = users.find((u) => u.username === 'uten')!;
    const r = await t.api('POST', `/api/admin/users/${ola.id}/tilbakestill`);
    expect(r.status).toBe(200);
    expect(r.json.email).toEqual({ sent: true });
    expect(kall.at(-1)!.body.lenke).toMatch(/\/tilbakestill\?t=/);
    expect((await t.api('POST', `/api/admin/users/${uten.id}/tilbakestill`)).status).toBe(400);
    const olaTok = (await t.api('POST', '/api/auth/login', { username: 'ola', password: 'helt-nytt-passord' }, '')).json.token;
    expect((await t.api('POST', `/api/admin/users/${ola.id}/tilbakestill`, undefined, olaTok)).status).toBe(403);
    svar = () => Response.json({ sendt: false, grunn: 'ikke_satt_opp' });
    expect((await t.api('POST', `/api/admin/users/${ola.id}/tilbakestill`)).json.email).toEqual({ sent: false, reason: 'ikke_satt_opp' });
  });
});
