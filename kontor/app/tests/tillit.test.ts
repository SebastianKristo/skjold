import { createHash, generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { derFra, gyldigTillit, kjennemerke, pinFraSertifikat, sammeUtsteder } from '../src/logikk/tillit';
import { RUTER, erLokal } from '../src/innlogging/plassholder';

// Sertifikatlåsing på lokal adresse (Skjold-OS/beta2/SAMARBEID.md, 25. desember): kjennemerket regnes ut fra
// utstedersertifikatet i DER-form, vises i grupper på fire, og appen låser seg til utstederen.

const sha256 = (der: Uint8Array) => createHash('sha256').update(der).digest('hex');
// En DER-struktur til testene (en offentlig nøkkel er også en SEQUENCE; utregningen er den samme som for et sertifikat).
const der = (): Uint8Array => new Uint8Array(generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey.export({ type: 'spki', format: 'der' }));
const pem = (d: Uint8Array) => new TextEncoder().encode(`-----BEGIN CERTIFICATE-----\n${Buffer.from(d).toString('base64').replace(/(.{64})/g, '$1\n')}\n-----END CERTIFICATE-----\n`);
const les = (fil: string) => readFileSync(new URL(fil, import.meta.url), 'utf8');

describe('kjennemerket', () => {
  it('regnes ut som SHA-256 over DER, likt for DER og PEM', async () => {
    const d = der();
    const pin = await pinFraSertifikat(d, sha256);
    expect(pin).toBe('sha256:' + sha256(d));
    expect(await pinFraSertifikat(pem(d), sha256)).toBe(pin);
    expect([...derFra(pem(d))]).toEqual([...d]);
  });

  it('det som ikke er et sertifikat, gir ikke noe kjennemerke', async () => {
    expect(await pinFraSertifikat(new TextEncoder().encode('<html>ikke et sertifikat</html>'.repeat(4)), sha256)).toBeNull();
    expect(await pinFraSertifikat(new Uint8Array(), sha256)).toBeNull();
  });

  it('vises som de første 20 tegnene i grupper på fire', () => {
    const pin = 'sha256:' + 'abcd1234ef567890aa11' + '0'.repeat(44);
    expect(kjennemerke(pin)).toBe('ABCD 1234 EF56 7890 AA11');
    expect(kjennemerke('')).toBe('');
    expect(kjennemerke('sha256:kort')).toBe('');
  });
});

describe('utstederen', () => {
  const a = 'sha256:' + 'a'.repeat(64);
  const b = 'sha256:' + 'b'.repeat(64);
  it('svaret fra serveren kontrolleres; null og feil form gir ingen låsing', () => {
    expect(gyldigTillit({ pin: a, short: 'AAAA AAAA', issuer: '/skjold-ca.crt' })).toEqual({ pin: a });
    expect(gyldigTillit(null)).toBeNull();
    expect(gyldigTillit(undefined)).toBeNull();
    expect(gyldigTillit({ pin: 'sha256:xyz' })).toBeNull();
    expect(gyldigTillit({ pin: a.toUpperCase() })).toBeNull();
  });
  it('lik utsteder godtas, ulik stopper, og uten lås er det ingen låsing', () => {
    expect(sammeUtsteder(a, { pin: a })).toBe('lik');
    expect(sammeUtsteder(a, { pin: b })).toBe('ulik');
    expect(sammeUtsteder(a, null)).toBe('ulik');
    expect(sammeUtsteder('', { pin: a })).toBe('ingen');
    expect(sammeUtsteder(null, null)).toBe('ingen');
  });
});

describe('låsingen gjelder bare lokale adresser', () => {
  it('privat IP og skjold.local er lokale', () => {
    for (const v of ['192.168.1.20', '192.168.1.20:8443', '10.0.0.5', '172.16.0.1', '172.31.255.254', '127.0.0.1', 'skjold.local', 'Skjold.Local:443']) expect(erLokal(v), v).toBe(true);
  });
  it('eget domene og offentlig IP låses ikke', () => {
    for (const v of ['sky.eksempel.no', 'eksempel.no:8443', 'hjem.eksempel.no', '172.32.0.1', '8.8.8.8', '192.169.1.1', 'annen.local', '999.1.1.1', '']) expect(erLokal(v), v).toBe(false);
  });
});

describe('i appen', () => {
  const LAG = les('../src/innlogging/lag.ts');
  it('rutene står i plassholderfila', () => {
    expect(RUTER.tillit).toBe('/api/trust');
    expect(RUTER.utsteder).toBe('/skjold-ca.crt');
    expect(LAG).not.toMatch(/\/api\/trust|skjold-ca\.crt/);
  });
  it('låsen ligger i sikkert lager, slettes ved utlogging og deles ikke', () => {
    expect(LAG).toContain('setSecret(UTSTEDER, p.pin ? JSON.stringify({ vert: p.domene, pin: p.pin }) : null)');
    expect(LAG.slice(LAG.indexOf('async loggUt()'))).toContain('setSecret(UTSTEDER, null)');
    expect(les('../src/innlogging/domene.ts')).not.toContain('utsteder');
  });
  it('uten kjennemerke vises ingen linje, og ulik utsteder gir bare ny godkjenning', () => {
    expect(les('../src/studio/Innlogging.tsx')).toContain('{p.kjennemerke ? (');
    const varsel = les('../src/studio/UtstederFeil.tsx');
    expect(varsel).toContain('innlogging.glemTilgang()');
    expect(varsel.replace(/(^|\s)\/\/.*$/gm, '')).not.toMatch(/likevel|loggUt/);
    // glemTilgang sender ingenting til serveren.
    const glem = LAG.slice(LAG.indexOf('async glemTilgang()'), LAG.indexOf('// ── V3 og F9'));
    expect(glem).not.toMatch(/fetch\(|api\.logout|client\./);
  });
  it('sertifikatkontrollen slås ikke av noe sted', () => {
    const kode = LAG + les('../app.config.ts') + les('../src/api.ts');
    expect(kode).not.toMatch(/rejectUnauthorized|NSAllowsArbitraryLoads|trustAll|allowInsecure|ignoreSsl/i);
  });
});
