import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import type { UpstreamRequest } from './types.js';
import { karaokeInn } from './karaoke.js';

/**
 * Spoling på Lyrion-spillerne (Squeezebox, Skjold-enhetene).
 *
 * Lyrion spoler i en sang fra nettet bare når den vet hvor lang sangen er og hvilken bitrate den har. Da regner den
 * ut hvor i fila tidspunktet ligger, og henter derfra (Range). Vet den ikke det, starter den sangen på nytt fra
 * begynnelsen i stedet. Det gjelder Ogg (Opus og Vorbis, som Yubal laster ned fra YouTube), WebM, rå AAC og strømmer
 * uten lengde (YouTube via ffmpeg). FLAC, MP3, M4A og WAV med lengde klarer Lyrion selv.
 *
 * For de andre gir serveren Lyrion sangen som WAV (PCM, 44,1 kHz, 16 bit, stereo). Der er lengden kjent, og et
 * sted i fila svarer nøyaktig til et tidspunkt. Når Lyrion ber om et sted i fila (Range), gjør serveren det om til
 * et tidspunkt og lar ffmpeg begynne der. Spolingen virker da både fra appen (`time`) og fra spilleren selv.
 */

export const PCM_RATE = 44_100;
const KANALER = 2;
const BYTES_PER_PRØVE = 2;
/** Bytes per tidspunkt (alle kanalene). */
export const RAMME = KANALER * BYTES_PER_PRØVE;
export const WAV_HODE = 44;
/** WAV kan ikke være større enn 4 GB: litt over 6 timer. Lengre enn dette sendes som før. */
export const MAKS_SEK = 6 * 3600;
/** Gir ffmpeg litt mindre lyd enn varigheten sa, fylles resten med stillhet (høyst så mye). */
const MAKS_FYLL = 3 * PCM_RATE * RAMME;

/** Lyrion (og spillere som strømmer direkte for den) sier hvem de er slik. */
export const LYRION_UA = /Lyrion Music Server|Logitech Media Server|Squeezebox ?Server|SqueezeCenter/i;

/**
 * Kan Lyrion spole i denne sangen selv? Ja for formatene den leser lengden av (FLAC, MP3, M4A, WAV, AIFF), når
 * serveren sier hvor stor fila er. Nei for Ogg/Opus/WebM/AAC og strømmer uten lengde.
 */
export function lyrionKanSpole(contentType: string | null | undefined, harLengde: boolean): boolean {
  const ct = String(contentType ?? '').toLowerCase();
  if (!harLengde) return false;
  if (/ogg|opus|vorbis|webm|matroska|x-aac|audio\/aac|aacp/.test(ct)) return false;
  return true;
}

/** WAV-hodet (RIFF) for `dataBytes` med PCM. */
export function wavHode(dataBytes: number): Buffer {
  const b = Buffer.alloc(WAV_HODE);
  b.write('RIFF', 0, 'ascii');
  b.writeUInt32LE(36 + dataBytes, 4);
  b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii');
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); // PCM
  b.writeUInt16LE(KANALER, 22);
  b.writeUInt32LE(PCM_RATE, 24);
  b.writeUInt32LE(PCM_RATE * RAMME, 28);
  b.writeUInt16LE(RAMME, 32);
  b.writeUInt16LE(BYTES_PER_PRØVE * 8, 34);
  b.write('data', 36, 'ascii');
  b.writeUInt32LE(dataBytes, 40);
  return b;
}

/** Hvor mange bytes PCM en sang på `sek` sekunder blir. */
export const pcmBytes = (sek: number) => Math.round(sek * PCM_RATE) * RAMME;

/**
 * Tolk `Range: bytes=a-b` mot en fil på `total` bytes. null: hele fila. 'utenfor': starter etter slutten (416).
 */
export function tolkRange(range: string | undefined, total: number): { start: number; slutt: number } | null | 'utenfor' {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(range ?? '').trim());
  if (!m || (!m[1] && !m[2])) return null;
  let start: number;
  let slutt: number;
  if (!m[1]) {
    // bytes=-500: de siste 500
    start = Math.max(0, total - Number(m[2]));
    slutt = total - 1;
  } else {
    start = Number(m[1]);
    slutt = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
  }
  if (start >= total || slutt < start) return 'utenfor';
  return { start, slutt };
}

/** Det som lager PCM: ffmpeg i Docker-imaget (byttes ut i tester). */
export interface PcmMotor {
  /** Lengden på sangen i sekunder, eller null når den ikke kan leses. */
  varighet(kilde: UpstreamRequest): Promise<number | null>;
  /** PCM (s16le, 44,1 kHz, stereo) fra `startSek`. `stopp` avbryter. */
  pcm(kilde: UpstreamRequest, startSek: number): { strøm: Readable; stopp: () => void };
}

