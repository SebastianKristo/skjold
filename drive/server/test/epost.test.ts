import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, enc, makeApp, setupAdmin, type TestApp } from './helpers.js';

/** Del med e-post (Skjold Post): Drive lager delingen og ber Skjold Cloud sende e-posten. */
describe('del med e-post', () => {
  let t: TestApp;
  const kall: { url: string; auth: string; body: any }[] = [];
  let svar: () => Response = () => Response.json({ sendt: true });
  beforeAll(async () => {
    t = await makeApp({ env: { PUBLIC_URL: 'https://drive.eksempel.no' } });
    await setupAdmin(t);
    await addUser(t, 'ola');
    await t.put(`/api/files/upload?path=${enc('/Ferie/plan.txt')}`, 'planen');
    (t.app.ctx as { fetch: typeof fetch }).fetch = (async (url: string, init: RequestInit) => {
      kall.push({ url: String(url), auth: String((init.headers as Record<string, string>).authorization), body: JSON.parse(String(init.body)) });
      return svar();
    }) as typeof fetch;
  });
  afterAll(async () => t.stop());

  it('uten Skjold Cloud: delingen lages, men e-posten sendes ikke', async () => {
    const r = await t.api('POST', '/api/shares/email', { path: '/Ferie', email: 'gjest@eksempel.no' });
    expect(r.status).toBe(200);
    expect(r.json.email).toEqual({ sent: false, reason: 'ikke_satt_opp' });
    expect(r.json.share).toMatchObject({ kind: 'link', role: 'viewer' });
    expect(r.json.url).toMatch(/^https:\/\/drive\.eksempel\.no\/g\//);
    expect(kall).toHaveLength(0);
  });

  it('koblet: gjest uten konto får en egen lenke på e-post', async () => {
    t.app.ctx.db.setSetting('cloud', { url: 'https://hjem.eksempel.no', server_id: 'srv_abc', server_secret: 'sks_hemmelig', oidc: null, paired_at: '', auto: false });
    const r = await t.api('POST', '/api/shares/email', { path: '/Ferie', email: 'Gjest@Eksempel.no', message: 'Her er planene', password: 'åpne', expires_at: Date.now() + 86_400_000 });
    expect(r.status).toBe(200);
    expect(r.json.email).toEqual({ sent: true, via: 'skjold-post' });
    expect(r.json.share).toMatchObject({ kind: 'link', has_password: true });
    const k = kall.at(-1)!;
    expect(k.url).toBe('https://hjem.eksempel.no/api/cloud/epost/del');
    expect(k.auth).toBe(`Basic ${Buffer.from('srv_abc:sks_hemmelig').toString('base64')}`);
    expect(k.body).toMatchObject({ til: 'gjest@eksempel.no', fra_navn: 'Kari Nordmann', tittel: 'Ferie', lenke: r.json.url, melding: 'Her er planene', har_passord: true });
    expect(JSON.stringify(k.body)).not.toContain('åpne');   // passordet sendes aldri
    // to mottakere får hver sin lenke
    const r2 = await t.api('POST', '/api/shares/email', { path: '/Ferie', email: 'annen@eksempel.no' });
    expect(r2.json.share.token).not.toBe(r.json.share.token);
  });

  it('en bruker på serveren får vanlig deling og lenke til «Delt med meg»', async () => {
    const r = await t.api('POST', '/api/shares/email', { path: '/Ferie/plan.txt', email: 'ola@eksempel.no', role: 'editor' });
    expect(r.json.share).toMatchObject({ kind: 'user', role: 'editor', user: { username: 'ola' } });
    expect(kall.at(-1)!.body).toMatchObject({ til: 'ola@eksempel.no', tittel: 'plan.txt', lenke: 'https://drive.eksempel.no/delt-med-meg' });
  });

  it('svar fra Skjold Cloud når e-posten ikke går, og ugyldig input', async () => {
    svar = () => Response.json({ sendt: false, grunn: 'avmeldt' });
    expect((await t.api('POST', '/api/shares/email', { path: '/Ferie', email: 'nei@eksempel.no' })).json.email).toEqual({ sent: false, reason: 'avmeldt' });
    svar = () => Response.json({ error: 'slow_down' }, { status: 429 });
    expect((await t.api('POST', '/api/shares/email', { path: '/Ferie', email: 'nei@eksempel.no' })).json.email).toEqual({ sent: false, reason: 'rate_limited' });
    svar = () => { throw new Error('nede'); };
    expect((await t.api('POST', '/api/shares/email', { path: '/Ferie', email: 'nei@eksempel.no' })).json.email).toEqual({ sent: false, reason: 'unreachable' });
    expect((await t.api('POST', '/api/shares/email', { path: '/Ferie', email: 'ikke-en-adresse' })).status).toBe(400);
    expect((await t.api('POST', '/api/shares/email', { path: '/', email: 'a@eksempel.no' })).status).toBe(400);
    expect((await t.api('POST', '/api/shares/email', { path: '/Ferie', email: 'kari@eksempel.no' })).status).toBe(400);
    expect((await t.api('POST', '/api/shares/email', { path: '/Ferie', email: 'a@eksempel.no' }, '')).status).toBe(401);
  });
});
