/**
 * DLNA/UPnP-spillere som utganger (dlna:<udn>), ved siden av Lyrion-spillerne, Skjold-enhetene og Chromecast.
 *
 * En DLNA-spiller (MediaRenderer) har tre tjenester vi bruker:
 *   - AVTransport: SetAVTransportURI (sangen, med DIDL-Lite-metadata), Play, Pause, Stop, Seek, SetNextAVTransportURI
 *     (neste sang, for overganger uten pause), GetPositionInfo og GetTransportInfo (hvor langt, og om den spiller).
 *   - RenderingControl: SetVolume, GetVolume og SetMute.
 *   - ConnectionManager: GetProtocolInfo (Sink) sier hvilke formater spilleren tar imot.
 *
 * DLNA-spillere har ingen kø. Serveren holder køen (DlnaSpiller) og leser posisjonen hvert sekund mens den spiller.
 * Når en sang er ferdig (spilleren går fra PLAYING til STOPPED av seg selv), sendes neste. Kan spilleren
 * SetNextAVTransportURI, ligger neste sang klar hos den, og den bytter selv uten pause.
 *
 * Spillerne er kresne på formatet. Serveren velger ut fra GetProtocolInfo: originalen når spilleren tar den og
 * lengden er kjent (FLAC, MP3, M4A, WAV), ellers WAV med kjent lengde (som for Lyrion, se lyrionSpoling.ts), så
 * spoling virker. Ogg/Opus/WebM (YouTube) sendes aldri som de er.
 */
import { XMLParser } from 'fast-xml-parser';
import type { Output, OutputStatus } from './outputs.js';
import { ssdpLytt, ssdpSok, type SsdpSocket, type SsdpTreff } from './ssdp.js';

type FetchLike = typeof fetch;

export const DLNA_PREFIKS = 'dlna:';
// Sonos oppgir ofte mediespilleren med suffikset _MR. Grupper bruker selve rom-ID-en.
const sonosId = (udn: string) => /^(RINCON_[a-z0-9]+)(?:_MR)?$/i.exec(udn)?.[1];
const AVT = 'urn:schemas-upnp-org:service:AVTransport:1';
const RC = 'urn:schemas-upnp-org:service:RenderingControl:1';
const CM = 'urn:schemas-upnp-org:service:ConnectionManager:1';

export interface Tjeneste { type: string; control: string; event?: string }
export interface DlnaRenderer {
  udn: string;
  navn: string;
  produsent?: string;
  modell?: string;
  location: string;
  avt: Tjeneste;
  rc?: Tjeneste;
  cm?: Tjeneste;
  ikon?: string;
}

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text', removeNSPrefix: true, parseTagValue: false, processEntities: true, htmlEntities: true });
const liste = <T>(v: T | T[] | undefined | null): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);
const tekst = (v: unknown): string => (v == null ? '' : typeof v === 'object' ? tekst((v as Record<string, unknown>)['#text']) : String(v)).trim();

/** Gjør XML-tegn ufarlige (tekst og attributter). */
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

const absolutt = (u: string, base: string) => {
  try { return new URL(u, base).toString(); } catch { return u; }
};

/**
 * Les beskrivelsen (device description) til en spiller: navn, produsent og adressene til tjenestene. Spilleren kan
 * ligge inne i en annen enhet (deviceList). Gir null når den ikke har AVTransport (f.eks. en mediaserver).
 */
export function lesBeskrivelse(innhold: string, location: string): DlnaRenderer | null {
  let doc: Record<string, any>;
  try { doc = xml.parse(innhold) as Record<string, any>; } catch { return null; }
  const root = doc?.root;
  if (!root?.device) return null;
  const base = tekst(root.URLBase) || location;
  const enheter: Record<string, any>[] = [];
  const samle = (d: Record<string, any>) => {
    enheter.push(d);
    for (const u of liste(d?.deviceList?.device)) samle(u);
  };
  for (const d of liste(root.device)) samle(d);
  const vert = (u: string) => { try { return new URL(u).hostname; } catch { return ''; } };
  const tjenesteAv = (d: Record<string, any>, navn: string): Tjeneste | undefined => {
    const s = liste(d?.serviceList?.service).find((x: Record<string, unknown>) => tekst(x.serviceType).startsWith(navn.replace(/:1$/, ':')));
    if (!s || !tekst(s.controlURL)) return undefined;
    // Styringen skal gå til spilleren selv, aldri til en annen maskin beskrivelsen peker på.
    if (vert(absolutt(tekst(s.controlURL), base)) !== vert(location)) return undefined;
    return { type: tekst(s.serviceType), control: absolutt(tekst(s.controlURL), base), ...(tekst(s.eventSubURL) ? { event: absolutt(tekst(s.eventSubURL), base) } : {}) };
  };
  // Helst enheten som sier den er en MediaRenderer, ellers den første med AVTransport.
  const d = enheter.find((x) => /MediaRenderer/i.test(tekst(x.deviceType)) && tjenesteAv(x, AVT)) ?? enheter.find((x) => tjenesteAv(x, AVT));
  if (!d) return null;
  const avt = tjenesteAv(d, AVT)!;
  const udn = tekst(d.UDN).replace(/^uuid:/i, '') || location;
  const rom = sonosId(udn) ? tekst(root.device.roomName) : '';
  const ikoner = liste(d?.iconList?.icon).map((i: Record<string, unknown>) => ({ url: tekst(i.url), w: Number(tekst(i.width)) || 0, mime: tekst(i.mimetype) })).filter((i) => i.url && /png|jpe?g/i.test(i.mime || i.url));
  const ikon = ikoner.sort((a, b) => b.w - a.w)[0];
  return {
    udn,
    navn: rom || tekst(d.friendlyName) || tekst(d.modelName) || 'DLNA-spiller',
    ...(tekst(d.manufacturer) ? { produsent: tekst(d.manufacturer) } : {}),
    ...(tekst(d.modelName) ? { modell: tekst(d.modelName) } : {}),
    location,
    avt,
    ...(tjenesteAv(d, RC) ? { rc: tjenesteAv(d, RC) } : {}),
    ...(tjenesteAv(d, CM) ? { cm: tjenesteAv(d, CM) } : {}),
    ...(ikon ? { ikon: absolutt(ikon.url, base) } : {}),
  };
}