const PROTOKOLLER = ['-protocol_whitelist', 'file,http,https,tcp,tls,crypto'];
const hodeArg = (h?: Record<string, string>) => (h && Object.keys(h).length ? ['-headers', Object.entries(h).map(([k, v]) => `${k}: ${v}\r\n`).join('')] : []);

export function ffmpegMotor(ffmpeg = process.env.KLANG_FFMPEG || 'ffmpeg', ffprobe = process.env.KLANG_FFPROBE || ffmpeg.replace(/ffmpeg(\.exe)?$/, 'ffprobe$1'), filter?: string): PcmMotor {
  return {
    varighet: (kilde) => new Promise((resolve) => {
      const p = spawn(ffprobe, ['-v', 'error', ...PROTOKOLLER, ...hodeArg(kilde.headers), '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', kilde.url], { stdio: ['ignore', 'pipe', 'ignore'] });
      let ut = '';
      const tid = setTimeout(() => p.kill('SIGKILL'), 20_000);
      p.stdout.on('data', (d) => { ut += String(d); });
      p.on('error', () => { clearTimeout(tid); resolve(null); });
      p.on('close', () => {
        clearTimeout(tid);
        const sek = Number.parseFloat(ut.trim());
        resolve(Number.isFinite(sek) && sek > 0 ? sek : null);
      });
    }),
    pcm: (kilde, startSek) => {
      const ss = startSek > 0 ? ['-ss', startSek.toFixed(3)] : [];
      const p = spawn(ffmpeg, ['-nostdin', '-loglevel', 'error', ...(filter ? karaokeInn(kilde.url) : PROTOKOLLER), ...hodeArg(kilde.headers), ...ss, '-i', kilde.url, '-vn', ...(filter ? ['-map', '0:a:0', '-af', filter] : []), '-ac', String(KANALER), '-ar', String(PCM_RATE), '-acodec', 'pcm_s16le', '-f', 's16le', 'pipe:1'], { stdio: ['ignore', 'pipe', 'ignore'] });
      p.on('error', () => p.stdout.destroy());
      return { strøm: p.stdout, stopp: () => { if (p.exitCode === null) p.kill('SIGKILL'); } };
    },
  };
}

export interface PcmSvar {
  status: 200 | 206 | 416;
  headers: Record<string, string>;
  kropp: Readable | null;
}

/**
 * Svar Lyrion med sangen som WAV, fra stedet i fila den ber om (Range). Stedet gjøres om til et tidspunkt, og
 * ffmpeg begynner der. Svaret er alltid nøyaktig så langt som Content-Length sier.
 */
export function pcmSvar(motor: PcmMotor, kilde: UpstreamRequest, sek: number, range?: string): PcmSvar {
  const data = pcmBytes(sek);
  const total = WAV_HODE + data;
  const r = tolkRange(range, total);
  const felles = { 'content-type': 'audio/wav', 'accept-ranges': 'bytes', 'cache-control': 'no-store' };
  if (r === 'utenfor') return { status: 416, headers: { ...felles, 'content-range': `bytes */${total}` }, kropp: null };
  const start = r?.start ?? 0;
  const slutt = r?.slutt ?? total - 1;
  const headers: Record<string, string> = { ...felles, 'content-length': String(slutt - start + 1) };
  if (r) headers['content-range'] = `bytes ${start}-${slutt}/${total}`;
  const hode = wavHode(data);
  async function* lag() {
    let igjen = slutt - start + 1;
    let pos = start;
    if (pos < WAV_HODE) {
      const h = hode.subarray(pos, Math.min(WAV_HODE, slutt + 1));
      yield h;
      igjen -= h.length;
      pos += h.length;
    }
    if (igjen <= 0) return;
    const iData = pos - WAV_HODE;
    const ramme = Math.floor(iData / RAMME);
    let hopp = iData - ramme * RAMME;
    const p = motor.pcm(kilde, ramme / PCM_RATE);
    let fikk = 0;
    try {
      for await (const del of p.strøm) {
        let b = del as Buffer;
        if (hopp) {
          const n = Math.min(hopp, b.length);
          b = b.subarray(n);
          hopp -= n;
        }
        if (!b.length) continue;
        if (b.length > igjen) b = b.subarray(0, igjen);
        yield b;
        fikk += b.length;
        igjen -= b.length;
        if (igjen <= 0) break;
      }
    } finally {
      p.stopp();
    }
    // ffmpeg ga litt mindre enn varigheten sa (avrunding): fyll med stillhet, så lengden stemmer.
    // Fikk vi ingenting, er noe galt med kilden: da slutter svaret her.
    if (fikk > 0 && igjen > 0 && igjen <= MAKS_FYLL) {
      while (igjen > 0) {
        const n = Math.min(igjen, 64 * 1024);
        yield Buffer.alloc(n);
        igjen -= n;
      }
    }
  }
  return { status: r ? 206 : 200, headers, kropp: Readable.from(lag()) };
}
