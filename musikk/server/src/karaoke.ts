import { execFile } from 'node:child_process';
import type { UpstreamRequest } from './types.js';

// Et frekvensbånd om gangen: like signaler i begge kanalene er ofte hovedvokal.
// Behold bass, diskant og lyd som er ulik i venstre og høyre kanal.
export function vokalfilter(nivå: number): string {
  if (!Number.isInteger(nivå) || nivå < 0 || nivå > 99) throw Error('Ugyldig vokalnivå');
  const avstand = '(real(b,0)-real(b,1))^2+(imag(b,0)-imag(b,1))^2';
  const energi = 'real(b,0)^2+real(b,1)^2+imag(b,0)^2+imag(b,1)^2';
  const midt = `max(0,1-3*(${avstand})/(1e-12+${energi}))`;
  const bånd = 'clip((b*sr/2048-90)/100,0,1)*clip((11000-b*sr/2048)/3500,0,1)';
  const faktor = `(1-${(100 - nivå) / 100}*${bånd}*${midt})`;
  return `aresample=44100,afftfilt=win_size=2048:overlap=0.75:real='re*${faktor}':imag='im*${faktor}'`;
}


// Bare vanlige lydfiler fra biblioteket, ingen spillelister eller lokale filadresser.
const LYDFILER = ['-format_whitelist', 'mp3,flac,wav,ogg,mov,matroska,aac,aiff,ape,wv'];
export const KARAOKE_INN = ['-protocol_whitelist', 'http,https,tcp,tls', ...LYDFILER, '-rw_timeout', '10000000'];
/** YouTube-sanger serveren selv har lastet ned. */
export const KARAOKE_FIL = ['-protocol_whitelist', 'file', ...LYDFILER];
export const karaokeInn = (url: string) => (/^https?:\/\//i.test(url) ? KARAOKE_INN : KARAOKE_FIL);

export function stereoSek(kilde: UpstreamRequest): Promise<number | null> {
  const probe = process.env.KLANG_FFPROBE || (process.env.KLANG_FFMPEG || 'ffmpeg').replace(/ffmpeg(\.exe)?$/, 'ffprobe$1');
  const h = kilde.headers ? ['-headers', Object.entries(kilde.headers).map(([k, v]) => k + ': ' + v + '\r\n').join('')] : [];
  return new Promise(resolve => {
    execFile(probe, ['-v', 'error', ...karaokeInn(kilde.url), ...h, '-select_streams', 'a:0', '-show_entries',
      'stream=channels:format=duration', '-of', 'json', kilde.url], { timeout: 10000, killSignal: 'SIGKILL', maxBuffer: 16384 }, (err, ut) => {
      if (err) return resolve(null);
      try {
        const data = JSON.parse(ut);
        const sek = Number(data.format?.duration);
        resolve(data.streams?.[0]?.channels === 2 && sek > 0 && sek <= 3600 ? sek : null);
      } catch { resolve(null); }
    });
  });
}
