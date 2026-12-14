/**
 * «Søk etter spillere» når Skjold Musikk står i Docker med bridge-nettverk (multicast og kringkasting når ikke ut).
 * Tre veier, i denne rekkefølgen (se docs/finner.md):
 *
 *   1. Skjold-finner: en liten hjelpecontainer med host-nettverk som gjør SSDP- og Lyrion-søket og gir funnene
 *      hit over HTTP (GET /api/funn). Kobles med en nøkkel serveren lager selv (POST /api/koble, bare første gang).
 *   2. Skjold-enhetene som speidere: de står på hjemmenettet uten Docker. GET http://<enhet>:8765/api/finn gir det
 *      samme svaret (kontrakten i docs/finner.md). Enheter uten endepunktet svarer 404 og hoppes over.
 *   3. Nettsøk: TCP mot vanlige UPnP-porter og Lyrion (9000) i hjemmenettets /24. Sakte med vilje (få samtidige,
 *      korte tidsavbrudd), bare private nett, og bare ved oppstart og når du trykker «Søk etter spillere».
 */
import { Socket } from 'node:net';
import { readFileSync } from 'node:fs';
import { erLokal } from './lydadresse.js';
import { standardGateway } from './lyrionFinn.js';

type FetchLike = typeof fetch;

/** Det en finner (Skjold-finner eller en Skjold-enhet) svarer. */
export interface Funn {
  dlna: { location: string; usn?: string; server?: string }[];
  lyrion: { url: string; name?: string }[];
}

const privatIp = (h: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(h) && erLokal(h) && !h.startsWith('127.');
const privatUrl = (u: unknown): u is string => {
  if (typeof u !== 'string' || !/^https?:\/\//i.test(u) || u.length > 500) return false;
  try { return privatIp(new URL(u).hostname); } catch { return false; }
};

/** Rens svaret fra en finner: bare http-adresser på private IP-er (aldri ut på nettet), høyst 200 av hver. */
export function rensFunn(v: unknown): Funn {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const dlna = (Array.isArray(o.dlna) ? o.dlna : []).filter((d): d is Record<string, unknown> => Boolean(d) && typeof d === 'object')
    .filter((d) => privatUrl(d.location)).slice(0, 200)
    .map((d) => ({ location: String(d.location), ...(typeof d.usn === 'string' ? { usn: d.usn.slice(0, 200) } : {}), ...(typeof d.server === 'string' ? { server: d.server.slice(0, 200) } : {}) }));
  const lyrion = (Array.isArray(o.lyrion) ? o.lyrion : []).filter((d): d is Record<string, unknown> => Boolean(d) && typeof d === 'object')
    .filter((d) => privatUrl(d.url)).slice(0, 50)
    .map((d) => ({ url: String(d.url).replace(/\/+$/, ''), ...(typeof d.name === 'string' ? { name: d.name.slice(0, 100) } : {}) }));
  return { dlna, lyrion };
}

// ---------- 1. Skjold-finner ----------

export const FINNER_PORT = 4849;

export interface FinnerValg {
  /** SKJOLD_FINNER_URL. Tom: prøv gatewayen, host.docker.internal, skjold-finner og 127.0.0.1. */
  url?: string;
  gateway?: () => string | null;
  /** Nøkkelen serveren har laget (lagres i databasen). */
  nokkel: () => string;
  fetch?: FetchLike;
  ms?: number;
}

export interface FinnerStatus { url: string | null; koblet: boolean; feil?: string; tid?: string }

/** Snakker med Skjold-finner. Husker adressen som svarte. */
export class FinnerKlient {
  private funnetUrl: string | null = null;
  private sistLett = 0;
  status: FinnerStatus = { url: null, koblet: false };
  private f: FetchLike;
  constructor(private valg: FinnerValg) {
    this.f = valg.fetch ?? fetch;
  }

  private kandidater(): string[] {
    if (this.valg.url) return [this.valg.url.replace(/\/+$/, '')];
    const gw = (this.valg.gateway ?? lesGateway)();
    return [...new Set([gw && `http://${gw}:${FINNER_PORT}`, `http://host.docker.internal:${FINNER_PORT}`, `http://skjold-finner:${FINNER_PORT}`, `http://127.0.0.1:${FINNER_PORT}`].filter(Boolean) as string[])];
  }

  private async info(url: string): Promise<{ koblet: boolean } | null> {
    try {
      const r = await this.f(`${url}/api/finner`, { signal: AbortSignal.timeout(this.valg.ms ?? 1500) });
      if (!r.ok) return null;
      const j = (await r.json()) as { tjeneste?: string; koblet?: boolean };
      return j?.tjeneste === 'skjold-finner' ? { koblet: Boolean(j.koblet) } : null;
    } catch {
      return null;
    }
  }

  /** Finn Skjold-finner (hvert femte minutt når den ikke er funnet) og koble til første gang. */
  private async finn(): Promise<string | null> {
    if (this.funnetUrl) return this.funnetUrl;
    if (Date.now() - this.sistLett < 5 * 60_000) return null;
    this.sistLett = Date.now();
    for (const url of this.kandidater()) {
      const i = await this.info(url);
      if (!i) continue;
      if (!i.koblet) {
        // Første gang: gi den nøkkelen vår. Den tar imot bare én (til den nullstilles).
        const r = await this.f(`${url}/api/koble`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nokkel: this.valg.nokkel() }), signal: AbortSignal.timeout(3000) }).catch(() => null);
        if (!r?.ok) { this.status = { url, koblet: false, feil: 'Skjold-finner tok ikke imot nøkkelen (koblet til en annen server?). Nullstill den ved å slette nøkkelfila i data-mappa til skjold-finner.' }; continue; }
      }
      this.funnetUrl = url;
      return url;
    }
    if (!this.status.url) this.status = { url: null, koblet: false, feil: 'Fant ikke Skjold-finner (valgfri hjelpecontainer med host-nettverk).' };
    return null;
  }

  /** Funnene til Skjold-finner. `sokNa`: be den søke på nytt først. Null når den ikke finnes. */
  async funn(sokNa = false): Promise<Funn | null> {
    const url = await this.finn();
    if (!url) return null;
    const auth = { authorization: `Bearer ${this.valg.nokkel()}` };
    try {
      if (sokNa) await this.f(`${url}/api/sok`, { method: 'POST', headers: auth, signal: AbortSignal.timeout(8000) }).catch(() => undefined);
      const r = await this.f(`${url}/api/funn`, { headers: auth, signal: AbortSignal.timeout(this.valg.ms ?? 3000) });
      if (r.status === 401) {
        this.status = { url, koblet: false, feil: 'Skjold-finner er koblet til en annen nøkkel. Slett nøkkelfila i data-mappa til skjold-finner og start den på nytt.' };
        this.funnetUrl = null;
        return null;
      }
      if (!r.ok) throw new Error(`svarte ${r.status}`);
      const j = (await r.json()) as Record<string, unknown>;
      this.status = { url, koblet: true, ...(typeof j.tid === 'string' ? { tid: j.tid } : {}) };
      return rensFunn(j);
    } catch (err) {
      this.status = { url, koblet: false, feil: `Skjold-finner svarer ikke: ${(err as Error).message}` };
      this.funnetUrl = null;
      this.sistLett = 0;
      return null;
    }
  }
}

