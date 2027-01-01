import type { Output, OutputStatus } from '../types';

// DLNA-spillere på nettet appen er på (Mac-appen finner dem med SSDP). Ren logikk uten React Native, så den kan testes
// i Node. Samme mønster som serverens musikk/server/src/dlna.ts: beskrivelsen (device description) gir AVTransport og
// RenderingControl, og spilleren styres med SOAP. DLNA-spillere har ingen kø: appen holder køen og sender neste sang
// når en er ferdig (eller legger den klar hos spilleren med SetNextAVTransportURI, så den bytter uten pause).

type Svar = { ok: boolean; status: number; text(): Promise<string> };
export type FetchLike = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<Svar>;

// Sonos oppgir ofte mediespilleren med suffikset _MR. Grupper bruker selve rom-ID-en.
const sonosId = (udn: string) => /^(RINCON_[a-z0-9]+)(?:_MR)?$/i.exec(udn)?.[1];
const AVT = 'urn:schemas-upnp-org:service:AVTransport:1';
const RC = 'urn:schemas-upnp-org:service:RenderingControl:1';
const CM = 'urn:schemas-upnp-org:service:ConnectionManager:1';
const UA = 'Skjold/1.0 UPnP/1.1 SkjoldMusikk/1.0';

export type Tjeneste = { type: string; control: string };
export type DlnaRenderer = { udn: string; navn: string; produsent?: string; modell?: string; location: string; avt: Tjeneste; rc?: Tjeneste; cm?: Tjeneste };

/** id for en DLNA-spiller appen fant selv: «landlna:<adressen til beskrivelsen>». */
export const DLNA_LAN = 'landlna:';
export const dlnaLanId = (location: string) => `${DLNA_LAN}${location}`;
export const isLanDlna = (id: string) => id.startsWith(DLNA_LAN);
export const locationAv = (id: string) => (isLanDlna(id) ? id.slice(DLNA_LAN.length) : null);

const tid = (ms: number) => (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(ms) : undefined);

// ---------- XML (enkel lesing: beskrivelsene og SOAP-svarene er små og flate) ----------

/** Gjør XML-tegn ufarlige (tekst og attributter). */
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const fraXml = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** Alle elementer med navnet (uansett navnerom-prefiks): innholdet som rå XML. */
function elementer(xml: string, navn: string): string[] {
  const ut: string[] = [];
  const re = new RegExp(`<(?:[\\w.-]+:)?${navn}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w.-]+:)?${navn}\\s*>`, 'g');
  for (let m = re.exec(xml); m; m = re.exec(xml)) ut.push(m[1]!);
  return ut;
}
const felt = (xml: string, navn: string) => fraXml((elementer(xml, navn)[0] ?? '').trim());

/** Enhetene i beskrivelsen (også de inne i deviceList), med sine egne felt (ikke barnas). */
function enheter(xml: string): { egen: string; hel: string }[] {
  const ut: { egen: string; hel: string }[] = [];
  const re = /<(\/?)(?:[\w.-]+:)?device(?:\s[^>]*)?>/g;
  const stakk: number[] = [];
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    if (!m[1]) stakk.push(m.index + m[0].length);
    else {
      const start = stakk.pop();
      if (start === undefined) continue;
      const hel = xml.slice(start, m.index);
      ut.push({ hel, egen: hel.replace(/<(?:[\w.-]+:)?deviceList(?:\s[^>]*)?>[\s\S]*<\/(?:[\w.-]+:)?deviceList\s*>/, '') });
    }
  }
  // Ytterste først (som rekkefølgen i fila).
  return ut.reverse();
}

const absolutt = (u: string, base: string) => {
  try { return new URL(u, base).toString(); } catch { return u; }
};
const vertAv = (u: string) => { try { return new URL(u).host; } catch { return ''; } };

/**
 * Les beskrivelsen til en spiller: navn, produsent og adressene til tjenestene. Gir null når den ikke har
 * AVTransport (f.eks. en mediaserver). Styringen skal gå til spilleren selv, aldri til en annen maskin.
 */
