/**
 * Finn Lyrion (LMS) selv når adressen ikke er satt i innstillingene (`lmsUrl`).
 *
 * Alle forsøkene går samtidig, med kort tidsavbrudd:
 *   1. kjente navn i Docker-stacken (install/compose/): lyrion, skjold-lyrion, lms på port 9000
 *   2. host.docker.internal:9000 (Lyrion på verten, f.eks. med network_mode: host)
 *   3. standard-gatewayen fra /proc/net/route:9000 (verten sett fra en container med bridge-nettverk)
 *   4. 127.0.0.1:9000 (samme maskin, eller Skjold Musikk med network_mode: host)
 *   5. Lyrions egen UDP-oppdagelse: kringkast «eIPAD\0NAME\0JSON\0» på port 3483 og les TLV-svaret
 *      (samme som pi/ensure_lyrion.sh og LyrionClient.discover i pi/ki_amp_daemon.py).
 * Hvert svar bekreftes med JSON-RPC-kallet `serverstatus`. Det første i rekkefølgen over som svarer, brukes.
 *
 * UDP-kringkasting når ikke ut av en Docker-container med bridge-nettverk. Da må gatewayen eller
 * host.docker.internal svare, ellers må Skjold Musikk kjøre med network_mode: host eller få adressen skrevet inn.
 */
import { createSocket as dgramCreateSocket } from 'node:dgram';
import { readFileSync } from 'node:fs';

type FetchLike = typeof fetch;

/** Containernavn for Lyrion i stackene (install/compose/docker-compose.yml bruker «lyrion»). */
export const LYRION_NAVN = ['lyrion', 'skjold-lyrion', 'lms'];
export const LYRION_PORT = 9000;
export const LYRION_UDP_PORT = 3483;

export interface FunnetLyrion {
  url: string;
  /** Hvordan den ble funnet: navn, host.docker.internal, gateway, lokal eller udp. */
  via: 'navn' | 'host.docker.internal' | 'gateway' | 'lokal' | 'udp' | 'innstilling' | 'finner' | 'enhet' | 'nettsok';
  name?: string;
  version?: string;
  /** Serverens UUID (serverstatus): samme server via flere adresser står bare én gang. */
  uuid?: string;
}

/** Svar på UDP-oppdagelsen: verten som svarte, JSON-porten og navnet på serveren. */
export interface UdpSvar { host: string; port: number; name?: string }

/** Liten del av dgram.Socket, så testene kan bruke en falsk. */
export interface UdpSocket {
  on(event: 'message', cb: (msg: Buffer, rinfo: { address: string; port: number }) => void): unknown;
  on(event: 'error', cb: (err: Error) => void): unknown;
  bind(cb?: () => void): unknown;
  setBroadcast(flag: boolean): void;
  send(msg: Buffer, port: number, address: string, cb?: (err: Error | null) => void): void;
  close(): void;
}

/**
 * Les TLV-svaret fra Lyrion: «E» og så felt med tagg (4 tegn), lengde (1 byte) og verdi.
 * NAME er servernavnet, JSON er porten til nettsiden og JSON-RPC.
 */
export function lesLyrionSvar(data: Buffer, standardPort = LYRION_PORT): { port: number; name?: string } | null {
  if (!data.length || data[0] !== 0x45 /* E */) return null;
  let i = 1;
  let port = standardPort;
  let name: string | undefined;
  while (i + 5 <= data.length) {
    const tag = data.subarray(i, i + 4).toString('latin1');
    const len = data[i + 4]!;
    const val = data.subarray(i + 5, i + 5 + len).toString('utf8');
    i += 5 + len;
    if (tag === 'JSON' && /^\d{1,5}$/.test(val)) port = Number(val);
    if (tag === 'NAME' && val) name = val;
  }
  return { port, name };
}

/** Kringkast Lyrions oppdagelse på UDP 3483 og samle svarene i `ms` millisekunder. */
export function udpFinnLyrion(ms = 1500, createSocket: () => UdpSocket = () => dgramCreateSocket({ type: 'udp4', reuseAddr: true })): Promise<UdpSvar[]> {
  return new Promise((resolve) => {
    const svar = new Map<string, UdpSvar>();
    let sock: UdpSocket | undefined;
    let ferdig = false;
    const slutt = () => {
      if (ferdig) return;
      ferdig = true;
      clearTimeout(t);
      try { sock?.close(); } catch { /* allerede lukket */ }
      resolve([...svar.values()]);
    };
    const t = setTimeout(slutt, ms);
    try {
      const so = createSocket();
      sock = so;
      so.on('error', slutt);
      so.on('message', (msg, rinfo) => {
        const s = lesLyrionSvar(msg);
        if (s) svar.set(`${rinfo.address}:${s.port}`, { host: rinfo.address, port: s.port, name: s.name });
      });
      so.bind(() => {
        try {
          so.setBroadcast(true);
          const send = () => {
            if (ferdig) return;
            try {
              so.send(Buffer.from('eIPAD\0NAME\0JSON\0', 'latin1'), LYRION_UDP_PORT, '255.255.255.255', (err) => { if (err) slutt(); });
            } catch { slutt(); }
          };
          send();
          if (ms >= 1000) setTimeout(send, 500).unref?.();
        } catch {
          slutt();
        }
      });
    } catch {
      slutt();
    }
  });
}

/**
 * Standard-gatewayen fra /proc/net/route (rad med Destination 00000000). Gatewayen står som hex med minst
 * signifikante byte først: «0100A8C0» → 192.168.0.1.
 */
