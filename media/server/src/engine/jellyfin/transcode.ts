/**
 * Omkoding i Jellyfin: ffmpeg-feil og reserve til programvarekoding.
 *
 * Jellyfin starter ffmpeg først når spilleren ber om det første segmentet. Feiler ffmpeg (f.eks. vaapi uten /dev/dri),
 * svarer Jellyfin bare 500 på segmentet – spilleren ser et svart bilde og Skjold-loggen sa ingenting. Her leses
 * Jellyfins ffmpeg-logg (FFmpeg.Transcode-…-<mediekilde>-….log via /System/Logs), feilen skrives i Skjold-loggen
 * (synlig i Unraid / docker logs) og i Varsler, og når maskinvarekoding er på, slås den av i Jellyfin (programvare-
 * koding) og forespørselen prøves på nytt. Bare feil som faktisk peker på maskinvaren teller (ikke kildefeil eller en
 * ffmpeg som ble stoppet), og det må to slike feil til (HW_FAILURES_BEFORE_FALLBACK). Reserven gjelder til
 * administratoren slår maskinvarekoding på igjen eller endrer maskinvareinnstillingene.
 */
import fs from 'node:fs';
import type { FastifyBaseLogger } from 'fastify';
import { getSettings, onSettingsChange, type Settings } from '../../settings.js';
import { recordAlert } from '../../admin/alerts.js';
import { engineState } from '../state.js';
import { jf } from './client.js';

type Dto = Record<string, any>;

/** Settings that decide hardware coding – changing one of them clears the fallback (the admin may have fixed it). */
const HW_KEYS: (keyof Settings)[] = ['hwAccel', 'vaapiDevice', 'hwEncoding'];

export const hwFallback = { active: false, reason: null as string | null, since: null as string | null };

let log: Pick<FastifyBaseLogger, 'warn' | 'error' | 'info'> = console;
export function setTranscodeLogger(l: Pick<FastifyBaseLogger, 'warn' | 'error' | 'info'>) {
  log = l;
}

/** Hardware acceleration Jellyfin should use now (none while the fallback is active). */
export function effectiveHwAccel(s: Settings = getSettings()): Settings['hwAccel'] {
  return hwFallback.active ? 'none' : s.hwAccel;
}

/**
 * VAAPI / QSV need a render device (/dev/dri/renderD128 …). Only checked for the bundled Jellyfin (same container);
 * an external Jellyfin runs elsewhere.
 */
export function missingRenderDevice(s: Settings, managed: boolean, list: () => string[] = renderDevices): string | null {
  if (!managed || (s.hwAccel !== 'vaapi' && s.hwAccel !== 'qsv')) return null;
  const devs = list();
  if (!devs.length) return `${s.hwAccel} er valgt, men /dev/dri mangler i containeren (legg til enheten /dev/dri i Unraid-malen / docker-compose)`;
  if (s.hwAccel === 'vaapi' && s.vaapiDevice && !devs.includes(s.vaapiDevice)) {
    return `${s.hwAccel} er valgt, men ${s.vaapiDevice} finnes ikke (har: ${devs.join(', ')})`;
  }
  return null;
}

function renderDevices(): string[] {
  try {
    return fs.readdirSync('/dev/dri').filter((d) => d.startsWith('render')).map((d) => `/dev/dri/${d}`);
  } catch {
    return [];
  }
}

/**
 * Hva en ffmpeg-logg fra Jellyfin sier om hvorfor ffmpeg stoppet.
 *  - hardware: feillinjene peker på grafikkbrikken (VAAPI/QSV/NVENC-oppstart, hwupload/hwmap, maskinvarekoderen)
 *  - source:   kilden svarte ikke (HTTP 403/404 fra IPTV-kilden, nettverk, segmenter som mangler) – aldri maskinvare
 *  - stopped:  ffmpeg ble stoppet eller avsluttet uten feil (statistikklinjen «video:…KiB … muxing overhead»,
 *              «Exiting normally», «received signal 15») – klienten koblet fra eller brukeren stoppet
 *  - other:    en annen feil (fil, kodek, disk) – heller ikke grunn til å slå av maskinvarekoding
 */