export function lesBeskrivelse(xml: string, location: string): DlnaRenderer | null {
  const base = felt(xml, 'URLBase') || location;
  const tjenesteAv = (d: string, type: string): Tjeneste | undefined => {
    for (const s of elementer(d, 'service')) {
      const st = felt(s, 'serviceType');
      const ctl = felt(s, 'controlURL');
      if (!st.startsWith(type.replace(/:1$/, ':')) || !ctl) continue;
      const control = absolutt(ctl, base);
      if (vertAv(control) !== vertAv(location)) return undefined;
      return { type: st, control };
    }
    return undefined;
  };
  const alle = enheter(xml);
  const d = alle.find((x) => /MediaRenderer/i.test(felt(x.egen, 'deviceType')) && tjenesteAv(x.egen, AVT)) ?? alle.find((x) => tjenesteAv(x.egen, AVT));
  if (!d) return null;
  const e = d.egen;
  const rc = tjenesteAv(e, RC);
  const cm = tjenesteAv(e, CM);
  return {
    udn: felt(e, 'UDN').replace(/^uuid:/i, '') || location,
    navn: (sonosId(felt(e, 'UDN').replace(/^uuid:/i, '')) && felt(xml, 'roomName')) || felt(e, 'friendlyName') || felt(e, 'modelName') || 'DLNA-spiller',
    ...(felt(e, 'manufacturer') ? { produsent: felt(e, 'manufacturer') } : {}),
    ...(felt(e, 'modelName') ? { modell: felt(e, 'modelName') } : {}),
    location,
    avt: tjenesteAv(e, AVT)!,
    ...(rc ? { rc } : {}),
    ...(cm ? { cm } : {}),
  };
}

