import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setSetting } from '../src/context.js';
import { ventende } from '../src/glemt.js';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';

/** «Glemt passordet?»: Bilder lager engangsnøkkelen og ber Skjold Cloud sende lenken. */
describe('glemt passord', () => {
  let t: TestApp;
  const kall: { url: string; body: any }[] = [];
  let svar: () => Response = () => Response.json({ sendt: true });
  const ferdig = async () => {
    while (ventende.size) await Promise.all([...ventende]);
  };
  const glemt = (bruker_eller_epost: string, ip = '10.0.0.1') =>
    t.f.inject({ method: 'POST', url: '/api/auth/glemt', payload: { bruker_eller_epost }, remoteAddress: ip }).then((r) => ({ status: r.statusCode, json: r.json(), body: r.body }));
  const lenkeTil = (adr: string) => kall.filter((k) => k.body.til === adr && !k.body.hva).at(-1)?.body.lenke as string | undefined;
  const nøkkel = (lenke: string) => new URL(lenke).searchParams.get('t')!;
  const koble = () => setSetting(t.ctx.sql, 'cloud', { url: 'https://sky.eksempel.no', server_id: 'srv_bilder', server_secret: 'hemmelig', oidc: null, paired_at: new Date().toISOString() });
  const fetchFalsk = (async (url: string, init: RequestInit) => {
    if (String(url).includes('/api/cloud/epost/')) {
      kall.push({ url: String(url), body: JSON.parse(String(init.body)) });
      return svar();
    }
    throw new Error('ikke i testen');
  }) as typeof fetch;

  beforeAll(async () => {
    t = await makeApp({ fetch: fetchFalsk, env: { PUBLIC_URL: 'https://bilder.eksempel.no' } });
    await setupAdmin(t);
    expect((await t.api('POST', '/api/admin/users', { email: 'kari@eksempel.no', name: 'Kari', password: 'gammelt-passord' })).status).toBe(200);
  });
  afterAll(async () => t.stop());

  it('uten Skjold Cloud: samme svar og ingenting sendt', async () => {
    expect((await t.api('GET', '/api/auth/glemt', undefined, '')).json).toEqual({ tilgjengelig: false });
    expect((await glemt('kari@eksempel.no', '10.0.0.9')).status).toBe(200);
    await ferdig();
    expect(kall).toHaveLength(0);
  });

  it('samme svar og omtrent samme tid for kontoer som finnes og ikke finnes', async () => {
    await koble();
    expect((await t.api('GET', '/api/auth/glemt', undefined, '')).json).toEqual({ tilgjengelig: true });
    const t0 = Date.now();
    const a = await glemt('Kari@eksempel.no', '10.0.0.2');
    const ta = Date.now() - t0;
    const t1 = Date.now();
    const b = await glemt('finnes-ikke@eksempel.no', '10.0.0.3');
    const tb = Date.now() - t1;
    expect(a.status).toBe(200);
    expect(a.body).toBe(b.body);
    expect(a.json.melding).toMatch(/Hvis kontoen finnes/);
    expect(Math.abs(ta - tb)).toBeLessThan(150);
    await ferdig();
    expect(kall.map((k) => k.body.til)).toEqual(['kari@eksempel.no']);
    expect(kall[0]!.url).toBe('https://sky.eksempel.no/api/cloud/epost/tilbakestill');
    expect(kall[0]!.body).toMatchObject({ navn: 'Kari', utloper_min: 30 });
    expect(kall[0]!.body.lenke).toMatch(/^https:\/\/bilder\.eksempel\.no\/tilbakestill\?t=[A-Za-z0-9_-]{43}$/);
    const rader = await t.ctx.sql.query<{ token_hash: string }>('SELECT token_hash FROM password_resets');
    expect(rader).toHaveLength(1);
    expect(rader[0]!.token_hash).not.toContain(nøkkel(kall[0]!.body.lenke));
  });

  it('nytt passord: øktene logges ut, sperren nullstilles, kvittering sendes, og lenken virker én gang', async () => {
    const gammel = nøkkel(lenkeTil('kari@eksempel.no')!);
    await glemt('kari@eksempel.no', '10.0.0.4');
    await ferdig();
    const tok = nøkkel(lenkeTil('kari@eksempel.no')!);
    expect((await t.api('POST', '/api/auth/tilbakestill/sjekk', { t: gammel }, '')).status).toBe(400);   // den nye gjør den gamle ugyldig
    expect((await t.api('POST', '/api/auth/tilbakestill/sjekk', { t: tok }, '')).json).toMatchObject({ ok: true, epost: 'kari@eksempel.no', har_passord: true });

    const økt = (await t.api('POST', '/api/auth/login', { email: 'kari@eksempel.no', password: 'gammelt-passord' }, '')).json.token;
    expect((await t.api('GET', '/api/me', undefined, økt)).status).toBe(200);
    for (let i = 0; i < 6; i++) await t.f.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'kari@eksempel.no', password: 'feil' }, remoteAddress: '10.9.9.9' });
    expect((await t.f.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'kari@eksempel.no', password: 'feil' }, remoteAddress: '10.9.9.9' })).statusCode).toBe(429);

    expect((await t.api('POST', '/api/auth/tilbakestill', { t: tok, passord: 'kort' }, '')).status).toBe(400);
    const r = await t.api('POST', '/api/auth/tilbakestill', { t: tok, passord: 'helt-nytt-passord' }, '');
    expect(r.status).toBe(200);
    expect((await t.api('GET', '/api/me', undefined, økt)).status).toBe(401);
    const inn = await t.f.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'kari@eksempel.no', password: 'helt-nytt-passord' }, remoteAddress: '10.9.9.9' });
    expect(inn.statusCode).toBe(200);
    const igjen = await t.api('POST', '/api/auth/tilbakestill', { t: tok, passord: 'enda-et-passord' }, '');
    expect(igjen.status).toBe(400);
    expect(igjen.body).toMatch(/allerede brukt/);
    await ferdig();
    expect(kall.at(-1)!.body).toEqual({ til: 'kari@eksempel.no', navn: 'Kari', hva: 'endret', lenke: 'https://bilder.eksempel.no/' });
  });

  it('feil og utløpt nøkkel avvises', async () => {
    expect((await t.api('POST', '/api/auth/tilbakestill', { t: 'x'.repeat(43), passord: 'helt-nytt-passord' }, '')).status).toBe(400);
    await glemt('kari@eksempel.no', '10.0.0.6');
    await ferdig();
    const tok = nøkkel(lenkeTil('kari@eksempel.no')!);
    await t.ctx.sql.query(`UPDATE password_resets SET expires_at = now() - interval '1 second'`);
    const r = await t.api('POST', '/api/auth/tilbakestill', { t: tok, passord: 'helt-nytt-passord' }, '');
    expect(r.status).toBe(400);
    expect(r.body).toMatch(/utløpt/);
  });

  it('bruker fra «Logg inn med Skjold» uten e-post får ingenting, men samme svar; med e-post kan den lage passord', async () => {
    await t.ctx.sql.query(`INSERT INTO users (email, name, role, skjold_sub) VALUES ('sub-x@skjold', 'X', 'user', 'sub-x'), ('sk@eksempel.no', 'Sk', 'user', 'sub-sk')`);
    const før = kall.length;
    expect((await glemt('sub-x@skjold', '10.0.1.1')).json.melding).toMatch(/Hvis kontoen finnes/);
    await ferdig();
    expect(kall.length).toBe(før);
    await glemt('sk@eksempel.no', '10.0.1.2');
    await ferdig();
    const tok = nøkkel(lenkeTil('sk@eksempel.no')!);
    expect((await t.api('POST', '/api/auth/tilbakestill/sjekk', { t: tok }, '')).json.har_passord).toBe(false);
    expect((await t.api('POST', '/api/auth/tilbakestill', { t: tok, passord: 'mitt-forste-passord' }, '')).status).toBe(200);
    expect((await t.api('POST', '/api/auth/login', { email: 'sk@eksempel.no', password: 'mitt-forste-passord' }, '')).status).toBe(200);
  });

  it('grenser per IP + konto og per konto', async () => {
    const s: number[] = [];
    for (let i = 0; i < 4; i++) s.push((await glemt('noen@eksempel.no', '10.1.1.1')).status);
    expect(s).toEqual([200, 200, 200, 429]);
    const s2: number[] = [];
    for (let i = 0; i < 3; i++) s2.push((await glemt('noen@eksempel.no', `10.1.2.${i}`)).status);
    expect(s2).toEqual([200, 200, 429]);
    await ferdig();
  });

  it('administratoren: «Send lenke for nytt passord»', async () => {
    const users = (await t.api('GET', '/api/admin/users')).json as { id: string; email: string }[];
    const kari = users.find((u) => u.email === 'kari@eksempel.no')!;
    const x = users.find((u) => u.email === 'sub-x@skjold')!;
    const r = await t.api('POST', `/api/admin/users/${kari.id}/tilbakestill`);
    expect(r.status).toBe(200);
    expect(r.json.email).toEqual({ sent: true });
    expect((await t.api('POST', `/api/admin/users/${x.id}/tilbakestill`)).status).toBe(400);
    const kariTok = (await t.api('POST', '/api/auth/login', { email: 'kari@eksempel.no', password: 'helt-nytt-passord' }, '')).json.token;
    expect((await t.api('POST', `/api/admin/users/${kari.id}/tilbakestill`, undefined, kariTok)).status).toBe(403);
    svar = () => Response.json({ sendt: false, grunn: 'ikke_satt_opp' });
    expect((await t.api('POST', `/api/admin/users/${kari.id}/tilbakestill`)).json.email).toEqual({ sent: false, reason: 'ikke_satt_opp' });
  });
});