/** Hent og les beskrivelsen. Kaster med en norsk feil når adressen ikke er en DLNA-spiller. */
export async function hentBeskrivelse(location: string, fetchImpl: FetchLike = fetch, ms = 4000): Promise<DlnaRenderer> {
  if (!/^https?:\/\//i.test(location)) throw new Error('Adressen må begynne med http://');
  const res = await fetchImpl(location, { signal: AbortSignal.timeout(ms), headers: { 'user-agent': 'Skjold/1.0 UPnP/1.1 SkjoldMusikk/1.0' } });
  if (!res.ok) throw new Error(`Spilleren svarte ${res.status}`);
  const r = lesBeskrivelse(await res.text(), location);
  if (!r) throw new Error('Adressen er ikke en DLNA-spiller (fant ikke AVTransport i beskrivelsen)');
  return r;
}

/** Feil fra spilleren (UPnPError). `kode` er errorCode, f.eks. 701 (overgang ikke mulig) eller 401 (ukjent handling). */
export class DlnaFeil extends Error {
  constructor(melding: string, public kode?: number) { super(melding); }
}

/** Et SOAP-kall til en tjeneste. Gir feltene i svaret som tekst. */
export async function soap(t: Tjeneste, handling: string, args: Record<string, string | number>, fetchImpl: FetchLike = fetch, ms = 6000): Promise<Record<string, string>> {
  const kropp = Object.entries(args).map(([k, v]) => `<${k}>${esc(String(v))}</${k}>`).join('');
  const body = `<?xml version="1.0" encoding="utf-8"?>\n<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${handling} xmlns:u="${t.type}">${kropp}</u:${handling}></s:Body></s:Envelope>`;
  const res = await fetchImpl(t.control, {
    method: 'POST',
    headers: { 'content-type': 'text/xml; charset="utf-8"', soapaction: `"${t.type}#${handling}"`, 'user-agent': 'Skjold/1.0 UPnP/1.1 SkjoldMusikk/1.0' },
    body,
    signal: AbortSignal.timeout(ms),
  });
  const svar = await res.text();
  let doc: Record<string, any> = {};
  try { doc = xml.parse(svar) as Record<string, any>; } catch { /* ikke XML */ }
  const b = doc?.Envelope?.Body ?? {};
  if (!res.ok || b.Fault) {
    const e = b.Fault?.detail?.UPnPError ?? {};
    const kode = Number(tekst(e.errorCode)) || undefined;
    throw new DlnaFeil(`${handling}: ${tekst(e.errorDescription) || `spilleren svarte ${res.status}`}${kode ? ` (${kode})` : ''}`, kode);
  }
  const r = b[`${handling}Response`] ?? {};
  const ut: Record<string, string> = {};
  if (r && typeof r === 'object') for (const [k, v] of Object.entries(r)) if (!k.startsWith('@')) ut[k] = tekst(v);
  return ut;
}

/** 185.3 → «0:03:05» (DLNA-tid). */
export function dlnaTid(sek: number): string {
  const s = Math.max(0, Math.floor(sek));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
/** «0:03:05.000» → 185. «NOT_IMPLEMENTED» o.l. → 0. */
export function lesTid(t?: string): number {
  const m = /^(\d+):(\d{1,2}):(\d{1,2})(?:\.(\d+))?/.exec(String(t ?? '').trim());
  if (!m) return 0;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + (m[4] ? Number(`0.${m[4]}`) : 0);
}

// ---------- format ----------

const GRUPPER: Record<string, string[]> = {
  flac: ['audio/flac', 'audio/x-flac'],
  mp3: ['audio/mpeg', 'audio/mp3', 'audio/x-mpeg', 'audio/mpeg3'],
  wav: ['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave'],
  mp4: ['audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac-mp4'],
  ogg: ['audio/ogg', 'application/ogg', 'audio/x-ogg', 'audio/opus', 'audio/webm', 'audio/aac', 'audio/x-aac'],
};
export const formatGruppe = (mime?: string | null): string | null => {
  const m = String(mime ?? '').toLowerCase().split(';')[0]!.trim();
  for (const [g, l] of Object.entries(GRUPPER)) if (l.includes(m)) return g;
  return null;
};

/** Sink-lista fra GetProtocolInfo («http-get:*:audio/mpeg:*,…») → MIME-typene spilleren tar over HTTP. */
export function lesSink(sink: string): string[] {
  return sink.split(',').map((p) => p.trim().split(':')).filter((f) => f.length >= 4 && /^http-get$/i.test(f[0]!)).map((f) => f[2]!.toLowerCase());
}

/** Første MIME-type i gruppen som spilleren sier den tar. «*» tar alt (vi bruker da den vanligste). */
const sinkMime = (sink: string[], gruppe: string): string | null => {
  if (sink.includes('*')) return GRUPPER[gruppe]![0]!;
  return sink.find((m) => GRUPPER[gruppe]!.includes(m)) ?? null;
};

export type Maate = 'orig' | 'wav' | 'mp3';
/**
 * Hvordan sangen skal sendes. Originalen når spilleren tar formatet og lengden er kjent (da kan den spole selv).
 * Ellers WAV (PCM med kjent lengde, spoling virker), ellers MP3 hvis spilleren bare tar det.
 * Tom sink (spilleren svarte ikke på GetProtocolInfo): FLAC/MP3/M4A/WAV som de er, resten som WAV.
 */
export function velgFormat(kildeType: string | null | undefined, harLengde: boolean, sink: string[]): { maate: Maate; mime: string } {
  const g = formatGruppe(kildeType);
  const ukjent = !sink.length;
  if (harLengde && g && g !== 'ogg') {
    const m = ukjent ? String(kildeType).toLowerCase().split(';')[0]!.trim() : sinkMime(sink, g);
    if (m) return { maate: 'orig', mime: m };
  }
  const wav = ukjent ? 'audio/wav' : sinkMime(sink, 'wav');
  if (wav) return { maate: 'wav', mime: wav };
  const mp3 = sinkMime(sink, 'mp3');
  if (mp3) return { maate: 'mp3', mime: mp3 };
  return { maate: 'wav', mime: 'audio/wav' };
}

/** Fjerde felt i protocolInfo (DLNA): byte-spoling (OP=01) når lengden er kjent. Også som contentFeatures.dlna.org. */
export function dlnaFlagg(mime: string, spolbar: boolean): string {
  const pn = formatGruppe(mime) === 'mp3' ? 'DLNA.ORG_PN=MP3;' : formatGruppe(mime) === 'wav' && /l16/i.test(mime) ? 'DLNA.ORG_PN=LPCM;' : '';
  return `${pn}DLNA.ORG_OP=${spolbar ? '01' : '00'};DLNA.ORG_FLAGS=${spolbar ? '01700000000000000000000000000000' : '01300000000000000000000000000000'}`;
}

/** En sang slik spilleren får den. */
export interface DlnaElement {
  url: string;
  mime: string;
  title: string;
  artist?: string;
  album?: string;
  cover?: string;
  durationSec?: number;
  /** Strøm uten slutt (radio): ingen spoling. */
  live?: boolean;
}

/** DIDL-Lite med tittel, artist, album, omslag og protocolInfo som passer formatet. */
export function didl(e: DlnaElement): string {
  const spolbar = !e.live;
  const res = `<res protocolInfo="${esc(`http-get:*:${e.mime}:${dlnaFlagg(e.mime, spolbar)}`)}"${e.durationSec ? ` duration="${dlnaTid(e.durationSec)}.000"` : ''}>${esc(e.url)}</res>`;
  return '<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" xmlns:dlna="urn:schemas-dlna-org:metadata-1-0/">'
    + '<item id="skjold-1" parentID="0" restricted="1">'
    + `<dc:title>${esc(e.title)}</dc:title>`
    + (e.artist ? `<dc:creator>${esc(e.artist)}</dc:creator><upnp:artist>${esc(e.artist)}</upnp:artist>` : '')
    + (e.album ? `<upnp:album>${esc(e.album)}</upnp:album>` : '')
    + (e.cover ? `<upnp:albumArtURI dlna:profileID="JPEG_TN">${esc(e.cover)}</upnp:albumArtURI>` : '')
    + `<upnp:class>${e.live ? 'object.item.audioItem.audioBroadcast' : 'object.item.audioItem.musicTrack'}</upnp:class>`
    + res
    + '</item></DIDL-Lite>';
}

/** Et element i køen: ferdig (url) eller løses når det skal spilles (formatet velges da). */
export interface KoElement {
  title: string;
  artist?: string;
  url?: string;
  los?: (sink: string[]) => Promise<DlnaElement>;
}

const gjett = (url: string): string => {
  const p = url.split('?')[0]!.toLowerCase();
  if (p.endsWith('.flac')) return 'audio/flac';
  if (p.endsWith('.wav')) return 'audio/wav';
  if (p.endsWith('.m4a') || p.endsWith('.mp4')) return 'audio/mp4';
  if (p.endsWith('.aac')) return 'audio/aac';
  if (p.endsWith('.ogg') || p.endsWith('.opus')) return 'audio/ogg';
  return 'audio/mpeg';
};
const sammeUrl = (a?: string, b?: string) => Boolean(a && b && a.replace(/&amp;/g, '&').trim() === b.trim());

// ---------- én spiller ----------

export interface SpillerValg {
  kjentSonos?: (id: string) => boolean;
  fetch?: FetchLike;
  /** Hvor ofte posisjonen leses mens spilleren er i bruk (standard 1000 ms). */
  pollMs?: number;
  log?: (m: string) => void;
}

/**
 * Køen og styringen for én DLNA-spiller. Samme metoder som Lyrion (playQueue, add, control, release, status),
 * så resten av serveren og appen bruker den på samme måte. `player` brukes ikke (én spiller per objekt).
 */
export class DlnaSpiller {
  private ko: KoElement[] = [];
  private index = 0;
  private gen = 0;
  private naa: DlnaElement | null = null;
  private neste: { i: number; url: string; el: DlnaElement } | null = null;
  /** false: spilleren kan ikke SetNextAVTransportURI (vi bytter selv når sangen er ferdig). */
  kanNeste: boolean | undefined;
  private sink: string[] | null = null;
  private tilstand = 'STOPPED';
  private pos = 0;
  private varighet = 0;
  private volum = 0;
  private volumLest = 0;
  private spilt = false;
  private startet = 0;
  private egenStopp = false;
  private feilPaRad = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private opptatt = false;
  private sistLest = 0;
  /** Sist spilleren spilte (eller fikk en kø): pollingen stopper etter en stund uten. */
  private ekstern?: { title?: string; artist?: string };
  private sistAktiv = 0;
  private f: FetchLike;

  constructor(public r: DlnaRenderer, private valg: SpillerValg = {}) {
    this.f = valg.fetch ?? fetch;
  }

  private avt = (h: string, a: Record<string, string | number> = {}) => soap(this.r.avt, h, { InstanceID: 0, ...a }, this.f);
  private rc = (h: string, a: Record<string, string | number> = {}) => {
    if (!this.r.rc) throw new DlnaFeil('Spilleren har ikke volumstyring (RenderingControl)');
    return soap(this.r.rc, h, { InstanceID: 0, ...a }, this.f);
  };

  /** Formatene spilleren tar (GetProtocolInfo, Sink). Tom liste når den ikke svarer. Huskes. */
  async formater(): Promise<string[]> {
    if (this.sink) return this.sink;
    if (!this.r.cm) return (this.sink = []);
    try {
      this.sink = lesSink((await soap(this.r.cm, 'GetProtocolInfo', {}, this.f)).Sink ?? '');
    } catch {
      this.sink = [];
    }
    return this.sink;
  }

  get iBruk() { return this.ko.length > 0; }
  get spiller() { return this.tilstand === 'PLAYING' || this.tilstand === 'TRANSITIONING'; }

  private async los(e: KoElement): Promise<DlnaElement> {
    if (e.los) return e.los(await this.formater());
    const url = e.url ?? '';
    return { url, mime: gjett(url), title: e.title, artist: e.artist, live: true };
  }

  private async settUri(el: DlnaElement) {
    const args = { CurrentURI: el.url, CurrentURIMetaData: didl(el) };
    try {
      await this.avt('SetAVTransportURI', args);
    } catch (err) {
      // Noen spillere vil ikke bytte sang mens de spiller (701/705): stopp først.
      await this.avt('Stop').catch(() => undefined);
      try {
        await this.avt('SetAVTransportURI', args);
      } catch {
        // Noen tar ikke metadataene (for lange eller ukjente felt): prøv uten.
        try { await this.avt('SetAVTransportURI', { CurrentURI: el.url, CurrentURIMetaData: '' }); } catch { throw err; }
      }
    }
  }

  /** Spill sang nr. i i køen (fra startSek). */
  private async spillIndex(i: number, startSek = 0) {
    const gen = ++this.gen;
    this.index = i;
    this.neste = null;
    this.spilt = false;
    this.egenStopp = false;
    this.startet = Date.now();
    this.sistAktiv = Date.now();
    this.pos = startSek;
    const el = await this.los(this.ko[i]!);
    if (gen !== this.gen) return;
    this.naa = el;
    this.varighet = el.durationSec ?? 0;
    await this.settUri(el);
    await this.avt('Play', { Speed: '1' });
    this.tilstand = 'TRANSITIONING';
    this.startPoll();
    if (startSek > 3 && !el.live) {
      // Hopp til der du var når sangen har begynt (spillerne tar ikke Seek før de spiller).
      setTimeout(() => { if (this.gen === gen) void this.spol(startSek).catch(() => undefined); }, 1200).unref?.();
    }
    await this.settNeste().catch(() => undefined);
  }

  /** Legg neste sang klar hos spilleren (overgang uten pause), når den kan det. */
  private async settNeste() {
    if (this.kanNeste === false) return;
    const i = this.index + 1;
    const e = this.ko[i];
    if (!e) return;
    const gen = this.gen;
    const el = await this.los(e);
    if (gen !== this.gen || this.index + 1 !== i) return;
    try {
      await this.avt('SetNextAVTransportURI', { NextURI: el.url, NextURIMetaData: didl(el) });
      this.neste = { i, url: el.url, el };
      this.kanNeste = true;
    } catch (err) {
      this.kanNeste = false;
      this.valg.log?.(`DLNA: ${this.r.navn} kan ikke få neste sang på forhånd (${(err as Error).message}). Serveren bytter sang selv.`);
    }
  }

  private async spol(sek: number) {
    try {
      await this.avt('Seek', { Unit: 'REL_TIME', Target: dlnaTid(sek) });
    } catch {
      await this.avt('Seek', { Unit: 'ABS_TIME', Target: dlnaTid(sek) });
    }
    this.pos = sek;
  }

  private startPoll() {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tikk().catch(() => undefined), this.valg.pollMs ?? 1000);
    this.timer.unref?.();
  }
  private stoppPoll() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Les spilleren: tilstand, posisjon og sangen den spiller. Går videre i køen når en sang er ferdig. */
  async tikk() {
    if (this.opptatt) return;
    this.opptatt = true;
    try {
      const gen = this.gen;
      const [ti, pi] = await Promise.all([this.avt('GetTransportInfo'), this.avt('GetPositionInfo')]);
      if (gen !== this.gen) return;
      if (sonosId(this.r.udn) && !this.ko.length) {
        this.ekstern = undefined;
        if (pi.TrackMetaData && pi.TrackMetaData.length < 65536) {
          try {
            const item = xml.parse(pi.TrackMetaData)?.['DIDL-Lite']?.item;
            if (item) this.ekstern = { title: tekst(item.title), artist: tekst(item.creator) || tekst(item.artist) };
          } catch { /* Manglende metadata skal ikke stoppe styringen. */ }
        }
      }
      this.sistLest = Date.now();
      this.tilstand = (ti.CurrentTransportState || 'STOPPED').toUpperCase();
      this.pos = lesTid(pi.RelTime) || (this.tilstand === 'STOPPED' ? this.pos : 0);
      const d = lesTid(pi.TrackDuration);
      if (d > 0) this.varighet = d;
      if (this.r.rc && Date.now() - this.volumLest > 5000) {
        this.volumLest = Date.now();
        const v = await this.rc('GetVolume', { Channel: 'Master' }).catch(() => null);
        if (v && v.CurrentVolume !== undefined && v.CurrentVolume !== '') this.volum = Number(v.CurrentVolume) || 0;
      }
      // Spilleren har gått over til neste sang selv (SetNextAVTransportURI).
      if (this.neste && sammeUrl(pi.TrackURI, this.neste.url) && !sammeUrl(pi.TrackURI, this.naa?.url)) {
        this.index = this.neste.i;
        this.naa = this.neste.el;
        this.neste = null;
        this.spilt = this.tilstand === 'PLAYING';
        this.feilPaRad = 0;
        this.varighet = d || (this.naa.durationSec ?? 0);
        await this.settNeste().catch(() => undefined);
        return;
      }
      if (this.tilstand === 'PLAYING') { this.spilt = true; this.feilPaRad = 0; this.sistAktiv = Date.now(); }
      const stoppet = this.tilstand === 'STOPPED' || this.tilstand === 'NO_MEDIA_PRESENT';
      // Stoppet selv, eller pause i et kvarter: slutt å lese (status() leser når appen spør, Play starter igjen).
      if ((stoppet && this.egenStopp) || Date.now() - this.sistAktiv > 15 * 60_000) { this.stoppPoll(); return; }
      if (!stoppet || this.egenStopp || !this.ko.length) return;
      if (this.spilt) {
        // Ferdig med sangen: neste, eller slutt på køen.
        this.spilt = false;
        if (this.index + 1 < this.ko.length) await this.spillIndex(this.index + 1);
        else this.egenStopp = true;
      } else if (Date.now() - this.startet > 20_000) {
        // Sangen startet aldri (formatet, eller adressen nås ikke): hopp over, men ikke gjennom hele køen.
        this.feilPaRad++;
        this.valg.log?.(`DLNA: ${this.r.navn} spilte ikke «${this.ko[this.index]?.title}».`);
        if (this.feilPaRad < 3 && this.index + 1 < this.ko.length) await this.spillIndex(this.index + 1);
        else this.egenStopp = true;
      }
    } finally {
      this.opptatt = false;
    }
  }

  // ---------- samme metoder som Lyrion ----------

  async playQueue(_player: string, items: KoElement[], index: number, startSec = 0): Promise<{ base: number }> {
    const i = Math.max(0, Math.min(index, items.length - 1));
    this.ko = items.slice();
    this.feilPaRad = 0;
    await this.spillIndex(i, startSec);
    return { base: i };
  }

  async add(_player: string, item: KoElement, next: boolean) {
    if (!this.ko.length) return this.playQueue('', [item], 0);
    if (next) this.ko.splice(this.index + 1, 0, item);
    else this.ko.push(item);
    // Den som ligger klar hos spilleren er ikke lenger neste: legg den riktige klar.
    if (next || this.index + 1 === this.ko.length - 1) {
      this.neste = null;
      await this.settNeste().catch(() => undefined);
    }
    return { base: 0 };
  }

  async control(_player: string, action: string, value?: number): Promise<unknown> {
    const rom = sonosId(this.r.udn);
    if (rom && (action === 'sonos:bass' || action === 'sonos:treble')) {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < -10 || value > 10) throw new Error('Velg et nivå mellom −10 og 10.');
      return action === 'sonos:bass'
        ? this.rc('SetBass', { DesiredBass: value })
        : this.rc('SetTreble', { DesiredTreble: value });
    }
    if (rom && action === 'sonos:loudness' && (value === 0 || value === 1)) {
      return this.rc('SetLoudness', { Channel: 'Master', DesiredLoudness: value });
    }
    if (rom && (action === 'sonos:leave' || action.startsWith('sonos:join:'))) {
      if (this.ko.length) throw new Error('Koble fra Skjold-køen før du bytter gruppe.');
      if (action === 'sonos:leave') return this.avt('BecomeCoordinatorOfStandaloneGroup');
      const mal = action.slice('sonos:join:'.length);
      if (!mal || mal === rom || sonosId(mal) !== mal || !this.valg.kjentSonos?.(mal)) {
        throw new Error('Velg et annet Sonos-rom på dette nettet.');
      }
      return this.avt('SetAVTransportURI', { CurrentURI: 'x-rincon:' + mal, CurrentURIMetaData: '' });
    }
    if (rom && !this.ko.length && (action === 'next' || action === 'previous')) {
      return this.avt(action === 'next' ? 'Next' : 'Previous');
    }
    switch (action) {
      case 'play':
        this.egenStopp = false;
        if (this.tilstand === 'STOPPED' && this.naa) return this.spillIndex(this.index);
        await this.avt('Play', { Speed: '1' });
        this.tilstand = 'PLAYING';
        this.sistAktiv = Date.now();
        return this.startPoll();
      case 'pause':
        await this.avt('Pause').catch(async (e) => { if (e instanceof DlnaFeil) await this.avt('Stop'); else throw e; });
        this.tilstand = 'PAUSED_PLAYBACK';
        return;
      case 'toggle': return this.control('', this.spiller ? 'pause' : 'play');
      case 'next': return this.index + 1 < this.ko.length ? this.spillIndex(this.index + 1) : undefined;
      case 'previous': return this.ko.length ? this.spillIndex(Math.max(0, this.index - 1)) : undefined;
      case 'index': return this.ko[value ?? 0] ? this.spillIndex(value ?? 0) : undefined;
      case 'seek': return this.spol(Math.max(0, value ?? 0));
      case 'volume': {
        const v = Math.round(Math.max(0, Math.min(100, value ?? 50)));
        await this.rc('SetVolume', { Channel: 'Master', DesiredVolume: v });
        this.volum = v;
        this.volumLest = Date.now();
        return;
      }
      case 'mute': return this.rc('SetMute', { Channel: 'Master', DesiredMute: value ? 1 : 0 });
      case 'stop':
        this.egenStopp = true;
        await this.avt('Stop');
        this.tilstand = 'STOPPED';
        return;
      case 'release': return this.release('');
      default: throw new Error(`Ukjent handling: ${action}`);
    }
  }

  /** Slutt å caste: stopp og glem køen. */
  async release(_player: string) {
    this.gen++;
    this.ko = [];
    this.naa = null;
    this.neste = null;
    this.egenStopp = true;
    this.stoppPoll();
    await this.avt('Stop').catch(() => undefined);
    this.tilstand = 'STOPPED';
  }

  async status(_player?: string): Promise<OutputStatus> {
    // Ikke lest nylig (ingen kø, eller appen spør før første runde): les nå.
    if (Date.now() - this.sistLest > 2500) await this.tikk().catch(() => undefined);
    return {
      playing: this.spiller,
      positionSec: this.pos,
      durationSec: this.varighet,
      index: this.index,
      volume: this.volum,
      title: this.naa?.title ?? this.ko[this.index]?.title ?? this.ekstern?.title,
      artist: this.naa?.artist ?? this.ko[this.index]?.artist ?? this.ekstern?.artist,
    };
  }

  stopp() { this.stoppPoll(); }
}