// ---------- 2. Skjold-enhetene som speidere ----------

/** Spør Skjold-enhetene (GET /api/finn). De som ikke har endepunktet (404), hoppes over. */
export async function fraEnheter(baser: string[], fetchImpl: FetchLike = fetch, ms = 4000): Promise<Funn> {
  const svar = await Promise.all([...new Set(baser)].slice(0, 20).map(async (b) => {
    try {
      const r = await fetchImpl(`${b.replace(/\/+$/, '')}/api/finn?typer=dlna,lyrion`, { signal: AbortSignal.timeout(ms) });
      return r.ok ? rensFunn(await r.json()) : null;
    } catch {
      return null;
    }
  }));
  return { dlna: svar.flatMap((s) => s?.dlna ?? []), lyrion: svar.flatMap((s) => s?.lyrion ?? []) };
}

// ---------- 3. nettsøk (TCP) ----------

/** Vanlige porter og stier for DLNA-spillernes beskrivelse. Første sti som gir en beskrivelse, vinner. */
export const UPNP_PORTER: { port: number; stier: string[] }[] = [
  { port: 1400, stier: ['/xml/device_description.xml'] }, // Sonos
  { port: 49152, stier: ['/description.xml', '/rootDesc.xml', '/MediaRenderer/desc.xml'] }, // WiiM/Linkplay, gmrender, Yamaha
  { port: 49153, stier: ['/description.xml', '/MediaRenderer/desc.xml'] },
  { port: 49154, stier: ['/MediaRenderer/desc.xml', '/description.xml'] }, // Yamaha MusicCast
  { port: 49494, stier: ['/description.xml'] }, // gmrender-resurrect
  { port: 9197, stier: ['/dmr'] }, // Samsung TV
  { port: 52323, stier: ['/dmr.xml'] }, // Sony
  { port: 55000, stier: ['/dmr.xml', '/nrc/ddd.xml'] }, // Panasonic
  { port: 60006, stier: ['/upnp/desc/aios_device/aios_device.xml'] }, // Denon/Marantz HEOS
  { port: 8200, stier: ['/rootDesc.xml'] },
];
export const LYRION_TCP_PORT = 9000;