export function standardGateway(route: string): string | null {
  for (const line of route.split('\n').slice(1)) {
    const f = line.trim().split(/\s+/);
    if (f.length < 3 || f[1] !== '00000000' || !/^[0-9A-Fa-f]{8}$/.test(f[2]!) || f[2] === '00000000') continue;
    const n = parseInt(f[2]!, 16);
    return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255].join('.');
  }
  return null;
}

const lesGateway = () => {
  try {
    return standardGateway(readFileSync('/proc/net/route', 'utf8'));
  } catch {
    return null; // ikke Linux
  }
};

/** Bekreft at adressen er en Lyrion: JSON-RPC `serverstatus`. Gir versjonen, eller null. */
export async function bekreftLyrion(url: string, fetchImpl: FetchLike, ms = 1500): Promise<{ version?: string; uuid?: string } | null> {
  try {
    const res = await fetchImpl(`${url.replace(/\/+$/, '')}/jsonrpc.js`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 1, method: 'slim.request', params: ['', ['serverstatus', '0', '0']] }),
      signal: AbortSignal.timeout(ms),
    });
    if (!res.ok) return null;
    const r = ((await res.json()) as { result?: Record<string, unknown> }).result;
    if (!r || typeof r !== 'object') return null;
    return { version: r.version !== undefined ? String(r.version) : undefined, ...(typeof r.uuid === 'string' && r.uuid ? { uuid: r.uuid } : {}) };
  } catch {
    return null;
  }
}

export interface FinnLyrionDeps {
  fetch?: FetchLike;
  /** UDP-oppdagelsen (byttes ut i tester). false = ikke bruk UDP. */
  udp?: ((ms: number) => Promise<UdpSvar[]>) | false;
  /** Standard-gatewayen (byttes ut i tester). */
  gateway?: () => string | null;
  /** Navn å prøve (standard LYRION_NAVN). */
  navn?: string[];
  /** Tidsavbrudd per forsøk i ms (standard 1500). */
  ms?: number;
}

/** Prøv alle stedene samtidig og gi den første i prioritert rekkefølge som svarer, eller null. */
export async function finnLyrion(deps: FinnLyrionDeps = {}): Promise<FunnetLyrion | null> {
  return (await finnAlleLyrion(deps))[0] ?? null;
}

/**
 * Finn alle Lyrion-servere: de samme stedene som finnLyrion, UDP-svarene og `ekstra` (Skjold-finner, Skjold-enhetene,
 * nettsøket, innstillingen). Hver bekreftes med `serverstatus`. Samme server (samme UUID, eller samme adresse) står
 * bare én gang, med den første veien i rekkefølgen.
 */
export async function finnAlleLyrion(deps: FinnLyrionDeps & { ekstra?: { url: string; via: FunnetLyrion['via']; name?: string }[]; bareEkstra?: boolean } = {}): Promise<FunnetLyrion[]> {
  const fetchImpl = deps.fetch ?? fetch;
  const ms = deps.ms ?? 1500;
  const kandidater: { url: string; via: FunnetLyrion['via']; name?: string }[] = [...(deps.ekstra ?? [])];
  if (!deps.bareEkstra) {
    kandidater.push(...(deps.navn ?? LYRION_NAVN).map((n) => ({ url: `http://${n}:${LYRION_PORT}`, via: 'navn' as const })));
    kandidater.push({ url: `http://host.docker.internal:${LYRION_PORT}`, via: 'host.docker.internal' });
    const gw = (deps.gateway ?? lesGateway)();
    if (gw) kandidater.push({ url: `http://${gw}:${LYRION_PORT}`, via: 'gateway' });
    kandidater.push({ url: `http://127.0.0.1:${LYRION_PORT}`, via: 'lokal' });
    const udp = deps.udp === false ? null : (deps.udp ?? ((t: number) => udpFinnLyrion(t)));
    if (udp) for (const s of await udp(ms).catch(() => [] as UdpSvar[])) kandidater.push({ url: `http://${s.host}:${s.port}`, via: 'udp', name: s.name });
  }
  const sett = new Set<string>();
  const unike = kandidater.filter((k) => { const n = k.url.replace(/\/+$/, '').toLowerCase(); if (sett.has(n)) return false; sett.add(n); return true; });
  const svar = await Promise.all(unike.map(async (k) => {
    const ok = await bekreftLyrion(k.url, fetchImpl, ms);
    return ok ? { ...k, url: k.url.replace(/\/+$/, ''), version: ok.version, ...(ok.uuid ? { uuid: ok.uuid } : {}) } as FunnetLyrion : null;
  }));
  return samleLyrion(svar.filter((x): x is FunnetLyrion => Boolean(x)));
}

/** Samme server (samme UUID eller adresse) bare én gang; den første vinner, men får navnet fra de andre. */
export function samleLyrion(liste: FunnetLyrion[]): FunnetLyrion[] {
  const ut: FunnetLyrion[] = [];
  for (const s of liste) {
    const før = ut.find((x) => (s.uuid && x.uuid === s.uuid) || x.url.toLowerCase() === s.url.toLowerCase());
    if (før) { if (!før.name && s.name) før.name = s.name; continue; }
    ut.push({ ...s });
  }
  return ut;
}

/** Feilteksten når ingen Lyrion ble funnet (vises i appen). */
export const IKKE_FUNNET =
  'Fant ingen Lyrion på nettet. Kjører Skjold Musikk i Docker med bridge-nettverk, når ikke søket (UDP-kringkasting) ut: ' +
  'bruk network_mode: host, eller skriv inn adressen til Lyrion (f.eks. http://192.168.1.20:9000) under Utganger i innstillingene.';