/** Hent og les beskrivelsen. */
export async function hentBeskrivelse(f: FetchLike, location: string, ms = 4000): Promise<DlnaRenderer> {
  if (!/^http:\/\//i.test(location)) throw new Error('Adressen må begynne med http://');
  const kontroll = new AbortController();
  const timer = setTimeout(() => kontroll.abort(), ms);
  try {
    const res = await f(location, { headers: { 'user-agent': UA }, signal: kontroll.signal });
    if (!res.ok) throw new Error(`Spilleren svarte ${res.status}`);
    const r = lesBeskrivelse(await res.text(), location);
    if (!r) throw new Error('Ikke en DLNA-spiller');
    return r;
  } finally { clearTimeout(timer); }
}

/** Feil fra spilleren (UPnPError). */
export class DlnaFeil extends Error {
  kode?: number;
  constructor(melding: string, kode?: number) {
    super(melding);
    this.kode = kode;
  }
}

/** Et SOAP-kall. Gir feltene i svaret som tekst. */
export async function soap(f: FetchLike, t: Tjeneste, handling: string, args: Record<string, string | number>, ms = 6000): Promise<Record<string, string>> {
  const kropp = Object.entries(args).map(([k, v]) => `<${k}>${esc(String(v))}</${k}>`).join('');
  const body = `<?xml version="1.0" encoding="utf-8"?>\n<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${handling} xmlns:u="${t.type}">${kropp}</u:${handling}></s:Body></s:Envelope>`;
  const res = await f(t.control, {
    method: 'POST',
    headers: { 'content-type': 'text/xml; charset="utf-8"', soapaction: `"${t.type}#${handling}"`, 'user-agent': UA },
    body,
    signal: tid(ms),
  });
  const svar = await res.text();
  if (!res.ok || /<(?:[\w.-]+:)?Fault[\s>]/.test(svar)) {
    const kode = Number(felt(svar, 'errorCode')) || undefined;
    throw new DlnaFeil(`${handling}: ${felt(svar, 'errorDescription') || `spilleren svarte ${res.status}`}${kode ? ` (${kode})` : ''}`, kode);
  }
  const r = elementer(svar, `${handling}Response`)[0] ?? '';
  const ut: Record<string, string> = {};
  const re = /<(?:[\w.-]+:)?([\w.-]+)(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/(?:[\w.-]+:)?\1\s*>)/g;
  for (let m = re.exec(r); m; m = re.exec(r)) ut[m[1]!] = fraXml((m[2] ?? '').trim());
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

/** Sink-lista fra GetProtocolInfo («http-get:*:audio/mpeg:*,…») → MIME-typene spilleren tar over HTTP. */
export function lesSink(sink: string): string[] {
  return sink.split(',').map((p) => p.trim().split(':')).filter((x) => x.length >= 4 && /^http-get$/i.test(x[0]!)).map((x) => x[2]!.toLowerCase());
}

/** En sang slik spilleren får den (fra serverens lydadresser med `dlna`). */
export type DlnaElement = { url: string; mime: string; title: string; artist?: string; album?: string; cover?: string; durationSec?: number; live?: boolean };

/** Svar fra serverens /api/outputs/lydadresser (som LanLydadresse i api.ts). */
export type Lydadresse = { url: string; path: string | null; title: string; mime?: string; durationSec?: number; artist?: string; album?: string; cover?: string; coverPath?: string | null; live?: boolean };

/** Typen ut fra adressen, når serveren ikke sa det (eldre server). */
export function gjettType(url: string): string {
  const p = url.split('?')[0]!.toLowerCase();
  if (p.endsWith('.flac')) return 'audio/flac';
  if (p.endsWith('.wav')) return 'audio/wav';
  if (p.endsWith('.m4a') || p.endsWith('.mp4')) return 'audio/mp4';
  if (p.endsWith('.ogg') || p.endsWith('.opus')) return 'audio/ogg';
  return 'audio/mpeg';
}

/** DLNA-flaggene i protocolInfo: byte-spoling når lengden er kjent (som serveren). */
function dlnaFlagg(mime: string, spolbar: boolean): string {
  const pn = /mpeg|mp3/i.test(mime) ? 'DLNA.ORG_PN=MP3;' : '';
  return `${pn}DLNA.ORG_OP=${spolbar ? '01' : '00'};DLNA.ORG_FLAGS=${spolbar ? '01700000000000000000000000000000' : '01300000000000000000000000000000'}`;
}

/** DIDL-Lite med tittel, artist, album, omslag og protocolInfo. */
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
/**
 * Et svar fra serverens lydadresser (med `dlna`) som sang for spilleren. `base` er adressen appen bruker til serveren
 * (stiene er relative, så de virker fra nettet appen er på).
 */
export function tilDlnaElement(it: Lydadresse, base: string): DlnaElement {
  const full = (p: string | null | undefined, u: string) => (p && base ? `${base}${p}` : u);
  const url = full(it.path, it.url);
  const cover = it.cover ? full(it.coverPath, it.cover) : undefined;
  return {
    url,
    // Eldre server (uten `dlna`) eller ukjent type: gjett ut fra adressen.
    mime: it.mime || gjettType(url),
    title: it.title,
    ...(it.artist ? { artist: it.artist } : {}),
    ...(it.album ? { album: it.album } : {}),
    ...(cover ? { cover } : {}),
    ...(it.durationSec ? { durationSec: it.durationSec } : {}),
    ...(it.live || !it.path ? { live: true } : {}),
  };
}

const sammeUrl = (a?: string, b?: string) => Boolean(a && b && a.replace(/&amp;/g, '&').trim() === b.trim());

// ---------- oppdagelse ----------

/** Utgangene for DLNA-spillerne SSDP fant (beskrivelsene leses; samme spiller på to adresser står én gang). */
export async function dlnaUtganger(f: FetchLike, locations: string[], kjente?: Map<string, DlnaRenderer>, ms = 3000): Promise<Output[]> {
  const funnet = await Promise.all([...new Set(locations)].map((l) => hentBeskrivelse(f, l, ms).catch(() => null)));
  const ut = new Map<string, Output>();
  for (const r of funnet) {
    if (!r || ut.has(r.udn.toLowerCase())) continue;
    kjente?.set(r.location, r);
    ut.set(r.udn.toLowerCase(), {
      id: dlnaLanId(r.location),
      name: r.navn,
      kind: 'dlna',
      model: [r.produsent, r.modell].filter(Boolean).join(' ') || 'DLNA',
      connected: true,
      playing: false,
      udn: r.udn,
      lan: true,
    });
  }
  return [...ut.values()];
}

// ---------- styringen ----------

type Spiller = {
  ekstern?: { title: string; artist: string };
  r: DlnaRenderer;
  ko: DlnaElement[];
  index: number;
  gen: number;
  naa: DlnaElement | null;
  neste: { i: number; url: string; el: DlnaElement } | null;
  kanNeste?: boolean;
  sink: string[] | null;
  tilstand: string;
  pos: number;
  varighet: number;
  volum: number;
  volumLest: number;
  spilt: boolean;
  startet: number;
  egenStopp: boolean;
  /** Pauset med Stop (spilleren kan ikke Pause): her fortsetter sangen. */
  pauseVed?: number;
  feilPaRad: number;
  opptatt: Promise<void> | null;
};

/**
 * Styr DLNA-spillere på dette nettet (samme metoder som LokalLyrion: playQueue, add, control og status).
 * Køen går videre når appen spør om status (spilleren i appen spør hvert 2. sekund mens den caster).
 */
export class LokalDlna {
  private spillere = new Map<string, Spiller>();
  private f: FetchLike;
  private kjente: Map<string, DlnaRenderer>;
  private naa: () => number;
  constructor(f: FetchLike, kjente = new Map<string, DlnaRenderer>(), naa: () => number = Date.now) {
    this.f = f;
    this.kjente = kjente;
    this.naa = naa;
  }

  /** Beskrivelsene som er lest (deles med oppdagelsen, så de ikke hentes to ganger). */
  get beskrivelser() { return this.kjente; }

  private async spiller(id: string): Promise<Spiller> {
    const loc = locationAv(id);
    if (!loc) throw new Error('Ukjent enhet');
    let sp = this.spillere.get(loc);
    if (!sp) {
      const r = this.kjente.get(loc) ?? await hentBeskrivelse(this.f, loc);
      this.kjente.set(loc, r);
      sp = { r, ko: [], index: 0, gen: 0, naa: null, neste: null, sink: null, tilstand: 'STOPPED', pos: 0, varighet: 0, volum: 0, volumLest: 0, spilt: false, startet: 0, egenStopp: false, feilPaRad: 0, opptatt: null };
      this.spillere.set(loc, sp);
    }
    return sp;
  }

  private avt = (sp: Spiller, h: string, a: Record<string, string | number> = {}) => soap(this.f, sp.r.avt, h, { InstanceID: 0, ...a });
  private rc = (sp: Spiller, h: string, a: Record<string, string | number> = {}) => {
    if (!sp.r.rc) throw new DlnaFeil('Spilleren har ikke volumstyring');
    return soap(this.f, sp.r.rc, h, { InstanceID: 0, ...a });
  };

  /** Formatene spilleren tar (GetProtocolInfo). Tom liste når den ikke svarer. Huskes. */
  async formater(id: string): Promise<string[]> {
    const sp = await this.spiller(id);
    if (sp.sink) return sp.sink;
    if (!sp.r.cm) return (sp.sink = []);
    try { sp.sink = lesSink((await soap(this.f, sp.r.cm, 'GetProtocolInfo', {})).Sink ?? ''); } catch { sp.sink = []; }
    return sp.sink;
  }

  private async settUri(sp: Spiller, el: DlnaElement) {
    const args = { CurrentURI: el.url, CurrentURIMetaData: didl(el) };
    try {
      await this.avt(sp, 'SetAVTransportURI', args);
    } catch (err) {
      // Noen spillere vil ikke bytte sang mens de spiller: stopp først. Noen tar ikke metadataene: prøv uten.
      await this.avt(sp, 'Stop').catch(() => undefined);
      try {
        await this.avt(sp, 'SetAVTransportURI', args);
      } catch {
        try { await this.avt(sp, 'SetAVTransportURI', { CurrentURI: el.url, CurrentURIMetaData: '' }); } catch { throw err; }
      }
    }
  }

  private async spillIndex(sp: Spiller, i: number, startSek = 0) {
    const gen = ++sp.gen;
    const el = sp.ko[i]!;
    Object.assign(sp, { index: i, pauseVed: undefined, neste: null, spilt: false, egenStopp: false, startet: this.naa(), pos: startSek, naa: el, varighet: el.durationSec ?? 0 });
    await this.settUri(sp, el);
    await this.avt(sp, 'Play', { Speed: '1' });
    sp.tilstand = 'TRANSITIONING';
    if (startSek > 3 && !el.live) {
      // Spillerne tar ikke Seek før de spiller.
      setTimeout(() => { if (sp.gen === gen) void this.spol(sp, startSek).catch(() => undefined); }, 1200);
    }
    await this.settNeste(sp).catch(() => undefined);
  }

  /** Legg neste sang klar hos spilleren (overgang uten pause), når den kan det. */
  private async settNeste(sp: Spiller) {
    if (sp.kanNeste === false) return;
    const i = sp.index + 1;
    const el = sp.ko[i];
    if (!el) return;
    try {
      await this.avt(sp, 'SetNextAVTransportURI', { NextURI: el.url, NextURIMetaData: didl(el) });
      sp.neste = { i, url: el.url, el };
      sp.kanNeste = true;
    } catch {
      sp.kanNeste = false;
    }
  }

  private async spol(sp: Spiller, sek: number) {
    try { await this.avt(sp, 'Seek', { Unit: 'REL_TIME', Target: dlnaTid(sek) }); } catch { await this.avt(sp, 'Seek', { Unit: 'ABS_TIME', Target: dlnaTid(sek) }); }
    sp.pos = sek;
  }

  /** Les spilleren, og gå videre i køen når en sang er ferdig. */
  private tikk(sp: Spiller): Promise<void> {
    sp.opptatt ??= (async () => {
      const gen = sp.gen;
      const [ti, pi] = await Promise.all([this.avt(sp, 'GetTransportInfo'), this.avt(sp, 'GetPositionInfo')]);
      if (gen !== sp.gen) return;
      if (sonosId(sp.r.udn) && !sp.ko.length) {
        const meta = pi.TrackMetaData || '';
        sp.ekstern = meta.length < 65536 ? { title: felt(meta, 'title'), artist: felt(meta, 'creator') || felt(meta, 'artist') } : undefined;
      }
      sp.tilstand = (ti.CurrentTransportState || 'STOPPED').toUpperCase();
      sp.pos = lesTid(pi.RelTime) || (sp.tilstand === 'STOPPED' ? sp.pos : 0);
      const d = lesTid(pi.TrackDuration);
      if (d > 0) sp.varighet = d;
      if (sp.r.rc && this.naa() - sp.volumLest > 5000) {
        sp.volumLest = this.naa();
        const v = await this.rc(sp, 'GetVolume', { Channel: 'Master' }).catch(() => null);
        if (v?.CurrentVolume) sp.volum = Number(v.CurrentVolume) || 0;
      }
      // Spilleren gikk over til neste sang selv (SetNextAVTransportURI).
      if (sp.neste && sammeUrl(pi.TrackURI, sp.neste.url) && !sammeUrl(pi.TrackURI, sp.naa?.url)) {
        Object.assign(sp, { index: sp.neste.i, naa: sp.neste.el, neste: null, spilt: sp.tilstand === 'PLAYING', feilPaRad: 0, varighet: d || (sp.neste.el.durationSec ?? 0) });
        await this.settNeste(sp).catch(() => undefined);
        return;
      }
      if (sp.tilstand === 'PLAYING') { sp.spilt = true; sp.feilPaRad = 0; }
      const stoppet = sp.tilstand === 'STOPPED' || sp.tilstand === 'NO_MEDIA_PRESENT';
      if (!stoppet || sp.egenStopp || !sp.ko.length) return;
      if (sp.spilt) {
        // Ferdig med sangen: neste, eller slutt på køen.
        sp.spilt = false;
        if (sp.index + 1 < sp.ko.length) await this.spillIndex(sp, sp.index + 1);
        else sp.egenStopp = true;
      } else if (this.naa() - sp.startet > 20_000) {
        // Sangen startet aldri (formatet, eller adressen nås ikke): hopp over, men ikke gjennom hele køen.
        sp.feilPaRad++;
        if (sp.feilPaRad < 3 && sp.index + 1 < sp.ko.length) await this.spillIndex(sp, sp.index + 1);
        else sp.egenStopp = true;
      }
    })().finally(() => { sp.opptatt = null; });
    return sp.opptatt;
  }

  async playQueue(id: string, items: DlnaElement[], startSec = 0): Promise<{ base: number }> {
    if (!items.length) throw new Error('Ingen sanger');
    const sp = await this.spiller(id);
    sp.ko = items.slice();
    sp.feilPaRad = 0;
    await this.spillIndex(sp, 0, startSec);
    return { base: 0 };
  }

  async add(id: string, item: DlnaElement, next: boolean) {
    const sp = await this.spiller(id);
    if (!sp.ko.length) return void (await this.playQueue(id, [item]));
    if (next) sp.ko.splice(sp.index + 1, 0, item);
    else sp.ko.push(item);
    if (next || sp.index + 1 === sp.ko.length - 1) {
      sp.neste = null;
      await this.settNeste(sp).catch(() => undefined);
    }
  }

  async control(id: string, action: string, value?: number): Promise<unknown> {
    const sp = await this.spiller(id);
    const rom = sonosId(sp.r.udn);
    if (rom && (action === 'sonos:bass' || action === 'sonos:treble')) {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < -10 || value > 10) throw new Error('Velg et nivå mellom −10 og 10.');
      return action === 'sonos:bass'
        ? this.rc(sp, 'SetBass', { DesiredBass: value })
        : this.rc(sp, 'SetTreble', { DesiredTreble: value });
    }
    if (rom && action === 'sonos:loudness' && (value === 0 || value === 1)) {
      return this.rc(sp, 'SetLoudness', { Channel: 'Master', DesiredLoudness: value });
    }
    if (rom && (action === 'sonos:leave' || action.startsWith('sonos:join:'))) {
      if (sp.ko.length) throw new Error('Koble fra Skjold-køen før du bytter gruppe.');
      if (action === 'sonos:leave') return this.avt(sp, 'BecomeCoordinatorOfStandaloneGroup');
      const mal = action.slice('sonos:join:'.length);
      if (!mal || mal === rom || sonosId(mal) !== mal || ![...this.kjente.values()].some(r => sonosId(r.udn) === mal)) {
        throw new Error('Velg et annet Sonos-rom på dette nettet.');
      }
      return this.avt(sp, 'SetAVTransportURI', { CurrentURI: 'x-rincon:' + mal, CurrentURIMetaData: '' });
    }
    if (rom && !sp.ko.length && (action === 'next' || action === 'previous')) {
      return this.avt(sp, action === 'next' ? 'Next' : 'Previous');
    }
    switch (action) {
      case 'play':
        sp.egenStopp = false;
        if (sp.tilstand === 'STOPPED' && sp.naa && sp.ko.length) return this.spillIndex(sp, sp.index, sp.pauseVed);
        await this.avt(sp, 'Play', { Speed: '1' });
        sp.tilstand = 'PLAYING';
        return;
      case 'pause':
        try {
          await this.avt(sp, 'Pause');
          sp.tilstand = 'PAUSED_PLAYBACK';
        } catch (e) {
          if (!(e instanceof DlnaFeil)) throw e;
          // Uten dette ser «stoppet» ut som at sangen er ferdig, og neste starter.
          sp.egenStopp = true;
          sp.pauseVed = sp.pos;
          await this.avt(sp, 'Stop');
          sp.tilstand = 'STOPPED';
        }
        return;
      case 'toggle': return this.control(id, sp.tilstand === 'PLAYING' || sp.tilstand === 'TRANSITIONING' ? 'pause' : 'play');
      case 'next': return sp.index + 1 < sp.ko.length ? this.spillIndex(sp, sp.index + 1) : undefined;
      case 'previous': return sp.ko.length ? this.spillIndex(sp, Math.max(0, sp.index - 1)) : undefined;
      case 'index': return sp.ko[value ?? 0] ? this.spillIndex(sp, value ?? 0) : undefined;
      case 'seek': return this.spol(sp, Math.max(0, value ?? 0));
      case 'volume': {
        const v = Math.round(Math.max(0, Math.min(100, value ?? 50)));
        await this.rc(sp, 'SetVolume', { Channel: 'Master', DesiredVolume: v });
        sp.volum = v;
        sp.volumLest = this.naa();
        return;
      }
      case 'mute': return this.rc(sp, 'SetMute', { Channel: 'Master', DesiredMute: value ? 1 : 0 });
      case 'stop':
        sp.egenStopp = true;
        await this.avt(sp, 'Stop');
        sp.tilstand = 'STOPPED';
        return;
      case 'release':
        // Slutt å caste: stopp og glem køen.
        sp.gen++;
        Object.assign(sp, { ko: [], naa: null, neste: null, egenStopp: true });
        await this.avt(sp, 'Stop').catch(() => undefined);
        sp.tilstand = 'STOPPED';
        return;
      default: throw new Error(`Ukjent handling: ${action}`);
    }
  }

  async status(id: string): Promise<OutputStatus> {
    const sp = await this.spiller(id);
    await this.tikk(sp);
    return {
      playing: sp.tilstand === 'PLAYING' || sp.tilstand === 'TRANSITIONING',
      positionSec: sp.pos,
      durationSec: sp.varighet,
      index: sp.index,
      volume: sp.volum,
      ...(!sp.ko.length && sp.ekstern),
    };
  }
}