/** «192.168.1.20» → «192.168.1». Bare private nett (10/8, 172.16/12, 192.168/16), aldri Docker-nettet 172.17.x. */
export function nettAv(ip: string): string | null {
  if (!privatIp(ip)) return null;
  const [a, b, c] = ip.split('.').map(Number) as [number, number, number];
  // Docker sitt standardnett (og de neste): ikke hjemmenettet.
  if (a === 172 && b >= 17 && b <= 31) return null;
  return `${a}.${b}.${c}`;
}

/** Nettene å søke i, fra adressene vi kjenner (SKJOLD_LOCAL_URL, VERT_IP, Lyrion, Skjold-enhetene). Høyst fire. */
export function nettFra(adresser: (string | null | undefined)[]): string[] {
  const ut = new Set<string>();
  for (const a of adresser) {
    if (!a) continue;
    let h = a.trim();
    try { if (/^https?:\/\//i.test(h)) h = new URL(h).hostname; } catch { continue; }
    const n = nettAv(h.split(':')[0]!);
    if (n) ut.add(n);
  }
  return [...ut].slice(0, 4);
}

/** Er porten åpen? (TCP-tilkobling med kort tidsavbrudd.) */
export function tcpApen(host: string, port: number, ms = 350): Promise<boolean> {
  return new Promise((resolve) => {
    const s = new Socket();
    let ferdig = false;
    const slutt = (ok: boolean) => { if (ferdig) return; ferdig = true; s.destroy(); resolve(ok); };
    s.setTimeout(ms, () => slutt(false));
    s.once('connect', () => slutt(true));
    s.once('error', () => slutt(false));
    s.connect(port, host);
  });
}

export interface NettsokValg {
  nett: string[];
  fetch?: FetchLike;
  /** Byttes ut i tester. */
  apen?: (host: string, port: number) => Promise<boolean>;
  samtidig?: number;
  /** Er dette en Lyrion? (serverstatus) */
  erLyrion?: (url: string) => Promise<boolean>;
}

/** Let i nettene etter DLNA-spillere og Lyrion. Høyst `samtidig` forsøk om gangen (standard 24). */
export async function nettsok(v: NettsokValg): Promise<Funn> {
  const f = v.fetch ?? fetch;
  const apen = v.apen ?? ((h: string, p: number) => tcpApen(h, p));
  const jobber: (() => Promise<void>)[] = [];
  const funn: Funn = { dlna: [], lyrion: [] };
  for (const n of v.nett) {
    for (let i = 1; i < 255; i++) {
      const host = `${n}.${i}`;
      for (const p of UPNP_PORTER) {
        jobber.push(async () => {
          if (!(await apen(host, p.port))) return;
          for (const sti of p.stier) {
            const location = `http://${host}:${p.port}${sti}`;
            try {
              const r = await f(location, { signal: AbortSignal.timeout(2000) });
              const t = r.ok ? await r.text() : '';
              if (/urn:schemas-upnp-org:service:AVTransport/i.test(t)) { funn.dlna.push({ location }); return; }
            } catch { /* neste sti */ }
          }
        });
      }
      jobber.push(async () => {
        if (!(await apen(host, LYRION_TCP_PORT))) return;
        const url = `http://${host}:${LYRION_TCP_PORT}`;
        if (v.erLyrion && await v.erLyrion(url).catch(() => false)) funn.lyrion.push({ url });
      });
    }
  }
  const n = Math.max(1, v.samtidig ?? 24);
  let neste = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (neste < jobber.length) {
      const j = jobber[neste++]!;
      await j().catch(() => undefined);
    }
  }));
  return funn;
}

/** Standard-gatewayen (verten sett fra en container med bridge-nettverk). */
function lesGateway(): string | null {
  try { return standardGateway(readFileSync('/proc/net/route', 'utf8')); } catch { return null; }
}