// ---------- alle spillerne: oppdagelse og liste ----------

export type DlnaKilde = 'ssdp' | 'manuell' | 'finner' | 'enhet' | 'nettsok';
export const DLNA_KILDE_TEKST: Record<DlnaKilde, string> = {
  ssdp: 'funnet av serveren (SSDP)',
  manuell: 'lagt til for hånd',
  finner: 'funnet av Skjold-finner',
  enhet: 'funnet av en Skjold-enhet',
  nettsok: 'funnet med nettsøk',
};
export const KILDE_REKKE: DlnaKilde[] = ['manuell', 'ssdp', 'finner', 'enhet', 'nettsok'];

export interface DlnaUtgangerValg {
  fetch?: FetchLike;
  /** SSDP fra serveren selv (false i tester, og når multicast ikke virker). */
  ssdp?: false | { grensesnitt?: string; ms?: number; lagSocket?: () => SsdpSocket; lytt?: boolean };
  /** Adressene admin har lagt til for hånd (description-XML). */
  manuelle?: () => string[];
  /** Andre kilder: Skjold-finner, Skjold-enhetene og nettsøket. */
  kilder?: () => Promise<{ location: string; kilde: DlnaKilde }[]>;
  /** Hvor ofte det søkes i bakgrunnen (standard 5 min, 0 = aldri). */
  intervallMs?: number;
  pollMs?: number;
  log?: (m: string) => void;
}

