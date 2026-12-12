/**
 * Felles for filer serveren lagrer i mediemappene (podkaster og radioopptak):
 * trygge filnavn og en enkel HTTP-strøm som tåler radiostrømmer (ICY).
 */
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { LookupFunction } from 'node:net';
import { lagTryggOppslag, sjekkOffentligAdresse, tillatLokaleFraMiljø, type NettvernValg } from './nettvern.js';

/** Generisk navn mot andre tjenester. Ingen persondata. */
export const UA = 'SkjoldMusikk/1.0';

const RESERVERT = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/**
 * Et filnavn som virker på Linux, Mac og Windows (SMB-delinger): ingen skråstreker, kolon eller
 * kontrolltegn, ingen punktum eller mellomrom på slutten, og ikke for langt.
 */
export function trygtNavn(navn: string | null | undefined, maks = 120, reserve = 'Ukjent'): string {
  let s = String(navn ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[/\\]/g, '-')
    .replace(/[:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, '');
  if ([...s].length > maks) s = [...s].slice(0, maks).join('').replace(/[.\s]+$/g, '');
  if (!s || RESERVERT.test(s)) return reserve;
  return s;
}

/** Dato som åååå-mm-dd (lokal tid er ikke viktig her; UTC holder for filnavn). */
export const isoDato = (d?: string | number | Date) => {
  const t = d ? new Date(d) : new Date();
  return Number.isNaN(t.getTime()) ? new Date().toISOString().slice(0, 10) : t.toISOString().slice(0, 10);
};

export interface Strom {
  status: number;
  /** Svarhodene med små bokstaver. */
  headers: Record<string, string>;
  body: AsyncIterable<Buffer>;
  /** Adressen etter eventuelle videresendinger. */
  url: string;
  close(): void;
}

export type StromApner = (url: string, headers?: Record<string, string>, signal?: AbortSignal) => Promise<Strom>;

/**
 * Åpne en HTTP(S)-strøm med node:http. Vi bruker ikke fetch her: eldre Shoutcast-servere svarer
 * «ICY 200 OK», og det godtar ikke fetch. Følger opptil fem videresendinger.
 * `lookup`: eget navneoppslag ved tilkoblingen (nettvern.ts), også for hver videresending.
 */
export function aapneStrom(url: string, headers: Record<string, string> = {}, signal?: AbortSignal, hopp = 0, lookup?: LookupFunction): Promise<Strom> {
  return new Promise((resolve, reject) => {
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      reject(new Error('Ugyldig adresse'));
      return;
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      reject(new Error('Bare http- og https-adresser'));
      return;
    }
    const req = (u.protocol === 'https:' ? httpsRequest : httpRequest)(u, { headers: { 'User-Agent': UA, ...headers }, signal, ...(lookup ? { lookup, agent: false } : {}) }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location && hopp < 5) {
        res.resume();
        resolve(aapneStrom(new URL(res.headers.location, u).toString(), headers, signal, hopp + 1, lookup));
        return;
      }
      const h: Record<string, string> = {};
      for (const [k, v] of Object.entries(res.headers)) if (v != null) h[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v);
      // Ingen data på 15 s: strømmen har stoppet.
      res.setTimeout(15_000, () => res.destroy(new Error('Strømmen stoppet')));
      resolve({ status, headers: h, body: res, url: u.toString(), close: () => res.destroy() });
    });
    req.setTimeout(10_000, () => req.destroy(new Error('Fikk ikke svar fra strømmen')));
    req.on('error', reject);
    req.end();
  });
}

/**
 * Som aapneStrom, men bare mot offentlige adresser (SSRF-vern, nettvern.ts): adressen sjekkes før, og navnet slås
 * opp på nytt ved hver tilkobling (også videresendinger), så DNS-triks ikke hjelper. Radioadresser kommer fra
 * brukerne og fra Radio Browser. Har du radio på eget nett, sett KLANG_TILLAT_LOKALE_FEEDER=1.
 */
export function tryggStromApner(o: NettvernValg = {}): StromApner {
  const oppslag = lagTryggOppslag(o);
  return async (url, headers, signal) => {
    if (o.tillatLokale ?? tillatLokaleFraMiljø()) return aapneStrom(url, headers, signal);
    await sjekkOffentligAdresse(url, o);
    return aapneStrom(url, headers, signal, 0, oppslag);
  };
}

/** Filendelse ut fra innholdstypen (og adressen som reserve). Ingen omkoding: vi lagrer det som kommer. */
export function endelseFra(contentType?: string | null, url?: string, reserve = 'mp3'): string {
  const ct = (contentType ?? '').toLowerCase().split(';')[0]!.trim();
  const map: Record<string, string> = {
    'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mpeg3': 'mp3', 'audio/x-mpeg': 'mp3',
    'audio/aac': 'aac', 'audio/aacp': 'aac', 'audio/x-aac': 'aac',
    'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a',
    'video/mp4': 'mp4', 'video/x-m4v': 'm4v', 'video/quicktime': 'mov',
    'audio/ogg': 'ogg', 'application/ogg': 'ogg', 'audio/opus': 'opus', 'audio/flac': 'flac', 'audio/x-flac': 'flac',
    'audio/wav': 'wav', 'audio/x-wav': 'wav',
  };
  if (map[ct]) return map[ct]!;
  const fraUrl = url ? /\.([a-z0-9]{2,4})(?:$|[?#])/i.exec(new URL(url, 'http://x').pathname)?.[1]?.toLowerCase() : undefined;
  if (fraUrl && ['mp3', 'm4a', 'mp4', 'aac', 'ogg', 'opus', 'flac', 'wav', 'm4v', 'mov'].includes(fraUrl)) return fraUrl;
  return reserve;
}

/** Tall som «synchsafe» heltall (7 bit per byte), slik ID3v2 vil ha størrelser. */
function synchsafe(n: number): Buffer {
  return Buffer.from([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f]);
}

/**
 * En enkel ID3v2.4-tagg (UTF-8) med artist, tittel, album og sjanger, til å legge foran en MP3-fil.
 * Ingen avhengigheter; lyden endres ikke.
 */
export function id3v2(t: { artist?: string; tittel?: string; album?: string; sjanger?: string }): Buffer {
  const rammer = ([['TPE1', t.artist], ['TIT2', t.tittel], ['TALB', t.album], ['TCON', t.sjanger]] as const)
    .filter(([, v]) => v && v.trim())
    .map(([id, v]) => {
      const data = Buffer.concat([Buffer.from([3]), Buffer.from(v!.trim(), 'utf8')]);
      return Buffer.concat([Buffer.from(id, 'latin1'), synchsafe(data.length), Buffer.from([0, 0]), data]);
    });
  const kropp = Buffer.concat(rammer);
  return Buffer.concat([Buffer.from('ID3', 'latin1'), Buffer.from([4, 0, 0]), synchsafe(kropp.length), kropp]);
}