export type FfmpegFailureKind = 'hardware' | 'source' | 'stopped' | 'other';

/** Linjer som tydelig handler om maskinvarekoding (navnet på enheten, filteret eller koderen står i linjen). */
const HW_LINE = [
  /vaapi|\bqsv\b|_qsv|\bmfx\b|libmfx|libvpl|\bcuda\b|_cuda|nvenc|nvdec|cuvid|videotoolbox|\blibva\b|\bva_?initialize|vaInitialize|vaGetDriver/i,
  /hwupload|hwdownload|hwmap|hw_?frames|hwaccel|hw_?device|init_hw_device|AVHWDeviceContext|AVHWFramesContext|\/dev\/dri|renderD\d+|\bDRM\b|No VA display/i,
  /Device creation failed|Failed to (?:create|initiali[sz]e|open) (?:the )?(?:\w+ )?(?:VAAPI|QSV|CUDA|hardware|hw|device|connection)/i,
];
/** Feil som ofte kommer fra maskinvaren, men som ikke nevner den. Teller bare når kommandoen bruker maskinvare. */
const HW_WEAK_LINE = /Generic error in an external library|Error (?:re)?initiali[sz]ing filters?|Function not implemented|Error while opening encoder|Impossible to convert between the formats|Failed to configure output pad/i;
/** Kommandoen bruker maskinvarekoding (dekoder, filter eller koder). */
const HW_COMMAND = /_vaapi|_qsv|_nvenc|_cuvid|_cuda|_videotoolbox|hwupload|hwmap|-hwaccel\b|init_hw_device/i;
/** Kilden (IPTV-strømmen / nettverket) feilet – skal aldri slå av maskinvarekoding. */
const SOURCE_LINE = [
  /HTTP error \d{3}|Server returned \d{3}|Server returned [45]XX|\b(?:401|403|404|410|451|500|502|503|504) (?:Unauthorized|Forbidden|Not Found|Gone|Unavailable|Internal Server Error|Bad Gateway|Service Unavailable|Gateway Time-?out)\b/i,
  /Connection (?:refused|reset|timed out)|Network is unreachable|Name or service not known|Temporary failure in name resolution|No route to host|keepalive request failed|Stream ends prematurely|end of file.*(?:http|segment)/i,
  /Failed to (?:open|reload) (?:segment|playlist)|Unable to open (?:key file|resource)|skipping segment|^\s*\[(?:https?|tcp|tls|crypto) @/i,
];
/** ffmpeg ble stoppet (Jellyfin stopper ffmpeg når klienten kobler fra) eller avsluttet uten feil. */
const STOPPED_LINE = /Exiting normally|received signal \d+|\[q\] command received|Terminating thread with return code 0|exiting\.?$/i;
/** Statistikken ffmpeg skriver til slutt («video:360KiB audio:6394KiB … muxing overhead») og fremdriftslinjer. */
const STATS_LINE = /\bvideo:\s*\d+\s*[kKMG]i?B\b.*\baudio:|muxing overhead|^\s*(?:\[[^\]]+\]\s*)?(?:frame|size)=\s*\S+|^\s*(?:\[[^\]]+\]\s*)?(?:Output|Input) file #\d|^\s*(?:\[[^\]]+\]\s*)?(?:Total|\d+) (?:packets|frames)|^\s*(?:\[[^\]]+\]\s*)?(?:Enc|Dec)oded? \d+ frames/i;
/** En linje som beskriver en feil. */
const ERROR_LINE = /error|fail|\bno\b.*\bfound\b|invalid|unable|cannot|can't|could not|not supported|unsupported|no such|denied|forbidden|impossible|not implemented|refused|timed out|broken pipe|not found|unknown (?:encoder|decoder|option)/i;
// ffmpeg prints the banner, the configuration and the input/stream description before the error – skip those.
const NOISE = /^(ffmpeg version|\s*built with|\s*configuration:|\s*lib(av|sw|post)\w+\s|Input #|Output #|Stream mapping:|Press \[q\]|\s+(Metadata|Duration|Stream #|Chapter|Side data|ENCODER|DURATION|BPS|NUMBER_OF|_STATISTICS|title|language|handler_name|vendor_id|creation_time|major_brand|minor_version|compatible_brands|variant_bitrate|comment|encoder|service_name|service_provider)\b|\s*\[?\{|frame=|size=)/i;

export interface FfmpegFailure {
  /** Jellyfin log file name */
  name: string;
  /** The ffmpeg command line (first line of the log) */
  command: string | null;
  /** The error lines (never the statistics line); empty when ffmpeg stopped without an error */
  errorLines: string[];
  /** What the error points at */
  kind: FfmpegFailureKind;
  /** The first relevant error line (shown as «Årsak»), null when there is none */
  reason: string | null;
  /** The failure points at hardware coding (kind === 'hardware') */
  hardware: boolean;
}

/** «[AVHWDeviceContext @ 0x55f8c2d0a6c0] Failed …» → «[AVHWDeviceContext] Failed …» (kortere og lik fra gang til gang). */
const tidy = (l: string) => l.replace(/ @ 0x[0-9a-f]+\]/gi, ']').trim().slice(0, 400);

