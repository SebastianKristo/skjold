import { createPublicKey, verify as cryptoVerify } from 'node:crypto';

/*
 * Skjold-tjenestetoken: serverne på samme Skjold-konto snakker sammen uten nøkler.
 *
 * Skjold Cloud lager et kortlevd token (JWT, ES256, 5 min) når en server ber om det
 * (POST /api/cloud/servers/<id>/tjenestetoken). Mottakeren sjekker signaturen mot JWKS fra Skjold Cloud
 * (mellomlagret), iss, aud (egen server_id), typ, utløp og scope.
 *
 * TypeScript-utgaven av backup/skjold-tjenestetoken.js i skjold-repoet (samme regler). Protokollen står i
 * docs/tjenestetoken.md der.
 */

export const TYP = 'skjold-tjeneste';
export const AUD = 'skjold-server:';
/** Avsender som er en Skjold-enhet (S1, Node, Touch …) i et hjem på kontoen, ikke en server. */
export const ENHET = 'skjold-enhet:';
export const SCOPES = ['backup.les', 'musikk.klynge', 'drive.snarvei', 'musikk.enhet'] as const;
/** Scopes en Skjold-enhet kan ha. Et token fra en enhet med et annet scope avvises. */
export const ENHET_SCOPES: readonly string[] = ['musikk.enhet'];
const SLINGRING_S = 60;
const MAKS_LEVETID_S = 900;

type Verdi<T> = T | (() => T);
const verdi = <T>(v: Verdi<T>): T => (typeof v === 'function' ? (v as () => T)() : v);
const trim = (u: string | null | undefined) => String(u ?? '').replace(/\/+$/, '');
const b64json = (s: string) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8')) as Record<string, unknown>;

interface Jwk { kty?: string; crv?: string; x?: string; y?: string; kid?: string }
export interface TjenesteClaims {
  iss: string; aud: string; sub: string; typ: string; kind_fra?: string; kind_til?: string; konto?: string;
  scope: string; iat: number; exp: number; nbf?: number; jti?: string;
}
export type Sjekket = { ok: true; claims: TjenesteClaims; fra: string; kind: string; scope: string; enhet: boolean } | { ok: false; feil: string };

/** Bearer-tokenet fra en forespørsel, eller ''. */
export function fraHeader(headers: Record<string, string | string[] | undefined>): string {
  const h = headers.authorization;
  const m = /^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\s*$/.exec(String(Array.isArray(h) ? h[0] : h ?? ''));
  return m ? m[1]! : '';
}

export interface SjekkerOpts {
  /** Skjold Cloud, f.eks. https://hjem.skjold-lab.com. JWKS hentes fra <issuer>/.well-known/jwks.json. */
  issuer: Verdi<string | null | undefined>;
  /** Egen server_id (eller flere). Tom = ikke koblet, alt avvises. */
  serverId: Verdi<string | string[] | null | undefined>;
  /** Valgfri: kontoens sub. Er den satt, må tokenet gjelde samme konto. */
  konto?: Verdi<string | null | undefined>;
  fetch?: typeof fetch;
  cacheMs?: number;
  now?: () => number;
}

