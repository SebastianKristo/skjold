import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isoCBOR } from '@simplewebauthn/server/helpers';
import { enhetNavn, maskIp } from '../src/auth.js';
import { addUser, makeApp, setupAdmin, type TestApp } from './helpers.js';

const VERT = 'drive.eksempel.no';
const ORIGIN = `https://${VERT}`;
/** Som en nettleser bak en proxy med https. */
const nett = (ekstra: Record<string, string> = {}) => ({ host: VERT, 'x-forwarded-proto': 'https', ...ekstra });
const b64 = (b: Buffer | Uint8Array) => Buffer.from(b).toString('base64url');
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest();

/** En programvare-autentikator: én ES256-nøkkel (P-256), discoverable, med teller. */
class Autentikator {
  readonly credId = randomBytes(16);
  private key: { privateKey: KeyObject; publicKey: KeyObject } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  counter = 0;
  userHandle = '';
  constructor(private rpId = VERT) {}

  private cose() {
    const jwk = this.key.publicKey.export({ format: 'jwk' });
    return isoCBOR.encode(new Map<number, number | Uint8Array>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x!, 'base64url')], [-3, Buffer.from(jwk.y!, 'base64url')]]));
  }

  private authData(flags: number, medNøkkel: boolean) {
    const teller = Buffer.alloc(4);
    teller.writeUInt32BE(this.counter);
    const deler = [sha(this.rpId), Buffer.from([flags]), teller];
    if (medNøkkel) {
      const len = Buffer.alloc(2);
      len.writeUInt16BE(this.credId.length);
      deler.push(Buffer.alloc(16), len, this.credId, Buffer.from(this.cose()));
    }
    return Buffer.concat(deler);
  }

  lag(options: any, origin = ORIGIN) {
    this.userHandle = options.user.id;
    const clientData = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: options.challenge, origin, crossOrigin: false }));
    // UP | UV | AT
    const att = isoCBOR.encode(new Map<string, unknown>([['fmt', 'none'], ['attStmt', new Map()], ['authData', this.authData(0x45, true)]]) as any);
    return {
      id: b64(this.credId), rawId: b64(this.credId), type: 'public-key', clientExtensionResults: {},
      response: { clientDataJSON: b64(clientData), attestationObject: b64(att), transports: ['internal'] },
    };
  }

  hent(options: any, origin = ORIGIN, øk = true) {
    if (øk) this.counter++;
    const clientData = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: options.challenge, origin, crossOrigin: false }));
    const ad = this.authData(0x05, false);
    const sig = sign('sha256', Buffer.concat([ad, sha(clientData)]), this.key.privateKey);
    return {
      id: b64(this.credId), rawId: b64(this.credId), type: 'public-key', clientExtensionResults: {},
      response: { clientDataJSON: b64(clientData), authenticatorData: b64(ad), signature: b64(sig), userHandle: this.userHandle },
    };
  }
}

const cookieFra = (h: unknown, navn: string) => {
  const liste = Array.isArray(h) ? h : [String(h ?? '')];
  const c = liste.find((x) => String(x).startsWith(`${navn}=`));
  return c ? String(c).split(';')[0] : '';
};

