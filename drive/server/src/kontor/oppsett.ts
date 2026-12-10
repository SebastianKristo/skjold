import type { Ctx } from '../context.js';
import { HttpError } from '../http.js';
import { internDriveAdresse, standardAvhengigheter } from './intern.js';

/**
 * Hvor Skjold Kontor (redigeringsmotoren) er, og hvordan den når Drive.
 *
 * Rekkefølge: miljøvariablene (KONTOR_URL …) vinner, så innstillingen i Drive (Administrasjon → Skjold Kontor),
 * så Skjold Cloud (Skjold-adressen til Skjold Kontor på samme konto, når Drive er koblet), så standardadressen.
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
  /** Lag miniatyrer (første side) av dokumenter med motoren (convert-to). KONTOR_MINIATYRER=false slår det av. */
  miniatyrer: boolean;
}

const trim = (s?: string) => (s?.trim() ? s.trim().replace(/\/+$/, '') : undefined);

export function kontorFraMiljø(env: NodeJS.ProcessEnv): KontorMiljø {
  return {
    url: trim(env.KONTOR_URL),
    internUrl: trim(env.KONTOR_INTERN_URL),
    wopiUrl: trim(env.KONTOR_WOPI_URL),
    nøkkelMinutter: Math.min(24 * 60, Math.max(5, Number(env.KONTOR_NOKKEL_MINUTTER ?? 240) || 240)),
    miniatyrer: !/^(0|false|nei|av)$/i.test(env.KONTOR_MINIATYRER ?? ''),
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
  /** Det Drive fant selv (ikke satt for hånd): den interne adressen og WOPI-adressen. */
  auto?: { intern: string | null; wopi: string | null };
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

/**
 * Skjold Cloud: Skjold Kontor på samme konto (GET /api/cloud/servers/<id>/naboer?kind=skjold-kontor), hvis Drive er
 * koblet. Kontor kobler seg selv til med SKJOLD_CLOUD_KEY (kontor/sky.sh) og melder fra om Skjold-adressen (remote) og
 * de interne adressene (local, f.eks. http://skjold-kontor:9980). Hurtigbuffer i 10 minutter.
 */
interface SkyKontor {
  url: string | null;
  lokale: string[];
}
// Hurtigbufferne hører til hver Drive-server (ctx), så flere i samme prosess (testene) ikke blandes.
interface Buffere {
  sky?: { at: number; svar: SkyKontor };
  auto?: { at: number; nøkkel: string; intern: string | null; wopi: string | null };
}
const buffere = new WeakMap<Ctx, Buffere>();
const buf = (ctx: Ctx) => {
  let b = buffere.get(ctx);
  if (!b) buffere.set(ctx, (b = {}));
  return b;
};
export function tømSkyBuffer(ctx: Ctx) {
  buffere.delete(ctx);
}

const koblet = (ctx: Ctx) => {
  const s = ctx.db.getSetting<{ url: string; server_id: string; server_secret: string }>('cloud');
  return s?.server_id && s.server_secret ? s : null;
};

async function fraSkjoldCloud(ctx: Ctx): Promise<SkyKontor> {
  const sb = buf(ctx).sky;
  if (sb && Date.now() - sb.at < 10 * 60_000) return sb.svar;
  const s = koblet(ctx);
  const svar: SkyKontor = { url: null, lokale: [] };
  if (s) {
    try {
      const r = await ctx.fetch(`${s.url.replace(/\/+$/, '')}/api/cloud/servers/${encodeURIComponent(s.server_id)}/naboer?kind=skjold-kontor`, {
        headers: { authorization: `Basic ${Buffer.from(`${s.server_id}:${s.server_secret}`).toString('base64')}`, accept: 'application/json' },
        signal: AbortSignal.timeout(5_000),
      });
      if (r.ok) {
        const j = (await r.json()) as { servers?: { kind?: string; urls?: { remote?: string; local?: string[] } }[] } | null;
        const k = (j?.servers ?? []).filter((x) => x.kind === 'skjold-kontor');
        const a = k.find((x) => /^https:\/\//.test(x.urls?.remote ?? ''));
        svar.url = a?.urls?.remote ? sjekkAdresse(a.urls.remote, 'Adressen fra Skjold Cloud') : null;
        svar.lokale = [...new Set(k.flatMap((x) => x.urls?.local ?? []).filter((u) => /^http:\/\/[^/\s]+$/.test(String(u).replace(/\/+$/, ''))).map((u) => String(u).replace(/\/+$/, '')))];
      }
    } catch {
      /* Skjold Cloud svarer ikke: standarden gjelder */
    }
  }
  buf(ctx).sky = { at: Date.now(), svar };
  return svar;
}

/** Standardnavnet til Kontor på Docker-nettet «skjold» (Unraid-malen og Compose). */
export const KONTOR_INTERN_STANDARD = 'http://skjold-kontor:9980';

/** Svarer motoren på /hosting/discovery på denne adressen? */
async function svarer(ctx: Ctx, base: string): Promise<boolean> {
  try {
    const r = await ctx.fetch(`${base}/hosting/discovery`, { signal: AbortSignal.timeout(3_000) });
    return r.ok && /wopi-discovery/.test(await r.text());
  } catch {
    return false;
  }
}

/**
 * Det Drive finner selv når ingen intern adresse eller WOPI-adresse er satt: den interne adressen er den første av
 * http://skjold-kontor:9980 og Kontor sine interne adresser i Skjold Cloud som svarer. Svarer en av dem, når Kontor og
 * Drive hverandre uten å gå ut på nettet, og motoren henter filene på Drive sin interne adresse (se intern.ts).
 * Hurtigbuffer i 5 minutter (1 minutt når ingenting svarte).
 */
async function finnIntern(ctx: Ctx, url: string, lokale: string[]): Promise<{ intern: string | null; wopi: string | null }> {
  const nøkkel = `${url} ${lokale.join(' ')}`;
  const b = buf(ctx).auto;
  if (b && b.nøkkel === nøkkel && Date.now() - b.at < (b.intern ? 5 : 1) * 60_000) return b;
  let intern: string | null = null;
  for (const k of [KONTOR_INTERN_STANDARD, ...lokale]) {
    if (k === url) continue;
    if (await svarer(ctx, k)) {
      intern = k;
      break;
    }
  }
  const wopi = intern ? await internDriveAdresse(ctx.config.port, intern, standardAvhengigheter, Boolean(koblet(ctx))) : null;
  buf(ctx).auto = { at: Date.now(), nøkkel, intern, wopi };
  return { intern, wopi };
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
  const s = ctx.db.getSetting<KontorInnstilling>(INNSTILLING);
  let url: string;
  let kilde: KontorOppsett['kilde'];
  let lokale: string[] = [];
  if (m?.url) [url, kilde] = [m.url, 'miljø'];
  else if (s?.url) [url, kilde] = [s.url, 'innstilling'];
  else {
    const sky = await fraSkjoldCloud(ctx);
    lokale = sky.lokale;
    const std = standardKontorAdresse(driveAdresse(ctx));
    if (sky.url) [url, kilde] = [sky.url, 'skjold-cloud'];
    else if (std) [url, kilde] = [std, 'standard'];
    else return null;
  }
  // Satt for hånd (miljø eller innstilling) vinner. Ellers finner Drive dem selv.
  const settIntern = s?.intern_url ?? m?.internUrl ?? null;
  const settWopi = m?.wopiUrl ?? s?.wopi_url ?? null;
  const auto = settIntern && settWopi ? null : await finnIntern(ctx, url, lokale);
  const internUrl = settIntern ?? auto?.intern ?? url;
  let wopiUrl = settWopi;
  if (!wopiUrl && settIntern) wopiUrl = await internDriveAdresse(ctx.config.port, settIntern, standardAvhengigheter, Boolean(koblet(ctx)));
  if (!wopiUrl) wopiUrl = auto?.wopi ?? null;
  return {
    url,
    internUrl,
    wopiUrl,
    kilde,
    auto: { intern: !settIntern && auto?.intern ? auto.intern : null, wopi: !settWopi && wopiUrl ? wopiUrl : null },
  };
}