/** Pure: pick the ffmpeg command and the error lines out of a Jellyfin FFmpeg.Transcode log and say what failed. */
export function parseFfmpegLog(name: string, text: string): FfmpegFailure {
  const lines = text.split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim());
  const command = lines.find((l) => /ffmpeg\S*\s+-/.test(l)) ?? null;
  const body = lines.filter((l) => l !== command && !NOISE.test(l));
  const errorLines = body.filter((l) => !STATS_LINE.test(l) && ERROR_LINE.test(l)).map(tidy);
  const stopped = body.some((l) => STOPPED_LINE.test(l));
  const hwCommand = !!command && HW_COMMAND.test(command);
  const hwStrong = errorLines.filter((l) => HW_LINE.some((re) => re.test(l)));
  const hwWeak = hwCommand ? errorLines.filter((l) => HW_WEAK_LINE.test(l)) : [];
  const source = errorLines.filter((l) => SOURCE_LINE.some((re) => re.test(l)));
  let kind: FfmpegFailureKind;
  let reason: string | null;
  if (!errorLines.length) {
    // Bare statistikk / «Exiting normally» / signal 15: ffmpeg ble stoppet uten feil
    kind = 'stopped';
    reason = null;
  } else if (source.length) {
    // Kilden feilet (f.eks. HTTP 403 fra IPTV-kilden) – følgefeil i koderen etterpå er ikke maskinvarens skyld
    kind = 'source';
    reason = source[0]!;
  } else if (stopped && !hwStrong.length) {
    // Jellyfin stoppet ffmpeg (klienten koblet fra); feillinjene er følger av det
    kind = 'stopped';
    reason = errorLines[0]!;
  } else if (hwStrong.length || hwWeak.length) {
    kind = 'hardware';
    reason = (hwStrong[0] ?? hwWeak[0])!;
  } else {
    kind = 'other';
    reason = errorLines[0]!;
  }
  return { name, command: command ? command.slice(0, 2000) : null, errorLines: errorLines.slice(0, 8), kind, reason, hardware: kind === 'hardware' };
}

/**
 * Newest ffmpeg log for a media source in Jellyfin (written after `sinceMs`). Uses /System/Logs so it works for the
 * bundled and an external Jellyfin.
 */
export async function ffmpegFailureFor(mediaSourceId: string, sinceMs: number): Promise<FfmpegFailure | null> {
  const id = mediaSourceId.replace(/-/g, '').toLowerCase();
  const files = await jf<Dto[]>('GET', '/System/Logs', { timeoutMs: 10_000 });
  const hit = (files ?? [])
    .filter((f) => /^FFmpeg\.(Transcode|Remux|DirectStream)/i.test(String(f.Name)) && String(f.Name).toLowerCase().includes(id))
    .filter((f) => !f.DateModified || Date.parse(f.DateModified) >= sinceMs - 5_000)
    .sort((a, b) => String(b.DateModified ?? b.Name).localeCompare(String(a.DateModified ?? a.Name)))[0];
  if (!hit) return null;
  const text = await jf<string>('GET', '/System/Logs/Log', { query: { name: hit.Name }, timeoutMs: 10_000 });
  return parseFfmpegLog(String(hit.Name), typeof text === 'string' ? text : JSON.stringify(text));
}

