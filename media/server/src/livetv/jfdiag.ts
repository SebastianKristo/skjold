/**
 * Feilsøking av Jellyfin-veien for direkte-TV («Test» i Innstillinger › Server › Direkte-TV):
 *  - den siste ffmpeg-loggen Jellyfin skrev for kanalen (/System/Logs, som ffmpegFailureFor i engine/jellyfin/transcode.ts):
 *    feillinjene, årsaken og kommandoen (adressene maskert – feed-nøkkelen og signaturene vises aldri)
 *  - om Jellyfin faktisk bruker Skjold-adressen for kanalen: tuneren i Jellyfin peker til Skjolds spilleliste, og
 *    ffmpeg leser /api/livetv/feed/ch/<kanal>.m3u8 (som gir medielisten og nøkkelen via Skjold), ikke en gammel adresse
 *  - når Jellyfin sist hentet hovedlisten, medielisten og nøkkelen fra Skjold (viser om Jellyfin når Skjold i det hele tatt)
 */
import { jf } from '../engine/jellyfin/client.js';
import { parseFfmpegLog, type FfmpegFailureKind } from '../engine/jellyfin/transcode.js';
import { maskUrl } from './hls.js';
import { feedUrl, internalBase, sourceById, type ChannelRow } from './store.js';

type Dto = Record<string, any>;

// ---------------------------------------------------------------- hva Jellyfin har hentet fra Skjold

export type JellyfinHit = 'feed' | 'media' | 'key';
const hits = new Map<string, Partial<Record<JellyfinHit, number>>>();

export function noteJellyfinHit(channelId: string, what: JellyfinHit, at = Date.now()) {
  hits.set(channelId, { ...hits.get(channelId), [what]: at });
}

export function jellyfinHits(channelId: string): Record<JellyfinHit, string | null> {
  const h = hits.get(channelId) ?? {};
  const iso = (t?: number) => (t ? new Date(t).toISOString() : null);
  return { feed: iso(h.feed), media: iso(h.media), key: iso(h.key) };
}

/** Mediekildene Jellyfin brukte da kanalen sist ble spilt (navnet på ffmpeg-loggen inneholder dem). */
const plays = new Map<string, { ids: string[]; at: number }>();
export function noteJellyfinPlay(channelId: string, mediaSourceId: string) {
  const id = mediaSourceId.replace(/-/g, '').toLowerCase();
  const old = plays.get(channelId)?.ids ?? [];
  plays.set(channelId, { ids: [id, ...old.filter((x) => x !== id)].slice(0, 5), at: Date.now() });
}

// ---------------------------------------------------------------- rene hjelpere (testet)

