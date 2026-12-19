/**
 * SSDP: finn DLNA/UPnP-spillere (MediaRenderer) på hjemmenettet.
 *
 * To veier, begge på multicast-adressen 239.255.255.250:1900:
 *   - Søk (M-SEARCH): vi spør, og spillerne svarer med adressen til beskrivelsen sin (LOCATION).
 *   - Lytting (NOTIFY): spillerne sier selv fra når de kommer (ssdp:alive) og går (ssdp:byebye).
 *
 * Multicast når ikke ut av en Docker-container med bridge-nettverk. Da finner Skjold-finner (host-nettverk),
 * Skjold-enhetene eller TCP-søket i nettsok.ts spillerne i stedet (se docs/finner.md).
 */
import { createSocket } from 'node:dgram';

export const SSDP_ADR = '239.255.255.250';
export const SSDP_PORT = 1900;
export const RENDERER_ST = 'urn:schemas-upnp-org:device:MediaRenderer:1';

export interface SsdpTreff {
  location: string;
  usn?: string;
  st?: string;
  server?: string;
  /** ssdp:byebye: spilleren er borte. */
  borte?: boolean;
}

/** Liten del av dgram.Socket, så testene kan bruke en falsk. */
export interface SsdpSocket {
  on(event: 'message', cb: (msg: Buffer, rinfo: { address: string; port: number }) => void): unknown;
  on(event: 'error', cb: (err: Error) => void): unknown;
  bind(opts: { port?: number; address?: string; exclusive?: boolean }, cb?: () => void): unknown;
  send(msg: Buffer, port: number, address: string, cb?: (err: Error | null) => void): void;
  addMembership?(adr: string, grensesnitt?: string): void;
  setMulticastInterface?(grensesnitt: string): void;
  setMulticastTTL?(ttl: number): void;
  close(): void;
}

/** Spørsmålet vi sender: «hvem er MediaRenderer?» */
export function mSearch(st = RENDERER_ST, mx = 2): Buffer {
  return Buffer.from(
    ['M-SEARCH * HTTP/1.1', `HOST: ${SSDP_ADR}:${SSDP_PORT}`, 'MAN: "ssdp:discover"', `MX: ${mx}`, `ST: ${st}`, 'USER-AGENT: Skjold/1.0 UPnP/1.1 SkjoldMusikk/1.0', '', ''].join('\r\n'),
    'latin1',
  );
}

/** Er dette en spiller (MediaRenderer eller noe med AVTransport)? */
export const erRendererType = (t?: string) => Boolean(t && /urn:schemas-upnp-org:(device:MediaRenderer|service:AVTransport):\d/i.test(t));

/**
 * Les et SSDP-svar eller en NOTIFY. Gir null når det ikke gjelder en spiller (f.eks. en ruter eller en mediaserver),
 * eller når LOCATION mangler eller ikke er http.
 */
export function lesSsdp(tekst: string): SsdpTreff | null {
  const linjer = tekst.split(/\r?\n/);
  const første = linjer[0] ?? '';
  const svar = /^HTTP\/1\.\d\s+200/i.test(første);
  const notify = /^NOTIFY\s+\*/i.test(første);
  if (!svar && !notify) return null;
  const h: Record<string, string> = {};
  for (const l of linjer.slice(1)) {
    const i = l.indexOf(':');
    if (i > 0) h[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim();
  }
  const type = svar ? h.st : h.nt;
  if (!erRendererType(type)) return null;
  const borte = notify && /ssdp:byebye/i.test(h.nts ?? '');
  const location = h.location ?? '';
  if (!borte && !/^https?:\/\//i.test(location)) return null;
  return { location, usn: h.usn, st: type, server: h.server, ...(borte ? { borte: true } : {}) };
}

export interface SokValg {
  /** Hvor lenge vi venter på svar (ms). */
  ms?: number;
  /** IPv4-adressen til nettverkskortet multicast skal gå ut på (KLANG_DLNA_GRENSESNITT). */
  grensesnitt?: string;
  lagSocket?: () => SsdpSocket;
}

/** Send M-SEARCH (to ganger, UDP kan forsvinne) og samle svarene. */
export function ssdpSok(valg: SokValg = {}): Promise<SsdpTreff[]> {
  const ms = valg.ms ?? 2500;
  return new Promise((resolve) => {
    const funn = new Map<string, SsdpTreff>();
    let sock: SsdpSocket | undefined;
    let ferdig = false;
    const slutt = () => {
      if (ferdig) return;
      ferdig = true;
      clearTimeout(t);
      try { sock?.close(); } catch { /* lukket */ }
      resolve([...funn.values()]);
    };
    const t = setTimeout(slutt, ms);
    try {
      const so = (valg.lagSocket ?? (() => createSocket({ type: 'udp4', reuseAddr: true }) as unknown as SsdpSocket))();
      sock = so;
      so.on('error', slutt);
      so.on('message', (msg) => {
        const r = lesSsdp(msg.toString('latin1'));
        if (r && !r.borte) funn.set(r.location, r);
      });
      so.bind({ port: 0, ...(valg.grensesnitt ? { address: valg.grensesnitt } : {}) }, () => {
        try {
          if (valg.grensesnitt) so.setMulticastInterface?.(valg.grensesnitt);
          so.setMulticastTTL?.(2);
          const send = () => {
            for (const st of [RENDERER_ST, 'urn:schemas-upnp-org:service:AVTransport:1', 'urn:schemas-upnp-org:device:MediaRenderer:2', 'urn:schemas-upnp-org:service:AVTransport:2']) so.send(mSearch(st), SSDP_PORT, SSDP_ADR, () => undefined);
          };
          send();
          setTimeout(() => { if (!ferdig) send(); }, Math.min(600, ms / 3)).unref?.();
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
 * Lytt på NOTIFY (spillere som kommer og går). Binder port 1900 med reuseAddr, så den kan dele porten med andre
 * (f.eks. Plex eller Jellyfin på samme maskin). Går det ikke (porten er tatt, eller ingen multicast), skjer ingenting.
 */
export function ssdpLytt(cb: (t: SsdpTreff) => void, valg: { grensesnitt?: string; lagSocket?: () => SsdpSocket } = {}): () => void {
  let sock: SsdpSocket | undefined;
  try {
    const so = (valg.lagSocket ?? (() => createSocket({ type: 'udp4', reuseAddr: true }) as unknown as SsdpSocket))();
    sock = so;
    so.on('error', () => { try { so.close(); } catch { /* lukket */ } });
    so.on('message', (msg) => {
      const r = lesSsdp(msg.toString('latin1'));
      if (r) cb(r);
    });
    so.bind({ port: SSDP_PORT, exclusive: false }, () => {
      try { so.addMembership?.(SSDP_ADR, valg.grensesnitt); } catch { /* ingen multicast her */ }
    });
  } catch {
    sock = undefined;
  }
  return () => { try { sock?.close(); } catch { /* lukket */ } };
}
