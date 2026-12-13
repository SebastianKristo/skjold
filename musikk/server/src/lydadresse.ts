/**
 * Adressen Lyrion henter lyden fra (basen i /api/stream/<id>?t=<lydtoken>).
 *
 * Lyrion står nesten alltid på hjemmenettet. Før fikk den den offentlige adressen (KLANG_PUBLIC_URL eller
 * Skjold-adressen bak Cloudflare). Den når Lyrion ofte ikke: hårnålsruting i ruteren, Cloudflare som stopper
 * Lyrion, eller en reserve i klyngen som svarer 503 («bytter server»). Da hopper Lyrion videre gjennom hele køen.
 *
 * Nå velges adressen slik:
 *   1. «Adressen Lyrion henter musikk fra» (streamBase) når admin har satt en adresse på hjemmenettet. En offentlig
 *      adresse (eller https på et offentlig navn) brukes aldri blindt: den prøves etter de lokale.
 *   2. Adressen Lyrion selv har hentet lyd fra (bekreftet med testlyden, se provMedLyrion i app.ts).
 *   3. Serverens adresse på det lokale nettet: SKJOLD_LOCAL_URL, adressen på samme maskin som Lyrion (Lyrions IP og
 *      vertsporten), serverens LAN-IP, containernavnet og containerens IP (når Lyrion står i samme Docker-nett eller på
 *      verten), lærte lokale adresser og adressen appen brukte (hvis den er lokal).
 *      Hver kandidat sjekkes: serveren spør seg selv på adressen (egenAdresse.ts). Den første som svarer, brukes.
 *   4. Svarer ingen lokal adresse (f.eks. når en hytte i klyngen leder): den offentlige adressen, ellers appens.
 *
 * Selvsjekken går fra containeren. Den kan svare ja der Lyrion ikke kommer fram (containernavn Lyrion ikke kjenner),
 * og nei der Lyrion kommer fram (hårnålsruting). Derfor er testlyden det endelige beviset.
 */
import { isIP } from 'node:net';

export type LydKilde =
  | 'innstilling' | 'bekreftet' | 'lokal-adresse' | 'lyrion-maskin' | 'lan' | 'docker-nett' | 'container-ip' | 'vert'
  | 'laert' | 'forespørsel' | 'annen-innstilling' | 'innstilling-offentlig' | 'offentlig';
export interface Prøvd { url: string; kilde: LydKilde; ok: boolean; grunn?: string }
export interface LydBase { url: string; kilde: LydKilde; sjekket: boolean; prøvd?: Prøvd[] }

