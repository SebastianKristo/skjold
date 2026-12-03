/**
 * WireGuard-filen fra Proton VPN (eller en annen leverandør) for den innebygde VPN-utgangen i Direkte-TV
 * (docs/DIREKTE-TV.md § VPN-utgang med Proton VPN). Eieren limer inn eller laster opp hele `.conf`-filen i web.
 *
 * Her leses og sjekkes filen, og Skjold lager konfigen til wireproxy (WireGuard i brukerrom med en lokal HTTP-proxy,
 * se livetv/wgproc.ts). Bare de feltene wireproxy trenger, tas med: [Interface] PrivateKey, Address, DNS, MTU og
 * [Peer] PublicKey, PresharedKey, Endpoint, AllowedIPs, PersistentKeepalive. Resten (PostUp, Table osv.) ignoreres.
 *
 * PrivateKey og PresharedKey er hemmelige: de sendes aldri tilbake til nettleseren og står aldri i loggen.
 * Feilmeldingene her gjentar derfor aldri verdien til en nøkkel.
 */
import { isIP } from 'node:net';
import { badRequest } from '../util/misc.js';

export interface WgConf {
  privateKey: string;
  /** Adressene i tunnelen, f.eks. 10.2.0.2/32 (og en IPv6-adresse) */
  addresses: string[];
  dns: string[];
  mtu: number | null;
  publicKey: string;
  presharedKey: string | null;
  /** Vert og port slik de står i filen; IPv6 i klammer */
  endpointHost: string;
  endpointPort: number;
  allowedIPs: string[];
  keepalive: number | null;
  /** Servernavnet Proton skriver som kommentar i [Peer], f.eks. «DK#145» */
  server: string | null;
}

/** Det nettleseren får se: aldri PrivateKey eller PresharedKey, bare at de er satt. */
export interface WgView {
  server: string | null;
  endpoint: string;
  endpointHost: string;
  addresses: string[];
  dns: string[];
  publicKey: string;
  privateKeySet: boolean;
  presharedKeySet: boolean;
}

export const MAX_CONF_BYTES = 16 * 1024;
/** En WireGuard-nøkkel: 32 byte i base64 = 43 tegn og «=» */
const KEY_RE = /^[A-Za-z0-9+/]{43}=$/;
/** Alt som ser ut som en WireGuard-nøkkel, til å maskere logglinjer */
const ANY_KEY_RE = /[A-Za-z0-9+/]{43}=/g;
const HOST_RE = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/i;

export const validWgKey = (v: string) => KEY_RE.test(v) && Buffer.from(v, 'base64').length === 32;

/** Maskerer alt som ser ut som en nøkkel (og de oppgitte hemmelighetene) i en tekst, f.eks. en logglinje. */
export function scrubKeys(text: string, secrets: (string | null | undefined)[] = []): string {
  let out = text;
  for (const s of secrets) if (s && s.length >= 8) out = out.split(s).join('[skjult]');
  return out.replace(ANY_KEY_RE, '[nøkkel]');
}

/** IP-adresse med eller uten prefiks (10.2.0.2/32, 2a07:b944::2:2/128). `prefix` = om prefiks er påkrevd. */
function validCidr(v: string, prefix: 'valgfritt' | 'påkrevd'): boolean {
  const [ip, bits, ...rest] = v.split('/');
  if (rest.length || !ip) return false;
  const fam = isIP(ip);
  if (!fam) return false;
  if (bits === undefined) return prefix === 'valgfritt';
  if (!/^\d{1,3}$/.test(bits)) return false;
  return Number(bits) <= (fam === 4 ? 32 : 128);
}

const list = (v: string) => v.split(',').map((s) => s.trim()).filter(Boolean);

/** Endpoint = vert:port, med IPv6 i klammer: [2001:db8::1]:51820 */
export function parseEndpoint(v: string): { host: string; port: number } {
  const s = v.trim();
  let host: string;
  let port: string;
  const m = /^\[([^\]]+)\](?::(.*))?$/.exec(s);
  if (m) {
    host = m[1]!;
    if (m[2] === undefined) throw badRequest('Endpoint mangler port (f.eks. [2001:db8::1]:51820)');
    port = m[2];
    if (isIP(host) !== 6) throw badRequest('Endpoint har en ugyldig IPv6-adresse');
  } else {
    const i = s.lastIndexOf(':');
    if (i < 0) throw badRequest('Endpoint mangler port (f.eks. 192.0.2.10:51820)');
    host = s.slice(0, i);
    port = s.slice(i + 1);
    if (host.includes(':')) {
      if (isIP(s) === 6) throw badRequest('Endpoint mangler port, og en IPv6-adresse må stå i klammer (f.eks. [2001:db8::1]:51820)');
      throw badRequest('En IPv6-adresse i Endpoint må stå i klammer (f.eks. [2001:db8::1]:51820)');
    }
    if (!host) throw badRequest('Endpoint mangler vert (f.eks. 192.0.2.10:51820)');
    if (!isIP(host) && !HOST_RE.test(host)) throw badRequest('Endpoint har en ugyldig vert');
  }
  if (!port) throw badRequest('Endpoint mangler port (f.eks. 192.0.2.10:51820)');
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw badRequest('Endpoint har ugyldig port (1–65535)');
  return { host, port: Number(port) };
}