interface Kjent { r: DlnaRenderer; kilder: Set<DlnaKilde>; sett: number; svarer: boolean }

/** Svar fra nettet (SSDP) tas bare når beskrivelsen ligger på en privat IPv4-adresse (hjemmenettet). */
export const privatLocation = (u: string) => {
  try {
    const m = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(new URL(u).hostname);
    if (!m) return false;
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
  } catch {
    return false;
  }
};

export class DlnaUtganger {
  private kjente = new Map<string, Kjent>();
  private spillere = new Map<string, DlnaSpiller>();
  private sokPagar: Promise<number> | null = null;
  private sistSok = 0;
  private stopper: (() => void)[] = [];
  private f: FetchLike;

  constructor(private valg: DlnaUtgangerValg = {}) {
    this.f = valg.fetch ?? fetch;
  }

  /** Lytt på NOTIFY og søk av og til i bakgrunnen. */
  start() {
    const s = this.valg.ssdp;
    if (s && s.lytt !== false) {
      this.stopper.push(ssdpLytt((t) => void this.fraSsdp(t), { grensesnitt: s.grensesnitt, lagSocket: s.lagSocket }));
    }
    const ms = this.valg.intervallMs ?? 5 * 60_000;
    if (ms > 0) {
      const t = setInterval(() => void this.sok().catch(() => undefined), ms);
      t.unref?.();
      this.stopper.push(() => clearInterval(t));
      setTimeout(() => void this.sok().catch(() => undefined), 3000).unref?.();
    }
  }