describe('påloggede enheter (økter)', () => {
  let t: TestApp;
  let ola: string;
  beforeAll(async () => {
    t = await makeApp();
    await setupAdmin(t);
    ola = (await addUser(t, 'ola')).token;
  });
  afterAll(async () => t.stop());

  const loggInn = async (ua: string, ip = '10.0.0.7') => {
    const r = await t.app.f.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'kari', password: 'hemmelig-passord' }, headers: { 'user-agent': ua }, remoteAddress: ip });
    return r.json().token as string;
  };

  it('lister øktene med enhet, maskert IP, metode og «Denne enheten»', async () => {
    const iphone = await loggInn('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1', '192.168.1.44');
    const svar = await t.app.f.inject({ method: 'GET', url: '/api/me/sessions', headers: { authorization: `Bearer ${iphone}` }, remoteAddress: '192.168.1.44' });
    const r = { status: svar.statusCode, json: svar.json(), body: svar.body };
    expect(r.status).toBe(200);
    const denne = r.json.sessions.find((s: any) => s.current);
    expect(denne).toMatchObject({ device: 'Safari på iPhone', ip: '192.168.1.x', method: 'passord' });
    expect(denne.id).toMatch(/^[0-9a-f]{16}$/);
    expect(r.json.sessions.find((s: any) => s.device_name === 'oppsett')).toMatchObject({ method: 'oppsett', current: false });
    expect(r.json.sessions.filter((s: any) => s.current)).toHaveLength(1);
    // Tokenet og hashen av det vises aldri.
    expect(r.body).not.toContain(iphone);
    expect(r.body).not.toContain(createHash('sha256').update(iphone).digest('hex'));
    // Ola ser bare sine egne.
    const o = await t.api('GET', '/api/me/sessions', undefined, ola);
    expect(o.json.sessions).toHaveLength(1);
    expect(o.json.sessions[0].current).toBe(true);
  });

  it('logg ut én økt, og logg ut alle andre', async () => {
    const mac = await loggInn('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15');
    const pc = await loggInn('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36');
    const list = (await t.api('GET', '/api/me/sessions', undefined, mac)).json.sessions;
    const pcØkt = list.find((s: any) => s.device === 'Chrome på Windows');
    expect(pcØkt).toBeTruthy();
    expect((await t.api('DELETE', `/api/me/sessions/${pcØkt.id}`, undefined, mac)).json).toEqual({ ok: true, current: false });
    expect((await t.api('GET', '/api/me', undefined, pc)).status).toBe(401);
    expect((await t.api('GET', '/api/me', undefined, mac)).status).toBe(200);
    // Alle andre: bare denne står igjen.
    const r = await t.api('POST', '/api/me/sessions/logout-others', undefined, mac);
    expect(r.json.removed).toBeGreaterThan(0);
    expect((await t.api('GET', '/api/me', undefined, t.token)).status).toBe(401);
    const igjen = (await t.api('GET', '/api/me/sessions', undefined, mac)).json.sessions;
    expect(igjen).toHaveLength(1);
    expect(igjen[0].current).toBe(true);
    // Ola er ikke rørt.
    expect((await t.api('GET', '/api/me', undefined, ola)).status).toBe(200);
    t.token = mac;
    // Logg ut denne økten fra listen: cookien tømmes.
    const tmp = await loggInn('curl/8.0');
    const id = (await t.api('GET', '/api/me/sessions', undefined, tmp)).json.sessions.find((s: any) => s.current).id;
    const d = await t.api('DELETE', `/api/me/sessions/${id}`, undefined, tmp);
    expect(d.json.current).toBe(true);
    expect(String(d.headers['set-cookie'])).toContain('Max-Age=0');
  });

  it('kan ikke logge ut andres økter', async () => {
    const olaØkt = (await t.api('GET', '/api/me/sessions', undefined, ola)).json.sessions[0];
    expect((await t.api('DELETE', `/api/me/sessions/${olaØkt.id}`)).status).toBe(404);
    expect((await t.api('GET', '/api/me', undefined, ola)).status).toBe(200);
    // Uten innlogging: 401.
    expect((await t.api('GET', '/api/me/sessions', undefined, '')).status).toBe(401);
    expect((await t.api('POST', '/api/me/sessions/logout-others', undefined, '')).status).toBe(401);
  });

  it('logg ut alle andre stopper Kontor-nøkler bundet til de andre øktene', async () => {
    const annen = await loggInn('Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0');
    const me = (await t.api('GET', '/api/me', undefined, annen)).json;
    const pub = (await t.api('GET', '/api/me/sessions', undefined, annen)).json.sessions.find((s: any) => s.current).id;
    const { Nøkler } = await import('../src/kontor/nokkel.js');
    const { sjekkTilgang } = await import('../src/kontor/tilgang.js');
    const { store } = t.app.ctx;
    const fil = await t.put(`/api/files/upload?path=${encodeURIComponent('/notat.docx')}`, 'x', {}, annen);
    expect(fil.status).toBeLessThan(300);
    const id = fil.json.id ?? fil.json.file?.id;
    const n = new Nøkler(t.app.ctx.secret).lag({ f: id, u: me.id, s: null, w: 1, o: ORIGIN, k: pub }, 60_000).data;
    expect(sjekkTilgang(store, n, id).modus).toBe('rediger');
    await t.api('POST', '/api/me/sessions/logout-others');
    expect(() => sjekkTilgang(store, n, id)).toThrow(/logget ut/);
  });

  it('leser enhet og maskerer IP', () => {
    expect(enhetNavn('SkjoldDrive-desktop/0.3.0 (macos)', 'kari-mac')).toBe('Skjold Drive for Mac');
    expect(enhetNavn('Microsoft-WebDAV-MiniRedir/10.0.19045')).toBe('WebDAV');
    expect(enhetNavn('Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36')).toBe('Chrome på Android');
    expect(maskIp('::ffff:192.168.1.20')).toBe('192.168.1.x');
    expect(maskIp('2001:db8:1:2::5')).toBe('2001:db8:1::x');
    expect(maskIp(undefined)).toBeNull();
  });
});

