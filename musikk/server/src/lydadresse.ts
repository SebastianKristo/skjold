/**
 * Adressen Lyrion henter lyden fra (basen i /api/stream/<id>?t=<lydtoken>).
 *
 * Lyrion står nesten alltid på hjemmenettet. Før fikk den den offentlige adressen (KLANG_PUBLIC_URL eller
 * Skjold-adressen bak Cloudflare). Den når Lyrion ofte ikke: hårnålsruting i ruteren, Cloudflare som stopper
 * Lyrion, eller en reserve i klyngen som svarer 503 («bytter server»). Da hopper Lyrion videre gjennom hele køen.
 *
 * Nå velges adressen slik:
 *   1. «Adressen Lyrion henter musikk fra» (streamBase) når admin har satt den.
 *   2. Serverens adresse på det lokale nettet: SKJOLD_LOCAL_URL, adressen på samme maskin som Lyrion
 *      (Lyrions IP og vår port), serverens LAN-IP, lærte lokale adresser og adressen appen brukte (hvis den er lokal).
 *      Hver kandidat sjekkes: serveren spør seg selv på adressen (egenAdresse.ts). Den første som svarer, brukes.
 *   3. Svarer ingen lokal adresse (f.eks. når en hytte i klyngen leder): den offentlige adressen, ellers appens.
 */
import { isIP } from 'node:net';

export type LydKilde = 'innstilling' | 'lokal-adresse' | 'lyrion-maskin' | 'lan' | 'laert' | 'forespørsel' | 'offentlig';
export interface LydBase { url: string; kilde: LydKilde; sjekket: boolean }

const KILDE_TEKST: Record<LydKilde, string> = {
  innstilling: 'satt i innstillingene',
  'lokal-adresse': 'SKJOLD_LOCAL_URL',
  'lyrion-maskin': 'samme maskin som Lyrion',
  lan: 'serverens adresse på hjemmenettet',
  laert: 'lokal adresse serveren har svart på',
  forespørsel: 'adressen appen brukte',
  offentlig: 'den offentlige adressen',
};
export const kildeTekst = (k: LydKilde) => KILDE_TEKST[k];

const ren = (u: string) => u.trim().replace(/\/+$/, '');

function vertAv(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^\[|\]$/g, '').toLowerCase();
  } catch {
    return null;
  }
}

/** 100.64.0.0/10: Tailscale og CGNAT. Lyrion på hjemmenettet når den sjelden. */
export function erTailscale(host: string): boolean {
  const m = /^100\.(\d+)\./.exec(host);
  return Boolean(m && Number(m[1]) >= 64 && Number(m[1]) <= 127);
}

/** Adresser på det lokale nettet: private IP-er, localhost, navn uten punktum og .local/.lan/.home/.internal. */
export function erLokal(host: string): boolean {
  const h = host.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.lan') || h.endsWith('.home') || h.endsWith('.internal') || h.endsWith('.home.arpa')) return true;
  if (isIP(h) === 4) {
    const [a, b] = h.split('.').map(Number) as [number, number];
    return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
  }
  if (isIP(h) === 6) return h === '::1' || /^f[cd]/.test(h) || /^fe[89ab]/.test(h);
  return !h.includes('.');
}

export interface Kandidater {
  /** Innstillingen streamBase («Adressen Lyrion henter musikk fra»). */
  streamBase?: string | null;
  /** KLANG_PUBLIC_URL eller Skjold-adressen. */
  publicUrl?: string;
  /** SKJOLD_LOCAL_URL. */
  lokale?: string[];
  /** IP-en Lyrion-serveren har (serverstatus → ip). */
  lyrionIp?: string | null;
  /** Porten serveren svarer på (4747). */
  port: number;
  /** Serverens LAN-adresser (lanUrls; tom i Docker). */
  lan?: string[];
  /** Adresser serveren har lært fra innlogginger. */
  laerte?: string[];
  /** Adressen appen brukte nå (protokoll og Host). */
  forespørsel?: string | null;
}

/** Kandidatene i rekkefølge. streamBase alene når den er satt. */
export function lydKandidater(k: Kandidater): { url: string; kilde: LydKilde }[] {
  if (k.streamBase && /^https?:\/\//i.test(k.streamBase)) return [{ url: ren(k.streamBase), kilde: 'innstilling' }];
  const ut: { url: string; kilde: LydKilde }[] = [];
  const legg = (url: string | null | undefined, kilde: LydKilde) => {
    if (!url || !/^https?:\/\//i.test(url)) return;
    const u = ren(url);
    if (!ut.some((x) => x.url === u)) ut.push({ url: u, kilde });
  };
  for (const u of k.lokale ?? []) legg(u, 'lokal-adresse');
  const ip = k.lyrionIp?.trim();
  if (ip && isIP(ip) && erLokal(ip) && !ip.startsWith('127.')) legg(`http://${isIP(ip) === 6 ? `[${ip}]` : ip}:${k.port}`, 'lyrion-maskin');
  for (const u of k.lan ?? []) legg(u, 'lan');
  for (const u of k.laerte ?? []) {
    const h = vertAv(u);
    if (h && erLokal(h)) legg(u, 'laert');
  }
  const fh = k.forespørsel ? vertAv(k.forespørsel) : null;
  if (fh && erLokal(fh) && fh !== 'localhost' && !fh.startsWith('127.')) legg(k.forespørsel, 'forespørsel');
  return ut;
}

/**
 * Velg basen: streamBase rett ut, ellers den første kandidaten serveren svarer på. Svarer ingen, den offentlige
 * adressen (eller appens adresse).
 */
export async function velgLydBase(k: Kandidater, svarer: (url: string) => Promise<boolean>): Promise<LydBase> {
  const liste = lydKandidater(k);
  if (liste[0]?.kilde === 'innstilling') return { ...liste[0], sjekket: false };
  const svar = await Promise.all(liste.map((c) => svarer(c.url).catch(() => false)));
  const i = svar.findIndex(Boolean);
  if (i >= 0) return { ...liste[i]!, sjekket: true };
  if (k.publicUrl) return { url: ren(k.publicUrl), kilde: 'offentlig', sjekket: false };
  if (liste[0]) return { ...liste[0], sjekket: false };
  return { url: ren(k.forespørsel ?? `http://127.0.0.1:${k.port}`), kilde: 'forespørsel', sjekket: false };
}

// ---------- testlyden («Test avspilling på enheten») ----------

/** En kort tone (WAV, 16 bit mono): Lyrion spiller den uten omkoding. */
export function testLyd(sek = 3, hz = 660, rate = 22050): Buffer {
  const n = Math.floor(sek * rate);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  const fade = rate * 0.05;
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / fade, (n - i) / fade);
    buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * 0.25 * env * 32767), 44 + i * 2);
  }
  return buf;
}