  stopp() {
    for (const s of this.stopper.splice(0)) s();
    for (const sp of this.spillere.values()) sp.stopp();
  }

  private async fraSsdp(t: SsdpTreff) {
    if (!t.borte && !privatLocation(t.location)) return;
    if (t.borte) {
      const udn = /uuid:([^:]+)/i.exec(t.usn ?? '')?.[1];
      const k = udn ? this.kjente.get(udn) : undefined;
      if (k && !k.kilder.has('manuell')) k.svarer = false;
      return;
    }
    await this.leggTil(t.location, 'ssdp').catch(() => undefined);
  }

  /** Les beskrivelsen og husk spilleren. Samme spiller via flere veier står én gang (samme UDN). */
  async leggTil(location: string, kilde: DlnaKilde): Promise<DlnaRenderer> {
    const r = await hentBeskrivelse(location, this.f);
    const k = this.kjente.get(r.udn);
    if (k) {
      // Ny adresse (spilleren fikk ny IP): bruk den nye.
      if (k.r.location !== r.location) {
        k.r = r;
        this.spillere.get(r.udn)?.stopp();
        this.spillere.delete(r.udn);
      }
      k.kilder.add(kilde);
      k.sett = Date.now();
      k.svarer = true;
    } else {
      this.kjente.set(r.udn, { r, kilder: new Set([kilde]), sett: Date.now(), svarer: true });
      this.valg.log?.(`DLNA: fant ${r.navn} (${r.location}, ${DLNA_KILDE_TEKST[kilde]})`);
    }
    return r;
  }