const KILDE_TEKST: Record<LydKilde, string> = {
  innstilling: 'satt i innstillingene',
  bekreftet: 'Lyrion har hentet lyd herfra',
  'lokal-adresse': 'SKJOLD_LOCAL_URL',
  'lyrion-maskin': 'samme maskin som Lyrion',
  lan: 'serverens adresse på hjemmenettet',
  'docker-nett': 'containernavnet i Docker-nettet',
  'container-ip': 'containerens adresse, sett fra verten',
  vert: 'samme maskin som Lyrion (localhost)',
  laert: 'lokal adresse serveren har svart på',
  forespørsel: 'adressen appen brukte',
  'annen-innstilling': 'satt i det andre feltet',
  'innstilling-offentlig': 'satt i innstillingene (offentlig adresse)',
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

/** Er adressen (en hel URL) på det lokale nettet? Tailscale regnes som lokalt her (admin har valgt det selv). */
export function erLokalAdresse(url: string): boolean {
  const h = vertAv(url);
  return Boolean(h && (erLokal(h) || erTailscale(h)));
}

/** Docker sine egne nett (172.16.0.0/12). Lyrion med en slik IP står i et Docker-nett. */
const erDockerNett = (ip: string) => /^172\.(1[6-9]|2\d|3[01])\./.test(ip);

export interface Kandidater {
  /** Innstillingen streamBase («Adressen Lyrion henter musikk fra»). */
  streamBase?: string | null;
  /** Adressen Lyrion har hentet testlyden fra (lagret av provMedLyrion). */
  bekreftet?: string | null;
  /** KLANG_PUBLIC_URL eller Skjold-adressen. */
  publicUrl?: string;
  /** SKJOLD_LOCAL_URL. */
  lokale?: string[];
  /** Det andre feltet (Lyrion eller Skjold-enhetene): samme server, en god kandidat, men overstyrer ikke. */
  annen?: string | null;
  /** IP-en Lyrion-serveren har (serverstatus → ip, ellers vertsnavnet i Lyrion-adressen). */
  lyrionIp?: string | null;
  /** Vertsnavnet i adressen serveren bruker til Lyrion (f.eks. «lyrion» eller «host.docker.internal»). */
  lyrionVert?: string | null;
  /** Porten serveren svarer på inne i containeren (4747). */
  port: number;
  /** Porten på verten (KLANG_HOST_PORT, eller porten i SKJOLD_LOCAL_URL). Standard: port. */
  vertsport?: number;
  /** Serverens LAN-adresser (lanUrls; tom i Docker). */
  lan?: string[];
  /** Kjører i Docker: containernavnene (hostname og navnene i stackene). */
  dockerNavn?: string[];
  /** Containerens egne IP-er i Docker-nettet (172.16–31.x). */
  containerIp?: string[];
  /** Adresser serveren har lært fra innlogginger. */
  laerte?: string[];
  /** Adressen appen brukte nå (protokoll og Host). */
  forespørsel?: string | null;
}

/** Hvor Lyrion står, ut fra adressen og IP-en. */
export function lyrionPlass(k: Pick<Kandidater, 'lyrionIp' | 'lyrionVert'>): 'docker-nett' | 'vert' | 'annen' {
  const v = (k.lyrionVert ?? '').toLowerCase();
  const ip = (k.lyrionIp ?? '').trim();
  // Et navn uten punktum (lyrion, lms): Docker sitt DNS, altså samme nett. Men 172.x.0.1 (gatewayen) er verten.
  if (v && !isIP(v) && !v.includes('.') && v !== 'localhost') return 'docker-nett';
  if (v === 'host.docker.internal' || v === 'localhost' || v.startsWith('127.') || /^172\.(1[6-9]|2\d|3[01])\.\d+\.1$/.test(v)) return 'vert';
  if (erDockerNett(ip) && !/\.1$/.test(ip)) return 'docker-nett';
  return 'annen';
}

/** Kandidatene i rekkefølge. En lokal streamBase alene når den er satt. */
export function lydKandidater(k: Kandidater): { url: string; kilde: LydKilde }[] {
  const sb = k.streamBase && /^https?:\/\//i.test(k.streamBase) ? ren(k.streamBase) : null;
  if (sb && erLokalAdresse(sb)) return [{ url: sb, kilde: 'innstilling' }];
  const ut: { url: string; kilde: LydKilde }[] = [];
  const legg = (url: string | null | undefined, kilde: LydKilde) => {
    if (!url || !/^https?:\/\//i.test(url)) return;
    const u = ren(url);
    if (!ut.some((x) => x.url === u)) ut.push({ url: u, kilde });
  };
  const vp = k.vertsport ?? k.port;
  if (k.bekreftet) legg(k.bekreftet, 'bekreftet');
  for (const u of k.lokale ?? []) legg(u, 'lokal-adresse');
  if (k.annen && erLokalAdresse(k.annen)) legg(k.annen, 'annen-innstilling');
  const ip = k.lyrionIp?.trim();
  const plass = lyrionPlass(k);
  // Lyrion i et Docker-nett har en 172.x-adresse: der står ikke vi (vertsporten gjelder verten, ikke den).
  if (ip && isIP(ip) && erLokal(ip) && !ip.startsWith('127.') && !(erDockerNett(ip) && plass === 'docker-nett')) {
    legg(`http://${isIP(ip) === 6 ? `[${ip}]` : ip}:${vp}`, 'lyrion-maskin');
  }
  for (const u of k.lan ?? []) legg(u, 'lan');
  if (plass === 'docker-nett') for (const n of k.dockerNavn ?? []) legg(`http://${n}:${k.port}`, 'docker-nett');
  if (plass === 'vert') {
    for (const c of k.containerIp ?? []) legg(`http://${c}:${k.port}`, 'container-ip');
    legg(`http://127.0.0.1:${vp}`, 'vert');
  }
  for (const u of k.laerte ?? []) {
    const h = vertAv(u);
    if (h && erLokal(h)) legg(u, 'laert');
  }
  const fh = k.forespørsel ? vertAv(k.forespørsel) : null;
  if (fh && erLokal(fh) && fh !== 'localhost' && !fh.startsWith('127.')) legg(k.forespørsel, 'forespørsel');
  if (sb) legg(sb, 'innstilling-offentlig');
  return ut;
}

/** Alle adressene som kan prøves med Lyrion: kandidatene, så den offentlige til slutt. */
export function alleKandidater(k: Kandidater): { url: string; kilde: LydKilde }[] {
  const ut = lydKandidater({ ...k, streamBase: k.streamBase && erLokalAdresse(k.streamBase) ? null : k.streamBase });
  if (k.streamBase && erLokalAdresse(k.streamBase) && !ut.some((x) => x.url === ren(k.streamBase!))) ut.unshift({ url: ren(k.streamBase), kilde: 'innstilling' });
  if (k.publicUrl && !ut.some((x) => x.url === ren(k.publicUrl!))) ut.push({ url: ren(k.publicUrl), kilde: 'offentlig' });
  return ut;
}

export type Svarer = (url: string) => Promise<boolean | { ok: boolean; grunn?: string }>;

/**
 * Velg basen: en lokal streamBase rett ut, ellers den første kandidaten serveren svarer på. Svarer ingen, den
 * offentlige adressen (eller appens adresse). `prøvd` sier hva som ble prøvd og hvorfor hver feilet.
 */
export async function velgLydBase(k: Kandidater, svarer: Svarer): Promise<LydBase> {
  const liste = lydKandidater(k);
  if (liste[0]?.kilde === 'innstilling') return { ...liste[0], sjekket: false };
  // Den Lyrion selv har hentet fra, trenger ingen selvsjekk (den kan feile på hårnålsruting i containeren).
  if (liste[0]?.kilde === 'bekreftet') return { ...liste[0], sjekket: true, prøvd: [{ ...liste[0], ok: true }] };
  const svar = await Promise.all(liste.map(async (c): Promise<Prøvd> => {
    const r = await svarer(c.url).catch((e: Error) => ({ ok: false, grunn: e.message }));
    return typeof r === 'boolean' ? { ...c, ok: r, ...(r ? {} : { grunn: 'serveren svarte ikke på adressen' }) } : { ...c, ...r };
  }));
  const prøvd = svar.map((p) => (p.ok || p.grunn ? p : { ...p, grunn: 'serveren svarte ikke på adressen' }));
  const i = prøvd.findIndex((p) => p.ok);
  if (i >= 0) return { url: liste[i]!.url, kilde: liste[i]!.kilde, sjekket: true, prøvd };
  // Ingen svarte: det admin har skrevet inn (offentlig adresse her, eller det andre feltet), ellers den offentlige
  // adressen, ellers den første.
  const egen = liste.find((c) => c.kilde === 'innstilling-offentlig') ?? liste.find((c) => c.kilde === 'annen-innstilling');
  if (egen) return { ...egen, sjekket: false, prøvd };
  if (k.publicUrl) return { url: ren(k.publicUrl), kilde: 'offentlig', sjekket: false, prøvd };
  if (liste[0]) return { ...liste[0], sjekket: false, prøvd };
  return { url: ren(k.forespørsel ?? `http://127.0.0.1:${k.port}`), kilde: 'forespørsel', sjekket: false, prøvd };
}

/** «http://… (kilde): grunn», én per linje, til feilmeldingen. */
export function prøvdTekst(prøvd: Prøvd[] | undefined): string[] {
  return (prøvd ?? []).filter((p) => !p.ok).map((p) => `${p.url} (${kildeTekst(p.kilde)}): ${p.grunn ?? 'svarte ikke'}`);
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
