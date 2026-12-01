import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import type { Db } from './db.js';
import { sha256, type UserRow } from './auth.js';
import { HttpError, baseUrl } from './http.js';

/**
 * Egne passkeyer for Drive (WebAuthn) for lokale brukere, altså de som ikke er koblet til Skjold.
 * Skjold-brukere bruker den universelle Skjold-passkeyen via «Logg inn med Skjold».
 *
 * - Discoverable credentials (residentKey: required), så brukernavn ikke trengs.
 * - rpId er vertsnavnet til Drive (det nettleseren bruker). Origin må være den samme adressen.
 * - Utfordringene er engangs (slettes når de hentes), varer i 5 minutter og er bundet: registrering til økten
 *   (sha256 av tokenet), innlogging til en HttpOnly-cookie i nettleseren som ba om den.
 * - Telleren (signCount) lagres. Går den bakover, avvises innloggingen (klonet nøkkel).
 * Samme mønster og bibliotek som Skjold Media (media/server/src/passwordless/passkeys.ts).
 */

export const UTFORDRING_MS = 5 * 60_000;
export const PASSKEY_COOKIE = 'skjold_drive_pk';
const MAKS_PASSKEYER = 20;

export interface PasskeyRow {
  id: string;
  user_id: string;
  public_key: Uint8Array;
  counter: number;
  transports: string;
  device_type: string | null;
  backed_up: number;
  aaguid: string | null;
  rp_id: string;
  name: string;
  created_at: number;
  last_used_at: number | null;
}

interface UtfordringRow {
  id: string;
  kind: 'register' | 'login';
  user_id: string | null;
  binding: string;
  challenge: string;
  rp_id: string;
  origin: string;
  expires_at: number;
}

/** Noen kjente passkey-leverandører, til et forslag til navn. */
const AAGUID_NAVN: Record<string, string> = {
  'fbfc3007-154e-4ecc-8c0b-6e020557d7bd': 'iCloud-nøkkelring',
  'dd4ec289-e01d-41c9-bb89-70fa845d4bf2': 'iCloud-nøkkelring',
  'ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4': 'Google Passordlagring',
  '08987058-cadc-4b81-b6e1-30de50dcbe96': 'Windows Hello',
  '9ddd1817-af5a-4672-a2b9-3e3dd95000a9': 'Windows Hello',
  '6028b017-b1d4-4c02-b4b3-afcdafc96bb2': 'Windows Hello',
  'bada5566-a7aa-401f-bd96-45619a55120d': '1Password',
  'd548826e-79b4-db40-a3d8-11116f7e8349': 'Bitwarden',
  '531126d6-e717-415c-9320-3d9aa6981239': 'Dashlane',
  'adce0002-35bc-c60a-648b-0b25f1f05503': 'Chrome på Mac',
  '53414d53-554e-4700-0000-000000000000': 'Samsung Pass',
};

const json = <T>(s: string | null | undefined, fallback: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
};

export function passkeyView(r: PasskeyRow) {
  return {
    id: r.id,
    name: r.name,
    created_at: r.created_at,
    last_used_at: r.last_used_at,
    backed_up: Boolean(r.backed_up),
    provider: (r.aaguid && AAGUID_NAVN[r.aaguid]) || null,
  };
}

/** rpId og origin for forespørselen: vertsnavnet og adressen nettleseren bruker (bak en proxy fra X-Forwarded-*). */
export function relyingParty(req: FastifyRequest): { rpID: string; origin: string } {
  const origin = new URL(baseUrl(req)).origin;
  return { rpID: new URL(origin).hostname.replace(/^\[|\]$/g, ''), origin };
}

/** Origins som godtas: adressen utfordringen ble laget for. På localhost også andre porter (Vite under utvikling). */
function godkjenteOrigins(ch: UtfordringRow, clientDataJSON: string): string[] {
  const ut = [ch.origin];
  if (ch.rp_id === 'localhost') {
    try {
      const o = JSON.parse(Buffer.from(clientDataJSON, 'base64url').toString('utf8')).origin as string;
      if (/^https?:\/\/localhost(:\d+)?$/.test(o)) ut.push(o);
    } catch {
      /* ugyldig clientData: verifiseringen feiler under */
    }
  }
  return ut;
}

export class Passkeys {
  constructor(private db: Db) {}