describe('egne passkeyer for Drive', () => {
  let t: TestApp;
  const nøkkel = new Autentikator();
  beforeAll(async () => {
    t = await makeApp();
    await setupAdmin(t);
  });
  afterAll(async () => t.stop());

  const registrer = async (a: Autentikator, origin = ORIGIN, navn?: string) => {
    const o = await t.api('POST', '/api/me/passkeys/register/options', {}, undefined, nett());
    expect(o.status).toBe(200);
    expect(o.json.rp.id).toBe(VERT);
    expect(o.json.authenticatorSelection.residentKey).toBe('required');
    return t.api('POST', '/api/me/passkeys/register/verify', { response: a.lag(o.json, origin), name: navn }, undefined, nett());
  };

  const loggInn = async (a: Autentikator, opts: { origin?: string; cookie?: string | null; øk?: boolean } = {}) => {
    const o = await t.api('POST', '/api/auth/passkey/options', {}, '', nett());
    expect(o.status).toBe(200);
    expect(o.json.options.rpId).toBe(VERT);
    expect(o.json.options.allowCredentials ?? []).toHaveLength(0);
    const cookie = opts.cookie === null ? '' : opts.cookie ?? cookieFra(o.headers['set-cookie'], 'skjold_drive_pk');
    return t.api('POST', '/api/auth/passkey/verify', { challengeId: o.json.challengeId, response: a.hent(o.json.options, opts.origin, opts.øk ?? true) }, '', nett(cookie ? { cookie } : {}));
  };

  it('registrerer en passkey og logger inn uten brukernavn', async () => {
    const r = await registrer(nøkkel, ORIGIN, 'Mac på kontoret');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ id: b64(nøkkel.credId), name: 'Mac på kontoret', last_used_at: null });
    const l = await loggInn(nøkkel);
    expect(l.status).toBe(200);
    expect(l.json.user.username).toBe('kari');
    expect(cookieFra(l.headers['set-cookie'], 'skjold_drive')).toMatch(/^skjold_drive=.+/);
    const økter = (await t.api('GET', '/api/me/sessions', undefined, l.json.token)).json.sessions;
    expect(økter.find((s: any) => s.current).method).toBe('passkey');
    const liste = (await t.api('GET', '/api/me/passkeys')).json;
    expect(liste.can_register).toBe(true);
    expect(liste.passkeys[0].last_used_at).toBeGreaterThan(0);
    expect((await t.api('GET', '/api/system/info', undefined, '')).json.passkey).toBe(true);
  });

  it('avviser feil origin ved registrering og innlogging', async () => {
    const ny = new Autentikator();
    const r = await registrer(ny, 'https://drive.svindel.no');
    expect(r.status).toBe(400);
    expect((await t.api('GET', '/api/me/passkeys')).json.passkeys).toHaveLength(1);
    const l = await loggInn(nøkkel, { origin: 'https://drive.svindel.no' });
    expect(l.status).toBe(401);
    // Feil rpId (nøkkel laget for en annen vert) avvises også.
    const fremmed = new Autentikator('svindel.no');
    fremmed.userHandle = nøkkel.userHandle;
    expect((await registrer(fremmed)).status).toBe(400);
  });

  it('utfordringen er engangs og bundet til nettleseren', async () => {
    const o = await t.api('POST', '/api/auth/passkey/options', {}, '', nett());
    const cookie = cookieFra(o.headers['set-cookie'], 'skjold_drive_pk');
    const svar = nøkkel.hent(o.json.options);
    // Uten cookien: avvist (og utfordringen er brukt opp).
    expect((await t.api('POST', '/api/auth/passkey/verify', { challengeId: o.json.challengeId, response: svar }, '', nett())).status).toBe(400);
    expect((await t.api('POST', '/api/auth/passkey/verify', { challengeId: o.json.challengeId, response: svar }, '', nett({ cookie }))).status).toBe(400);
    // Riktig, med cookien.
    expect((await loggInn(nøkkel)).status).toBe(200);
  });

  it('telleren kan ikke gå bakover', async () => {
    nøkkel.counter -= 1;
    const l = await loggInn(nøkkel, { øk: false });
    expect(l.status).toBe(401);
    nøkkel.counter += 5;
    expect((await loggInn(nøkkel)).status).toBe(200);
  });

  it('gi nytt navn, ikke andres, og slett', async () => {
    const id = b64(nøkkel.credId);
    expect((await t.api('PATCH', `/api/me/passkeys/${id}`, { name: 'iPhone' })).json.name).toBe('iPhone');
    const ola = (await addUser(t, 'ola')).token;
    expect((await t.api('DELETE', `/api/me/passkeys/${id}`, undefined, ola)).status).toBe(404);
    expect((await t.api('PATCH', `/api/me/passkeys/${id}`, { name: 'x' }, ola)).status).toBe(404);
    expect((await t.api('DELETE', `/api/me/passkeys/${id}`)).status).toBe(200);
    expect((await t.api('GET', '/api/me/passkeys')).json.passkeys).toHaveLength(0);
    expect((await loggInn(nøkkel)).status).toBe(401);
  });

  it('Skjold-brukere kan ikke registrere egen passkey', async () => {
    const { token, user } = await addUser(t, 'sigrid');
    t.app.ctx.db.run('UPDATE users SET skjold_sub = ? WHERE id = ?', 'skjold-sub-1', user.id);
    expect((await t.api('GET', '/api/me/passkeys', undefined, token)).json.can_register).toBe(false);
    expect((await t.api('POST', '/api/me/passkeys/register/options', {}, token, nett())).status).toBe(403);
  });

  it('sperren slår inn etter mange feil', async () => {
    let siste = 0;
    for (let i = 0; i < 8; i++) siste = (await loggInn(nøkkel)).status;
    expect(siste).toBe(429);
  });
});
