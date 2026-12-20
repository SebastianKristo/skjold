import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * «Godkjenn innlogging» fra appen (protokollen er lik i Drive og Bilder; se drive/docs/KONTRAKT.md, «Godkjenn innlogging»).
 *
 * Ved «Logg inn med Skjold» ber serveren om scopet `skjold.godkjenn` og får et refresh_token fra Skjold Cloud.
 * Det lagres kryptert (AES-256-GCM) per økt her, aldri i klartekst og aldri i loggen. Appene spør serveren
 * (`/api/me/godkjenn`), og serveren spør Skjold Cloud (`/oauth/app/*`) med et kort access_token.
 *
 * Tokenet hører til økten det ble laget i: en økt med passord (eller fra før scopet fantes) får
 * `trengerNyInnlogging`, og utlogging trekker tokenet tilbake hos Skjold Cloud.
 */
export const GODKJENN_SCOPE = 'skjold.godkjenn';

export interface SkjoldTokens {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
}

/** Kryptert lagring per appøkt i Musikk. */
export interface GodkjennLager {
  hent(okt: string): Promise<string | undefined>;
  lagre(okt: string, kryptert: string): Promise<void>;
  slett(okt: string): Promise<void>;
}

export interface GodkjennOppsett {
  fetch: typeof fetch;
  secret: string;
  lager: GodkjennLager;
  /** OIDC-klienten (utsteder, klient-ID og hemmelighet), eller null når «Logg inn med Skjold» ikke er satt opp. */
  klient: () => Promise<{ issuer: string; clientId: string; clientSecret?: string } | null>;
  /** Discovery for utstederen (token_endpoint og helst revocation_endpoint). */
  discover: (issuer: string) => Promise<{ token_endpoint: string; revocation_endpoint?: string }>;
  warn?: (m: string) => void;
}

export interface Ventende {
  rid: string;
  navn: string;
  sted: string;
  t: number;
  valg: number[];
  trykk?: boolean;
}

/** Svaret til appene. `trengerNyInnlogging`: denne økten kan ikke godkjenne (logg inn med Skjold på nytt). */
export type GodkjennSvar =
  | { ventende: Ventende[]; trengerNyInnlogging?: false }
  | { ventende: []; trengerNyInnlogging: true; tilgjengelig: boolean };

export class GodkjennFeil extends Error {
  constructor(readonly status: number, message: string, readonly trengerNyInnlogging = false) {
    super(message);
  }
}

/** Ingen gyldig innlogging hos Skjold Cloud for denne økten. */
const TRENGER = 'Logg inn med Skjold på nytt for å godkjenne fra denne enheten.';

export class SkjoldGodkjenn {
  private readonly key: Buffer;
  private readonly at = new Map<string, { token: string; exp: number }>();
  private readonly laas = new Map<string, Promise<string | null>>();
  private readonly cache = new Map<string, { t: number; data: GodkjennSvar }>();

  constructor(private readonly o: GodkjennOppsett) {
    this.key = createHash('sha256').update(`skjold-godkjenn|${o.secret}`).digest();
  }