  /** Søk nå: SSDP, de manuelle og de andre kildene. Gir antall spillere. Ett søk om gangen. */
  sok(): Promise<number> {
    this.sokPagar ??= (async () => {
      this.sistSok = Date.now();
      const s = this.valg.ssdp;
      const [ssdp, andre] = await Promise.all([
        s ? ssdpSok({ ms: s.ms, grensesnitt: s.grensesnitt, lagSocket: s.lagSocket }).catch(() => [] as SsdpTreff[]) : Promise.resolve([] as SsdpTreff[]),
        this.valg.kilder ? this.valg.kilder().catch(() => []) : Promise.resolve([]),
      ]);
      const alle = [
        ...(this.valg.manuelle?.() ?? []).map((location) => ({ location, kilde: 'manuell' as const })),
        ...ssdp.filter((t) => privatLocation(t.location)).map((t) => ({ location: t.location, kilde: 'ssdp' as const })),
        ...andre,
      ];
      const sett = new Set<string>();
      await Promise.all(alle.map(async (a) => {
        try { sett.add((await this.leggTil(a.location, a.kilde)).udn); } catch { /* svarer ikke */ }
      }));
      // De manuelle som ikke svarte: vises som frakoblet. De andre glemmes etter en time uten svar.
      for (const [udn, k] of this.kjente) {
        if (sett.has(udn)) continue;
        if (k.kilder.has('manuell')) k.svarer = false;
        else if (Date.now() - k.sett > 3600_000) this.kjente.delete(udn);
      }
      return this.kjente.size;
    })().finally(() => { this.sokPagar = null; });
    return this.sokPagar;
  }