export const endpointText = (c: Pick<WgConf, 'endpointHost' | 'endpointPort'>) =>
  `${isIP(c.endpointHost) === 6 ? `[${c.endpointHost}]` : c.endpointHost}:${c.endpointPort}`;

type Section = { name: string; values: Map<string, string[]>; comments: string[] };

/**
 * Leser og sjekker en WireGuard-fil (wg-quick-formatet Proton bruker). Kaster en norsk 400-feil som sier hva som er galt.
 * Kommentarer (# og ;) er lov, også etter en verdi. Address, DNS og AllowedIPs kan ha flere verdier og stå flere ganger.
 */
export function parseWgConf(input: unknown): WgConf {
  if (typeof input !== 'string' || !input.trim()) throw badRequest('WireGuard-filen er tom. Lim inn hele .conf-filen fra Proton');
  if (Buffer.byteLength(input, 'utf8') > MAX_CONF_BYTES) throw badRequest('Filen er for stor til å være en WireGuard-fil (maks 16 kB)');
  const text = input.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  if (/^\s*(client|dev\s+tun|remote\s+\S+|<ca>|auth-user-pass)\b/m.test(text) && !/^\s*\[interface\]/im.test(text)) {
    throw badRequest('Dette ser ut som en OpenVPN-fil (.ovpn). Last ned WireGuard-konfigurasjonen hos Proton i stedet');
  }
  const sections: Section[] = [];
  let cur: Section | null = null;
  const lines = text.split('\n');
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n]!.trim();
    if (!line) continue;
    if (line.startsWith('#') || line.startsWith(';')) {
      cur?.comments.push(line.replace(/^[#;]+\s*/, ''));
      continue;
    }
    const h = /^\[([^\]]*)\]$/.exec(line);
    if (h) {
      cur = { name: h[1]!.trim().toLowerCase(), values: new Map(), comments: [] };
      sections.push(cur);
      continue;
    }
    const eq = line.indexOf('=');
    if (eq <= 0) throw badRequest(`Linje ${n + 1} er ikke på formen «Navn = verdi». Lim inn hele filen uten endringer`);
    if (!cur) throw badRequest(`Linje ${n + 1} står før [Interface]. Lim inn hele filen fra Proton`);
    const key = line.slice(0, eq).trim().toLowerCase();
    // Kommentar etter verdien (base64-nøkler har aldri # eller ;)
    const value = line.slice(eq + 1).replace(/\s+[#;].*$/, '').trim();
    cur.values.set(key, [...(cur.values.get(key) ?? []), value]);
  }
  const ifaces = sections.filter((s) => s.name === 'interface');
  const peers = sections.filter((s) => s.name === 'peer');
  if (!ifaces.length) throw badRequest('Filen mangler [Interface]. Er det WireGuard-filen fra Proton (Nedlastinger › WireGuard-konfigurasjon)?');
  if (ifaces.length > 1) throw badRequest('Filen har flere [Interface]-deler. Lim inn én WireGuard-fil');
  if (!peers.length) throw badRequest('Filen mangler [Peer] (serveren). Lim inn hele filen fra Proton');
  if (peers.length > 1) throw badRequest('Filen har flere [Peer]-deler. Skjold bruker én server per utgang: last ned én fil per server');
  const iface = ifaces[0]!;
  const peer = peers[0]!;
  const one = (s: Section, k: string) => {
    const v = s.values.get(k.toLowerCase());
    return v && v.length ? v[v.length - 1]! : '';
  };
  const many = (s: Section, k: string) => (s.values.get(k.toLowerCase()) ?? []).flatMap(list);

  const privateKey = one(iface, 'PrivateKey');
  if (!privateKey) throw badRequest('[Interface] mangler PrivateKey');
  if (!validWgKey(privateKey)) throw badRequest('PrivateKey er ikke en gyldig WireGuard-nøkkel (44 tegn base64)');

  const addresses = many(iface, 'Address');
  if (!addresses.length) throw badRequest('[Interface] mangler Address');
  for (const a of addresses) if (!validCidr(a, 'valgfritt')) throw badRequest(`Address «${a.slice(0, 60)}» er ikke en gyldig IP-adresse`);

  const dns = many(iface, 'DNS');
  for (const d of dns) if (!isIP(d)) throw badRequest(`DNS «${d.slice(0, 60)}» er ikke en IP-adresse`);

  let mtu: number | null = null;
  const mtuText = one(iface, 'MTU');
  if (mtuText) {
    if (!/^\d+$/.test(mtuText) || Number(mtuText) < 576 || Number(mtuText) > 9000) throw badRequest('MTU må være et tall mellom 576 og 9000');
    mtu = Number(mtuText);
  }

  const publicKey = one(peer, 'PublicKey');
  if (!publicKey) throw badRequest('[Peer] mangler PublicKey');
  if (!validWgKey(publicKey)) throw badRequest('PublicKey er ikke en gyldig WireGuard-nøkkel (44 tegn base64)');
  if (publicKey === privateKey) throw badRequest('PublicKey og PrivateKey er like. Lim inn filen uten endringer');

  const psk = one(peer, 'PresharedKey');
  if (psk && !validWgKey(psk)) throw badRequest('PresharedKey er ikke en gyldig WireGuard-nøkkel (44 tegn base64)');

  const endpoint = one(peer, 'Endpoint');
  if (!endpoint) throw badRequest('[Peer] mangler Endpoint (adressen til VPN-serveren)');
  const ep = parseEndpoint(endpoint);

  let allowedIPs = many(peer, 'AllowedIPs');
  for (const a of allowedIPs) if (!validCidr(a, 'påkrevd')) throw badRequest(`AllowedIPs «${a.slice(0, 60)}» er ikke gyldig (f.eks. 0.0.0.0/0)`);
  if (!allowedIPs.length) allowedIPs = ['0.0.0.0/0', '::/0'];

  let keepalive: number | null = null;
  const ka = one(peer, 'PersistentKeepalive');
  if (ka && ka.toLowerCase() !== 'off') {
    if (!/^\d+$/.test(ka) || Number(ka) > 65535) throw badRequest('PersistentKeepalive må være et tall (sekunder) eller off');
    keepalive = Number(ka) || null;
  }

  // Proton skriver servernavnet som en kommentar i [Peer], f.eks. «# DK#145»
  const server = peer.comments.map((c) => c.trim()).find((c) => /^[A-Z]{2}([-#][A-Z0-9-]*)*#?\d+$/i.test(c) && c.length <= 40) ?? null;

  return {
    privateKey,
    addresses,
    dns,
    mtu,
    publicKey,
    presharedKey: psk || null,
    endpointHost: ep.host,
    endpointPort: ep.port,
    allowedIPs,
    keepalive,
    server,
  };
}

export function wgView(c: WgConf): WgView {
  return {
    server: c.server,
    endpoint: endpointText(c),
    endpointHost: c.endpointHost,
    addresses: c.addresses,
    dns: c.dns,
    publicKey: c.publicKey,
    privateKeySet: !!c.privateKey,
    presharedKeySet: !!c.presharedKey,
  };
}

/**
 * Konfigen til wireproxy (formatet i README-en til wireproxy v1.1.3): [Interface] og [Peer] som i wg-quick, og en
 * [http]-del med en HTTP-proxy (bare CONNECT) på 127.0.0.1. Brukernavn og passord for proxyen lages per oppstart, så
 * bare Skjold bruker den. Ingen verdi starter med «$» (wireproxy leser det som en miljøvariabel).
 */
export function wireproxyConfig(c: WgConf, http: { port: number; username: string; password: string }): string {
  for (const v of [http.username, http.password]) if (!/^[A-Za-z0-9_-]{8,128}$/.test(v)) throw new Error('ugyldig brukernavn eller passord for den lokale proxyen');
  if (!Number.isInteger(http.port) || http.port < 1 || http.port > 65535) throw new Error('ugyldig port for den lokale proxyen');
  const lines = [
    '# Laget av Skjold Media (Direkte-TV › Utganger). Ikke rediger: filen skrives på nytt ved hver oppstart.',
    '[Interface]',
    `PrivateKey = ${c.privateKey}`,
    `Address = ${c.addresses.join(', ')}`,
    ...(c.dns.length ? [`DNS = ${c.dns.join(', ')}`] : []),
    ...(c.mtu ? [`MTU = ${c.mtu}`] : []),
    '',
    '[Peer]',
    `PublicKey = ${c.publicKey}`,
    ...(c.presharedKey ? [`PresharedKey = ${c.presharedKey}`] : []),
    `Endpoint = ${endpointText(c)}`,
    `AllowedIPs = ${c.allowedIPs.join(', ')}`,
    // Holder tunnelen åpen gjennom NAT når ingen ser på (Proton setter den ikke selv)
    `PersistentKeepalive = ${c.keepalive ?? 25}`,
    '',
    '[http]',
    `BindAddress = 127.0.0.1:${http.port}`,
    `Username = ${http.username}`,
    `Password = ${http.password}`,
    '',
  ];
  return lines.join('\n');
}