  // ---------- kryptering av refresh_token ----------
  krypter(rt: string): string {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.key, iv);
    const data = Buffer.concat([c.update(rt, 'utf8'), c.final()]);
    return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
  }

  dekrypter(s: string): string | null {
    const [v, iv, tag, data] = s.split('.');
    if (v !== 'v1' || !iv || !tag || !data) return null;
    try {
      const d = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64url'));
      d.setAuthTag(Buffer.from(tag, 'base64url'));
      return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
    } catch {
      return null;
    }
  }

  /** Etter «Logg inn med Skjold»: husk tokenet for økten (bare når scopet ble gitt). */
  async husk(okt: string, tokens: SkjoldTokens | undefined): Promise<void> {
    if (!tokens?.refresh_token || !String(tokens.scope ?? '').split(' ').includes(GODKJENN_SCOPE)) return;
    await this.o.lager.lagre(okt, this.krypter(tokens.refresh_token));
    if (tokens.access_token) this.at.set(okt, { token: tokens.access_token, exp: Date.now() + (tokens.expires_in ?? 300) * 1000 });
  }

  /** Utlogging: trekk tokenet tilbake hos Skjold Cloud (best mulig) og glem det. */
  async glem(okt: string): Promise<void> {
    const enc = await this.o.lager.hent(okt).catch(() => undefined);
    this.at.delete(okt);
    this.cache.delete(okt);
    await this.o.lager.slett(okt).catch(() => undefined);
    const rt = enc ? this.dekrypter(enc) : null;
    if (!rt) return;
    try {
      const k = await this.o.klient();
      if (!k) return;
      const d = await this.o.discover(k.issuer);
      const url = d.revocation_endpoint ?? `${k.issuer}/oauth/revoke`;
      await this.o.fetch(url, { method: 'POST', redirect: 'error', headers: this.klientHeaders(k), body: new URLSearchParams({ token: rt, token_type_hint: 'refresh_token' }), signal: AbortSignal.timeout(5_000) });
    } catch {
      /* Skjold Cloud svarer ikke: tokenet går ut av seg selv */
    }
  }

  private klientHeaders(k: { clientId: string; clientSecret?: string }): Record<string, string> {
    const h: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' };
    if (k.clientSecret) h.authorization = `Basic ${Buffer.from(`${encodeURIComponent(k.clientId)}:${encodeURIComponent(k.clientSecret)}`).toString('base64')}`;
    return h;
  }

  /** Et gyldig access_token for økten, eller null (ingen innlogging som kan godkjenne). Én fornyelse om gangen per økt. */
  private async accessToken(okt: string, tving = false): Promise<string | null> {
    const hit = this.at.get(okt);
    if (!tving && hit && hit.exp - 30_000 > Date.now()) return hit.token;
    const pågår = this.laas.get(okt);
    if (pågår) return pågår;
    const p = this.forny(okt).finally(() => this.laas.delete(okt));
    this.laas.set(okt, p);
    return p;
  }

  private async forny(okt: string): Promise<string | null> {
    const enc = await this.o.lager.hent(okt);
    const rt = enc ? this.dekrypter(enc) : null;
    if (!rt) return null;
    const k = await this.o.klient();
    if (!k) return null;
    const d = await this.o.discover(k.issuer);
    const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: rt, client_id: k.clientId });
    let r: Response;
    try {
      r = await this.o.fetch(d.token_endpoint, { method: 'POST', redirect: 'error', headers: this.klientHeaders(k), body, signal: AbortSignal.timeout(10_000) });
    } catch {
      throw new GodkjennFeil(502, 'Skjold Cloud svarer ikke. Prøv igjen om litt.');
    }
    const t = (await r.json().catch(() => ({}))) as SkjoldTokens & { error?: string };
    if (r.status === 400 || r.status === 401) {
      // ugyldig, utløpt eller trukket tilbake (f.eks. «Fjern tilgang» i Tilkoblede apper)
      this.o.warn?.(`Skjold Cloud godtok ikke innloggingen for godkjenning (${t.error ?? r.status})`);
      await this.o.lager.slett(okt);
      this.at.delete(okt);
      return null;
    }
    if (!r.ok || !t.access_token) throw new GodkjennFeil(502, `Skjold Cloud svarte ${r.status}`);
    if (t.refresh_token) await this.o.lager.lagre(okt, this.krypter(t.refresh_token));
    this.at.set(okt, { token: t.access_token, exp: Date.now() + (t.expires_in ?? 300) * 1000 });
    return t.access_token;
  }

  /** Kall /oauth/app/* hos utstederen med økten sitt access_token. Prøver én fornyelse ved 401. */
  private async kall(okt: string, metode: 'GET' | 'POST', sti: string, kropp?: unknown): Promise<any> {
    const k = await this.o.klient();
    if (!k) throw new GodkjennFeil(409, 'Logg inn med Skjold er ikke satt opp på denne serveren.', true);
    for (let forsok = 0; forsok < 2; forsok++) {
      const at = await this.accessToken(okt, forsok > 0);
      if (!at) throw new GodkjennFeil(409, TRENGER, true);
      let r: Response;
      try {
        r = await this.o.fetch(`${k.issuer}${sti}`, {
          method: metode, redirect: 'error',
          headers: { authorization: `Bearer ${at}`, accept: 'application/json', ...(kropp !== undefined ? { 'content-type': 'application/json' } : {}) },
          body: kropp !== undefined ? JSON.stringify(kropp) : undefined,
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        throw new GodkjennFeil(502, 'Skjold Cloud svarer ikke. Prøv igjen om litt.');
      }
      const j = (await r.json().catch(() => ({}))) as Record<string, any>;
      if (r.status === 401) {
        this.at.delete(okt);
        continue;
      }
      if (r.status === 403) throw new GodkjennFeil(409, TRENGER, true);
      if (!r.ok) throw new GodkjennFeil(r.status === 429 ? 429 : r.status >= 500 ? 502 : r.status, String(j.error_description ?? j.error ?? `Skjold Cloud svarte ${r.status}`));
      return j;
    }
    // to ganger 401: innloggingen er trukket tilbake
    await this.o.lager.slett(okt);
    throw new GodkjennFeil(409, TRENGER, true);
  }

  async skyQr(okt: string, qr: { id: string; handling: string; kode?: string }) {
    const { id, handling, kode } = qr;
    return this.kall(okt, 'POST', '/oauth/app/qr', { id, handling, kode });
  }

  async registrerPush(okt: string, push: { type: string; token: string }) {
    const svar = await this.kall(okt, 'POST', '/oauth/app/musikk-push', { type: push.type, token: push.token });
    return { aktiv: svar.aktiv === true };
  }

  /** Ventende innlogginger for økten. Svaret huskes i 3 sekunder (flere klienter på samme økt spør ofte). */
  async ventende(okt: string, oppdater = false): Promise<GodkjennSvar> {
    const hit = this.cache.get(okt);
    if (!oppdater && hit && Date.now() - hit.t < 3_000) return hit.data;
    let data: GodkjennSvar;
    try {
      const j = await this.kall(okt, 'GET', '/oauth/app/godkjenn');
      data = { ventende: Array.isArray(j.ventende) ? (j.ventende as Ventende[]) : [] };
    } catch (e) {
      if (!(e instanceof GodkjennFeil) || !e.trengerNyInnlogging) throw e;
      data = { ventende: [], trengerNyInnlogging: true, tilgjengelig: Boolean(await this.o.klient().catch(() => null)) };
    }
    this.cache.set(okt, { t: Date.now(), data });
    if (this.cache.size > 1000) for (const [k, v] of this.cache) if (Date.now() - v.t > 3_000) this.cache.delete(k);
    return data;
  }

  /** Svar på «Er det deg?»: tallet som vises på den andre enheten, eller «avvis». */
  async svar(okt: string, rid: string, svar: number | 'avvis' | 'ja', husk = false): Promise<{ status: 'godkjent' | 'avvist' }> {
    if (!/^[a-z0-9]{6,40}$/.test(rid)) throw new GodkjennFeil(400, 'Ugyldig forespørsel');
    if (svar !== 'avvis' && svar !== 'ja' && !Number.isInteger(svar)) throw new GodkjennFeil(400, 'Svaret må være et tall eller «avvis»');
    this.cache.delete(okt);
    return this.kall(okt, 'POST', `/oauth/app/godkjenn/${rid}`, { svar, husk });
  }
}