  /** Glem en manuell adresse (admin fjernet den). */
  glem(location: string) {
    for (const [udn, k] of this.kjente) {
      if (k.r.location !== location) continue;
      k.kilder.delete('manuell');
      if (!k.kilder.size) { this.kjente.delete(udn); this.spillere.get(udn)?.stopp(); this.spillere.delete(udn); }
    }
  }

  /** Spillerne som utganger. Første gang venter den på et søk (høyst `venteMs`). */
  async utganger(venteMs = 3000): Promise<Output[]> {
    if (!this.sistSok) {
      const s = this.sok().catch(() => 0);
      await Promise.race([s, new Promise((r) => setTimeout(r, venteMs).unref?.())]);
    } else if (Date.now() - this.sistSok > 10 * 60_000) {
      void this.sok().catch(() => undefined);
    }
    return [...this.kjente.values()].map((k) => {
      const kilde = KILDE_REKKE.find((x) => k.kilder.has(x)) ?? 'ssdp';
      return {
        id: `${DLNA_PREFIKS}${k.r.udn}`,
        name: k.r.navn,
        kind: 'dlna' as const,
        model: [k.r.produsent, k.r.modell].filter(Boolean).join(' ') || 'DLNA',
        connected: k.svarer,
        playing: Boolean(this.spillere.get(k.r.udn)?.spiller),
        funnet: DLNA_KILDE_TEKST[kilde],
      };
    }).sort((a, b) => a.name.localeCompare(b.name, 'nb'));
  }

