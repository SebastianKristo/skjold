import type { Ctx } from '../context.js';
import { HttpError } from '../http.js';

/**
 * Hvor Skjold Kontor (redigeringsmotoren) er, og hvordan den når Drive.
 *
 * Rekkefølge: miljøvariablene (KONTOR_URL …) vinner, så innstillingen i Drive (Administrasjon → Skjold Kontor),
 * så Skjold Cloud (`/api/apps`, når Drive er koblet og Skjold Cloud kjenner en Kontor-tjeneste).
 */
export interface KontorMiljø {
  /** Adressen nettleserne åpner motoren på, f.eks. https://kontor.eksempel.no (KONTOR_URL). */
  url?: string;
  /** Adressen Drive henter /hosting/discovery fra, f.eks. http://skjold-kontor:9980 (KONTOR_INTERN_URL). */
  internUrl?: string;
  /** Adressen motoren når Drive på (WOPISrc), f.eks. http://skjold-drive:8484 (KONTOR_WOPI_URL). */
  wopiUrl?: string;
  /** Hvor lenge en tilgangsnøkkel varer, i minutter (KONTOR_NOKKEL_MINUTTER, standard 240). */
  nøkkelMinutter: number;
}

const trim = (s?: string) => (s?.trim() ? s.trim().replace(/\/+$/, '') : undefined);

export function kontorFraMiljø(env: NodeJS.ProcessEnv): KontorMiljø {
  return {
    url: trim(env.KONTOR_URL),
    internUrl: trim(env.KONTOR_INTERN_URL),
    wopiUrl: trim(env.KONTOR_WOPI_URL),
    nøkkelMinutter: Math.min(24 * 60, Math.max(5, Number(env.KONTOR_NOKKEL_MINUTTER ?? 240) || 240)),
  };
}

export interface KontorInnstilling {
  url: string | null;
  intern_url: string | null;
  wopi_url: string | null;
}

export interface KontorOppsett {
  url: string;
  internUrl: string;
  wopiUrl: string | null;
  kilde: 'miljø' | 'innstilling' | 'skjold-cloud' | 'standard';
}

export const INNSTILLING = 'kontor';

/** Gyldig adresse (http/https, uten sti til slutt), eller null. Kaster ved noe annet. */
export function sjekkAdresse(v: unknown, navn: string): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v !== 'string') throw new HttpError(400, `${navn} må være en adresse`);
  const s = v.trim().replace(/\/+$/, '');
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new HttpError(400, `${navn} må være en adresse som https://kontor.eksempel.no`);
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new HttpError(400, `${navn} må starte med http:// eller https://`);
  return s;
}

/** Skjold Cloud: adressen til en Kontor-tjeneste i /api/apps, hvis Drive er koblet. Hurtigbuffer i 10 minutter. */
let skyBuffer: { at: number; url: string | null } | null = null;
export function tømSkyBuffer() {
  skyBuffer = null;
}

async function fraSkjoldCloud(ctx: Ctx): Promise<string | null> {
  if (skyBuffer && Date.now() - skyBuffer.at < 10 * 60_000) return skyBuffer.url;
  const s = ctx.db.getSetting<{ url: string; server_id: string; server_secret: string }>('cloud');
  let url: string | null = null;
  if (s?.server_id && s.server_secret) {
    try {
      const r = await ctx.fetch(`${s.url.replace(/\/+$/, '')}/api/apps`, {
        headers: { authorization: `Basic ${Buffer.from(`${s.server_id}:${s.server_secret}`).toString('base64')}`, accept: 'application/json' },
        signal: AbortSignal.timeout(5_000),
      });
      if (r.ok) {
        const j = (await r.json()) as { apps?: { id?: string; kind?: string; url?: string | null }[] } | null;
        const a = j?.apps?.find((x) => ['kontor', 'skjold-kontor'].includes(String(x.id ?? x.kind ?? '')) && x.url);
        url = a?.url ? sjekkAdresse(a.url, 'Adressen fra Skjold Cloud') : null;
      }
    } catch {
      url = null;
    }
  }
  skyBuffer = { at: Date.now(), url };
  return url;
}

/**
 * Standardadressen, som for Skriv og Notat (routes/snarvei.ts): har Drive Skjold-adressen https://drive.<resten>, er
 * Kontor på https://kontor.<resten>. Bare med HTTPS.
 */
export function standardKontorAdresse(driveUrl: string | undefined | null): string | null {
  if (!driveUrl) return null;
  try {
    const u = new URL(driveUrl);
    if (u.protocol !== 'https:' || !/^drive(?=[.-])/.test(u.hostname)) return null;
    return `https://${u.hostname.replace(/^drive/, 'kontor')}`;
  } catch {
    return null;
  }
}

/** Drive sin offentlige adresse: PUBLIC_URL, ellers Skjold-adressen (som Cloud.publicUrl()). */
function driveAdresse(ctx: Ctx): string | undefined {
  if (ctx.config.publicUrl) return ctx.config.publicUrl;
  const r = ctx.db.getSetting<{ remote?: { enabled?: boolean; url?: string } }>('cloud')?.remote;
  return r?.enabled && r.url ? r.url : undefined;
}

/** Oppsettet som gjelder nå, eller null når Skjold Kontor ikke er satt opp. */
export async function kontorOppsett(ctx: Ctx): Promise<KontorOppsett | null> {
  const m = ctx.config.kontor;
  if (m?.url) return { url: m.url, internUrl: m.internUrl ?? m.url, wopiUrl: m.wopiUrl ?? null, kilde: 'miljø' };
  const s = ctx.db.getSetting<KontorInnstilling>(INNSTILLING);
  if (s?.url) return { url: s.url, internUrl: s.intern_url ?? m?.internUrl ?? s.url, wopiUrl: s.wopi_url ?? m?.wopiUrl ?? null, kilde: 'innstilling' };
  const sky = await fraSkjoldCloud(ctx);
  if (sky) return { url: sky, internUrl: m?.internUrl ?? sky, wopiUrl: m?.wopiUrl ?? null, kilde: 'skjold-cloud' };
  const std = standardKontorAdresse(driveAdresse(ctx));
  if (std) return { url: std, internUrl: m?.internUrl ?? std, wopiUrl: m?.wopiUrl ?? null, kilde: 'standard' };
  return null;
}