/** Kommandoen uten hemmeligheter: hver adresse maskeres (spørrestrengen blir «?…», tokens i stien «…»). */
export function maskCommand(cmd: string): string {
  return cmd.replace(/(https?:\/\/[^\s"']+)/g, (u) => maskUrl(u)).slice(0, 2000);
}

/** Adressene ffmpeg leser fra (`-i "…"`). */
export function inputsOf(cmd: string): string[] {
  return [...cmd.matchAll(/(?:^|\s)-i\s+(?:"([^"]+)"|'([^']+)'|(\S+))/g)].map((m) => m[1] ?? m[2] ?? m[3]!).filter(Boolean);
}

export type InputKind = 'skjold' | 'annen-skjold' | 'kilden' | 'ukjent';

/**
 * Hva ffmpeg i Jellyfin leser kanalen fra:
 *  - skjold:       Skjold-adressen for kanalen med dagens adresse til Skjold (riktig)
 *  - annen-skjold: en Skjold-adresse med en annen adresse til Skjold (Avansert › adressen er endret siden sist)
 *  - kilden:       rett fra kringkasteren (gammel tuner-adresse – nøkkelen og live-kanten går da ikke via Skjold)
 */
export function classifyInput(input: string, channelId: string, base: string): InputKind {
  const id = encodeURIComponent(channelId);
  const ours = input.includes(`/api/livetv/feed/ch/${id}.m3u8`) || input.includes(`/api/livetv/stream/${id}/`);
  if (ours) return input.startsWith(`${base}/`) ? 'skjold' : 'annen-skjold';
  if (input.includes('/api/livetv/')) return 'ukjent';
  return /^https?:\/\//i.test(input) ? 'kilden' : 'ukjent';
}

// ---------------------------------------------------------------- ffmpeg-loggen og tuneren

export interface LiveFfmpegLog {
  name: string;
  at: string | null;
  /** Kommandoen, maskert */
  command: string | null;
  /** Adressen ffmpeg leser, maskert */
  input: string | null;
  inputKind: InputKind;
  kind: FfmpegFailureKind;
  reason: string | null;
  errorLines: string[];
}

const MAX_LOGS = 12;

/**
 * Den nyeste ffmpeg-loggen i Jellyfin for kanalen: først loggene med mediekilden fra sist kanalen ble spilt, så de
 * nyeste loggene som nevner kanalens Skjold-adresse eller adressen hos kringkasteren (`upstream`).
 */
export async function latestFfmpegLog(row: ChannelRow, upstream: string | null): Promise<LiveFfmpegLog | null> {
  const files = ((await jf<Dto[]>('GET', '/System/Logs', { timeoutMs: 10_000 })) ?? [])
    .filter((f) => /^FFmpeg\./i.test(String(f.Name)))
    .sort((a, b) => String(b.DateModified ?? b.Name).localeCompare(String(a.DateModified ?? a.Name)));
  const ids = plays.get(row.id)?.ids ?? [];
  const byId = files.filter((f) => ids.some((id) => String(f.Name).toLowerCase().includes(id)));
  const rest = files.filter((f) => !byId.includes(f)).slice(0, MAX_LOGS);
  const id = encodeURIComponent(row.id);
  const strip = (u: string | null) => (u ? u.replace(/[?#].*$/, '') : null);
  const markers = [`/api/livetv/feed/ch/${id}.m3u8`, `/api/livetv/stream/${id}/`, strip(upstream), strip(row.stream_url)].filter(
    (m): m is string => !!m && m.length > 12,
  );
  for (const f of [...byId.slice(0, 3), ...rest]) {
    const raw = await jf<unknown>('GET', '/System/Logs/Log', { query: { name: f.Name }, timeoutMs: 10_000 }).catch(() => null);
    if (raw == null) continue;
    const text = typeof raw === 'string' ? raw : JSON.stringify(raw);
    if (!byId.includes(f) && !markers.some((m) => text.includes(m))) continue;
    const p = parseFfmpegLog(String(f.Name), text);
    const input = p.command ? inputsOf(p.command).find((i) => /^https?:/i.test(i)) ?? null : null;
    return {
      name: String(f.Name),
      at: f.DateModified ?? null,
      command: p.command ? maskCommand(p.command) : null,
      input: input ? maskUrl(input) : null,
      inputKind: input ? classifyInput(input, row.id, internalBase()) : 'ukjent',
      kind: p.kind,
      reason: p.reason,
      errorLines: p.errorLines,
    };
  }
  return null;
}

export interface TunerCheck {
  ok: boolean;
  /** Adressen Jellyfin skal bruke (maskert) */
  expected: string;
  /** Adressen tuneren i Jellyfin har (maskert), null når tuneren mangler */
  actual: string | null;
  detail: string;
}

/** Peker tuneren i Jellyfin til Skjolds spilleliste for kilden (med dagens adresse og nøkkel)? */
export async function tunerCheck(row: ChannelRow): Promise<TunerCheck> {
  const src = sourceById(row.source_id);
  const expectedRaw = feedUrl(`${row.source_id}.m3u`);
  const expected = maskUrl(expectedRaw);
  const conf = await jf<Dto>('GET', '/System/Configuration/livetv', { timeoutMs: 10_000 });
  const hosts: Dto[] = conf?.TunerHosts ?? [];
  const host = hosts.find((h) => h.Id && h.Id === src?.jf_tuner_id) ?? hosts.find((h) => String(h.Url ?? '').includes(`/api/livetv/feed/${row.source_id}.m3u`));
  if (!host) return { ok: false, expected, actual: null, detail: `Jellyfin har ingen tuner for «${src?.name ?? row.source_id}»` };
  const url = String(host.Url ?? '');
  if (url === expectedRaw) return { ok: true, expected, actual: maskUrl(url), detail: 'Tuneren i Jellyfin peker til Skjold' };
  const sameAddress = url.replace(/\?.*$/, '') === expectedRaw.replace(/\?.*$/, '');
  return {
    ok: false,
    expected,
    actual: maskUrl(url),
    detail: sameAddress ? 'Tuneren i Jellyfin har en gammel nøkkel til Skjolds spilleliste' : `Tuneren i Jellyfin peker til ${maskUrl(url)}, ikke ${expected}`,
  };
}

export interface JellyfinCheck {
  tuner: TunerCheck | null;
  ffmpeg: LiveFfmpegLog | null;
  /** Når Jellyfin sist hentet hovedlisten (feed), medielisten og nøkkelen fra Skjold (siden serveren startet) */
  hits: Record<JellyfinHit, string | null>;
  /** «Oppdater kanaler i Jellyfin» må kjøres */
  needsRefresh: boolean;
  verdict: string;
  /** Feil da Jellyfin ble spurt */
  error: string | null;
}

/** Konklusjonen (ren – testet). */
export function jellyfinVerdict(c: Omit<JellyfinCheck, 'verdict' | 'needsRefresh' | 'error'>, presetChannel: boolean, base: string): { needsRefresh: boolean; verdict: string } {
  const stale = (c.tuner && !c.tuner.ok) || (c.ffmpeg && (c.ffmpeg.inputKind === 'annen-skjold' || (presetChannel && c.ffmpeg.inputKind === 'kilden')));
  if (stale) {
    const why = c.tuner && !c.tuner.ok ? c.tuner.detail : `ffmpeg i Jellyfin leser kanalen fra ${c.ffmpeg!.input ?? 'en annen adresse'}`;
    return { needsRefresh: true, verdict: `Jellyfin bruker en gammel adresse for kanalen (${why}). Trykk «Oppdater kanaler i Jellyfin».` };
  }
  if (!c.ffmpeg) {
    return {
      needsRefresh: false,
      verdict: c.hits.feed
        ? 'Fant ingen ffmpeg-logg for kanalen i Jellyfin. Spill kanalen én gang til, og test igjen.'
        : 'Fant ingen ffmpeg-logg for kanalen, og Jellyfin har ikke hentet kanalen fra Skjold siden serveren startet. Spill kanalen, og test igjen.',
    };
  }
  if (presetChannel && !c.hits.feed) {
    return { needsRefresh: false, verdict: `Jellyfin har ikke hentet kanalen fra Skjold siden serveren startet. Når Jellyfin Skjold på ${base}? Sjekk adressen under Avansert.` };
  }
  if (presetChannel && c.hits.feed && !c.hits.media) {
    return { needsRefresh: false, verdict: 'Jellyfin hentet hovedlisten fra Skjold, men aldri medielisten. Sjekk adressen til Skjold under Avansert.' };
  }
  switch (c.ffmpeg.kind) {
    case 'hardware':
      return { needsRefresh: false, verdict: `ffmpeg feilet i maskinvarekodingen: ${c.ffmpeg.reason}. Prøv Transkoding › Maskinvareakselerasjon = Av.` };
    case 'source':
      return { needsRefresh: false, verdict: `ffmpeg fikk ikke lest strømmen: ${c.ffmpeg.reason}` };
    case 'other':
      return { needsRefresh: false, verdict: `ffmpeg feilet: ${c.ffmpeg.reason}` };
    default:
      return { needsRefresh: false, verdict: 'Jellyfin bruker Skjold-adressen for kanalen, og den siste ffmpeg-loggen har ingen feil.' };
  }
}

/** Alt om Jellyfin-veien for kanalen (for «Test»). Feiler Jellyfin, står feilen i `error`. */
export async function jellyfinCheck(row: ChannelRow, upstream: string | null): Promise<JellyfinCheck> {
  const preset = !!row.preset_id;
  const out = { tuner: null as TunerCheck | null, ffmpeg: null as LiveFfmpegLog | null, hits: jellyfinHits(row.id) };
  let error: string | null = null;
  try {
    out.tuner = await tunerCheck(row);
  } catch (e: any) {
    error = `Fikk ikke lest tunerne i Jellyfin: ${e?.message ?? e}`;
  }
  try {
    out.ffmpeg = await latestFfmpegLog(row, upstream);
  } catch (e: any) {
    error = error ?? `Fikk ikke lest loggene i Jellyfin: ${e?.message ?? e}`;
  }
  return { ...out, ...jellyfinVerdict(out, preset, internalBase()), error };
}