  /** Spilleren med id dlna:<udn>, eller null når den ikke er kjent. */
  spiller(id: string): DlnaSpiller | null {
    const udn = id.startsWith(DLNA_PREFIKS) ? id.slice(DLNA_PREFIKS.length) : id;
    const k = this.kjente.get(udn);
    if (!k) return null;
    let sp = this.spillere.get(udn);
    if (!sp) {
      sp = new DlnaSpiller(k.r, {
        kjentSonos: id => [...this.kjente.values()].some(x => x.svarer && sonosId(x.r.udn) === id),
        fetch: this.f, pollMs: this.valg.pollMs, log: this.valg.log });
      this.spillere.set(udn, sp);
    }
    return sp;
  }

  /** For innstillingene: alle spillerne med adresse og hvor de ble funnet. */
  liste() {
    return [...this.kjente.values()].map((k) => ({
      id: `${DLNA_PREFIKS}${k.r.udn}`, navn: k.r.navn, location: k.r.location, svarer: k.svarer,
      kilder: [...k.kilder].map((x) => DLNA_KILDE_TEKST[x]), manuell: k.kilder.has('manuell'),
      ...(this.spillere.get(k.r.udn)?.kanNeste !== undefined ? { gapless: this.spillere.get(k.r.udn)!.kanNeste } : {}),
    }));
  }
}