export function lagSjekker(o: SjekkerOpts) {
  const fetchFn = o.fetch ?? fetch;
  const now = o.now ?? Date.now;
  const cacheMs = o.cacheMs ?? 3600_000;
  let jwks: { at: number; iss: string; keys: Jwk[] } = { at: 0, iss: '', keys: [] };
  let henter: Promise<Jwk[]> | null = null;
  let sistHentet = 0;

  async function hentJwks(iss: string, tving: boolean): Promise<Jwk[]> {
    if (!tving && jwks.iss === iss && now() - jwks.at < cacheMs && jwks.keys.length) return jwks.keys;
    // Ukjent kid: hent på nytt, men høyst hvert 30. sekund.
    if (tving && jwks.iss === iss && now() - sistHentet < 30_000) return jwks.keys;
    henter ??= (async () => {
      sistHentet = now();
      const r = await fetchFn(`${iss}/.well-known/jwks.json`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`JWKS svarte ${r.status}`);
      const j = (await r.json()) as { keys?: Jwk[] };
      jwks = { at: now(), iss, keys: Array.isArray(j.keys) ? j.keys : [] };
      return jwks.keys;
    })().finally(() => { henter = null; });
    return henter;
  }

  async function sjekk(token: string, opts: { scope?: string | string[] } = {}): Promise<Sjekket> {
    const nei = (feil: string): Sjekket => ({ ok: false, feil });
    const iss = trim(verdi(o.issuer));
    const ids = ([] as (string | null | undefined)[]).concat(verdi(o.serverId) ?? []).filter((x): x is string => Boolean(x));
    if (!iss || !ids.length) return nei('ikke koblet til Skjold Cloud');
    const d = String(token || '').split('.');
    if (d.length !== 3) return nei('mangler token');
    let h: Record<string, unknown>, c: Record<string, unknown>;
    try { h = b64json(d[0]!); c = b64json(d[1]!); } catch { return nei('ugyldig token'); }
    if (h.alg !== 'ES256' || !h.kid) return nei('ugyldig algoritme');
    let keys: Jwk[];
    try {
      keys = await hentJwks(iss, false);
      if (!keys.some((k) => k.kid === h.kid)) keys = await hentJwks(iss, true);
    } catch (e) { return nei(`fikk ikke nøklene fra Skjold Cloud: ${(e as Error).message}`); }
    const jwk = keys.find((k) => k.kid === h.kid && k.kty === 'EC' && k.crv === 'P-256');
    if (!jwk) return nei('ukjent nøkkel');
    let ok = false;
    try {
      const pub = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: jwk.x!, y: jwk.y! }, format: 'jwk' });
      ok = cryptoVerify('sha256', Buffer.from(`${d[0]}.${d[1]}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(d[2]!, 'base64url'));
    } catch { ok = false; }
    if (!ok) return nei('feil signatur');
    const t = Math.floor(now() / 1000);
    const exp = c.exp, iat = c.iat, nbf = c.nbf, sub = c.sub;
    if (trim(String(c.iss ?? '')) !== iss) return nei('feil utsteder');
    if (c.typ !== TYP) return nei('ikke et tjenestetoken');
    if (!ids.some((id) => c.aud === AUD + id)) return nei('tokenet gjelder en annen server');
    if (typeof exp !== 'number' || exp + SLINGRING_S < t) return nei('tokenet er utløpt');
    if (typeof iat !== 'number' || iat - SLINGRING_S > t || exp - iat > MAKS_LEVETID_S) return nei('ugyldig levetid');
    if (typeof nbf === 'number' && nbf - SLINGRING_S > t) return nei('tokenet gjelder ikke ennå');
    if (typeof sub !== 'string' || !(sub.startsWith(AUD) || sub.startsWith(ENHET))) return nei('ukjent avsender');
    const enhet = sub.startsWith(ENHET);
    const k = o.konto ? verdi(o.konto) : null;
    if (k && c.konto !== k) return nei('tokenet gjelder en annen konto');
    const godta = ([] as string[]).concat(opts.scope ?? []);
    const har = String(c.scope ?? '').split(' ').filter(Boolean);
    const treff = godta.length ? har.find((s) => godta.includes(s)) : har[0];
    if (!treff) return nei(`mangler scope ${godta.join(' eller ')}`);
    // En enhet får bare enhetens egne scopes, og enhetens scopes gjelder bare enheter.
    if (enhet !== ENHET_SCOPES.includes(treff)) return nei('scopet passer ikke til avsenderen');
    return { ok: true, claims: c as unknown as TjenesteClaims, fra: sub.slice(enhet ? ENHET.length : AUD.length), kind: String(c.kind_fra ?? ''), scope: treff, enhet };
  }

  return { sjekk, tøm: () => { jwks = { at: 0, iss: '', keys: [] }; } };
}
export type Sjekker = ReturnType<typeof lagSjekker>;