  private lagre(kind: 'register' | 'login', userId: string | null, binding: string, challenge: string, rp: { rpID: string; origin: string }) {
    const nå = Date.now();
    this.db.run('DELETE FROM webauthn_challenges WHERE expires_at < ?', nå);
    // Bare én registrering om gangen per økt.
    if (kind === 'register') this.db.run(`DELETE FROM webauthn_challenges WHERE kind = 'register' AND binding = ?`, binding);
    if (this.db.get<{ n: number }>('SELECT count(*) AS n FROM webauthn_challenges')!.n > 5000) throw new HttpError(429, 'For mange forsøk akkurat nå. Prøv igjen om litt.');
    const id = randomUUID();
    this.db.run(
      'INSERT INTO webauthn_challenges (id, kind, user_id, binding, challenge, rp_id, origin, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id, kind, userId, binding, challenge, rp.rpID, rp.origin, nå + UTFORDRING_MS,
    );
    return id;
  }

  /** Hent og slett (engangs). Feil binding eller utløpt gir 400. */
  private ta(where: string, binding: string, ...params: string[]): UtfordringRow {
    const row = this.db.get<UtfordringRow>(`SELECT * FROM webauthn_challenges WHERE ${where}`, ...params);
    if (row) this.db.run('DELETE FROM webauthn_challenges WHERE id = ?', row.id);
    if (!row || row.expires_at < Date.now() || row.binding !== binding) throw new HttpError(400, 'Forespørselen er utløpt. Prøv igjen.');
    return row;
  }

  liste(userId: string) {
    return this.db.all<PasskeyRow>('SELECT * FROM passkeys WHERE user_id = ? ORDER BY created_at', userId).map(passkeyView);
  }