let pending: Promise<boolean> | null = null;

/**
 * Hvor mange maskinvarefeil som må til, og innenfor hvor lang tid, før maskinvarekoding slås av for hele serveren.
 * Én feil kan være tilfeldig (grafikkbrikken var opptatt, én rar fil); da prøver avspillingen bare på nytt med
 * maskinvarekoding. Er VAAPI/QSV/NVENC virkelig ødelagt, feiler også neste forsøk – sekunder senere – og først da
 * byttes det til programvarekoding. Prøvekoding ble valgt bort: den krever ffmpeg i samme container (virker ikke med
 * ekstern Jellyfin), og et testbilde kan gå bra selv om den ekte filen feiler.
 */
export const HW_FAILURES_BEFORE_FALLBACK = 2;
export const HW_FAILURE_WINDOW_MS = 10 * 60_000;
let hwFailures: number[] = [];

/**
 * En omkoding feilet, og loggen peker på maskinvaren. Returnerer «fallback» når dette er feil nummer to innen
 * HW_FAILURE_WINDOW_MS (da skal maskinvarekoding slås av), ellers «retry» (prøv igjen med maskinvarekoding).
 */
export function noteHardwareFailure(now = Date.now()): 'retry' | 'fallback' {
  hwFailures = [...hwFailures.filter((t) => now - t < HW_FAILURE_WINDOW_MS), now];
  return hwFailures.length >= HW_FAILURES_BEFORE_FALLBACK ? 'fallback' : 'retry';
}

/**
 * Turn hardware coding off in Jellyfin (programvarekoding) and remember it until the hardware settings change or the
 * administrator turns it back on. Returns true when Jellyfin now encodes in software (also when it already did).
 */
export function activateHwFallback(reason: string): Promise<boolean> {
  if (hwFallback.active) return Promise.resolve(true);
  if (pending) return pending;
  const hw = getSettings().hwAccel;
  pending = (async () => {
    try {
      const enc = await jf<Dto>('GET', '/System/Configuration/encoding');
      await jf('POST', '/System/Configuration/encoding', { body: { ...enc, HardwareAccelerationType: 'none', EnableHardwareEncoding: false } });
      Object.assign(hwFallback, { active: true, reason, since: new Date().toISOString() });
      hwFailures = [];
      const msg = `Maskinvarekoding (${hw}) feilet – Skjold bruker programvarekoding (libx264) til du slår den på igjen (Transkoding) eller endrer innstillingene. Årsak: ${reason}`;
      log.warn({ hwAccel: hw, reason }, msg);
      try {
        recordAlert('warning', 'ffmpeg', msg, { hwAccel: hw, action: 'hw-fallback' });
      } catch {
        /* alerts must not break playback */
      }
      return true;
    } catch (e: any) {
      log.error({ err: String(e?.message ?? e) }, 'Kunne ikke slå av maskinvarekoding i Jellyfin');
      return false;
    } finally {
      pending = null;
    }
  })();
  return pending;
}

/** «Slå på maskinvarekoding igjen»: glem reserven (innstillingene må så overføres til Jellyfin på nytt). */
export function clearHwFallback(): boolean {
  const was = hwFallback.active;
  hwFailures = [];
  Object.assign(hwFallback, { active: false, reason: null, since: null });
  if (was) log.info({ hwAccel: getSettings().hwAccel }, 'Maskinvarekoding er slått på igjen av administratoren');
  return was;
}

/** Engine ready / settings saved: VAAPI or QSV without a render device can never work – fall back right away. */
export async function checkHwAtStart(): Promise<void> {
  const why = missingRenderDevice(getSettings(), engineState.managed);
  if (why) await activateHwFallback(why);
}

let started = false;
export function startHwFallbackWatch() {
  if (started) return;
  started = true;
  onSettingsChange((changed) => {
    if (!changed.some((k) => HW_KEYS.includes(k))) return;
    if (hwFallback.active) log.info({ hwAccel: getSettings().hwAccel }, 'Maskinvareinnstillingene er endret – prøver maskinvarekoding igjen');
    hwFailures = [];
    Object.assign(hwFallback, { active: false, reason: null, since: null });
  });
}