  /** Steg 1 av registreringen. `okt` er sha256 av økt-tokenet. */
  async registreringsvalg(req: FastifyRequest, u: UserRow, okt: string) {
    if (u.skjold_sub) throw new HttpError(403, 'Du er koblet til Skjold. Bruk Skjold-passkeyen med «Logg inn med Skjold».');
    const finnes = this.db.all<PasskeyRow>('SELECT * FROM passkeys WHERE user_id = ?', u.id);
    if (finnes.length >= MAKS_PASSKEYER) throw new HttpError(400, 'Du har for mange passkeyer. Slett noen først.');
    const rp = relyingParty(req);
    const options = await generateRegistrationOptions({
      rpName: 'Skjold Drive',
      rpID: rp.rpID,
      userID: new TextEncoder().encode(u.id),
      userName: u.username,
      userDisplayName: u.name || u.username,
      attestationType: 'none',
      excludeCredentials: finnes.map((p) => ({ id: p.id, transports: json<AuthenticatorTransportFuture[]>(p.transports, []) })),
      authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'preferred' },
    });
    this.lagre('register', u.id, okt, options.challenge, rp);
    return options;
  }

  /** Steg 2: sjekk svaret fra autentikatoren og lagre passkeyen. */
  async registrer(u: UserRow, okt: string, body: { response?: RegistrationResponseJSON; name?: unknown }) {
    const response = body?.response;
    if (!response?.response?.clientDataJSON || !response.response.attestationObject) throw new HttpError(400, 'Mangler svar fra passkeyen');
    if (u.skjold_sub) throw new HttpError(403, 'Du er koblet til Skjold. Bruk Skjold-passkeyen.');
    const ch = this.ta(`kind = 'register' AND binding = ? AND user_id = ?`, okt, okt, u.id);
    let v;
    try {
      v = await verifyRegistrationResponse({
        response,
        expectedChallenge: ch.challenge,
        expectedOrigin: godkjenteOrigins(ch, response.response.clientDataJSON),
        expectedRPID: ch.rp_id,
        requireUserVerification: false,
      });
    } catch (e) {
      throw new HttpError(400, `Kunne ikke registrere passkeyen: ${(e as Error).message}`);
    }
    if (!v.verified || !v.registrationInfo) throw new HttpError(400, 'Kunne ikke bekrefte passkeyen');
    const info = v.registrationInfo;
    if (this.db.get('SELECT 1 AS x FROM passkeys WHERE id = ?', info.credential.id)) throw new HttpError(409, 'Denne passkeyen er allerede registrert');
    const navn = (typeof body.name === 'string' && body.name.trim().slice(0, 60)) || AAGUID_NAVN[info.aaguid] || 'Passkey';
    this.db.run(
      `INSERT INTO passkeys (id, user_id, public_key, counter, transports, device_type, backed_up, aaguid, rp_id, name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      info.credential.id, u.id, info.credential.publicKey, info.credential.counter,
      JSON.stringify(info.credential.transports ?? response.response.transports ?? []),
      info.credentialDeviceType, info.credentialBackedUp, info.aaguid, ch.rp_id, navn, Date.now(),
    );
    return passkeyView(this.db.get<PasskeyRow>('SELECT * FROM passkeys WHERE id = ?', info.credential.id)!);
  }

  giNavn(userId: string, id: string, name: unknown) {
    if (typeof name !== 'string' || !name.trim()) throw new HttpError(400, 'Navnet mangler');
    const r = this.db.run('UPDATE passkeys SET name = ? WHERE id = ? AND user_id = ?', name.trim().slice(0, 60), id, userId);
    if (!r.changes) throw new HttpError(404, 'Passkeyen finnes ikke');
    return passkeyView(this.db.get<PasskeyRow>('SELECT * FROM passkeys WHERE id = ?', id)!);
  }

  slett(userId: string, id: string) {
    const r = this.db.run('DELETE FROM passkeys WHERE id = ? AND user_id = ?', id, userId);
    if (!r.changes) throw new HttpError(404, 'Passkeyen finnes ikke');
  }

  /**
   * Steg 1 av innloggingen. Ingen allowCredentials: nettleseren viser passkeyene den har for denne adressen
   * (discoverable). Gir utfordringen og verdien til cookien som binder den til nettleseren.
   */
  async innloggingsvalg(req: FastifyRequest) {
    const rp = relyingParty(req);
    const options = await generateAuthenticationOptions({ rpID: rp.rpID, userVerification: 'preferred' });
    const binding = randomBytes(24).toString('base64url');
    const challengeId = this.lagre('login', null, sha256(binding), options.challenge, rp);
    return { challengeId, options, binding };
  }

  /** Steg 2: sjekk signaturen. Gir brukeren (som ikke er sperret). */
  async loggInn(challengeId: unknown, binding: string | undefined, response: AuthenticationResponseJSON | undefined): Promise<UserRow> {
    if (typeof challengeId !== 'string' || !response?.id || !response.response?.clientDataJSON) throw new HttpError(400, 'Ugyldig forespørsel');
    // Utfordringen brukes opp også når cookien mangler eller er feil.
    const ch = this.ta(`id = ? AND kind = 'login'`, sha256(binding ?? randomBytes(8).toString('hex')), challengeId);
    const row = this.db.get<PasskeyRow>('SELECT * FROM passkeys WHERE id = ?', response.id);
    if (!row) throw new HttpError(401, 'Passkeyen er ikke registrert på denne serveren');
    if (response.response.userHandle) {
      const handle = Buffer.from(response.response.userHandle, 'base64url').toString('utf8');
      if (handle !== row.user_id) throw new HttpError(401, 'Passkeyen hører ikke til denne brukeren');
    }
    let v;
    try {
      v = await verifyAuthenticationResponse({
        response,
        expectedChallenge: ch.challenge,
        expectedOrigin: godkjenteOrigins(ch, response.response.clientDataJSON),
        expectedRPID: ch.rp_id,
        credential: { id: row.id, publicKey: new Uint8Array(row.public_key), counter: row.counter, transports: json(row.transports, []) },
        requireUserVerification: false,
      });
    } catch (e) {
      throw new HttpError(401, `Passkeyen ble ikke godtatt: ${(e as Error).message}`);
    }
    if (!v.verified) throw new HttpError(401, 'Passkeyen ble ikke godtatt');
    const u = this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', row.user_id);
    if (!u) throw new HttpError(401, 'Brukeren finnes ikke lenger');
    if (u.disabled) throw new HttpError(403, 'Brukeren er sperret');
    this.db.run('UPDATE passkeys SET counter = ?, last_used_at = ?, backed_up = ? WHERE id = ?',
      v.authenticationInfo.newCounter, Date.now(), v.authenticationInfo.credentialBackedUp, row.id);
    return u;
  }
}
