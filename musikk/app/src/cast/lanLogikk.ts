import type { Track, Output, OutputStatus } from '../types';

// Utganger på nettet appen er på (som Cast og Spotify Connect): ren logikk uten React Native, så den kan testes i Node.
// Appen finner Skjold-enhetene (mDNS _kipultamp._tcp, port 8765) og Lyrion (mDNS _slimhttp._tcp, UDP 3483), spør
// Lyrion om spillerne og styrer dem direkte med JSON-RPC. Lyden hentes fra Musikk-serveren med et lydtoken
// (POST /api/outputs/lydadresser), slik serveren gjør det for sine egne utganger.

type FetchLike = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export const SKJOLD_MDNS = '_kipultamp._tcp';
export const LYRION_MDNS = '_slimhttp._tcp';

export type Tjeneste = { type: string; name: string; host: string; port: number; txt?: Record<string, string> };
export type UdpLyrion = { host: string; port: number; name?: string };
type Spiller = { playerid: string; name?: string; model?: string; modelname?: string; isplaying?: number; connected?: number; ip?: string };
type SkjoldStatus = { name?: string; product?: string; lyrion_player?: string; lyrion_server?: string; rom?: string };

// Bruk også rom som allerede er lagt til, når Bonjour mangler.
// Bare svar fra enheten og Lyrion gir spillere i listen.
export function medHuskedeRom(tjenester: Tjeneste[], rom: { vert: string; navn: string }[]): Tjeneste[] {
  const ut = [...tjenester];
  const sett = new Set(ut.filter(t => t.type.startsWith(SKJOLD_MDNS)).map(t => vert(t.host) + ':' + t.port));
  for (const r of rom) {
    if (sett.has(r.vert)) continue;
    const m = /^(\[[a-f0-9:.%]+\]|[a-z0-9.-]+):(\d{1,5})$/i.exec(r.vert);
    if (!m || +m[2] < 1 || +m[2] > 65535) continue;
    sett.add(r.vert);
    ut.push({ type: SKJOLD_MDNS, host: m[1], port: +m[2], name: r.navn });
  }
  return ut;
}

/** id for en utgang på dette nettet: «lan:<lyrion>#<spiller>». */
export const lanId = (lyrion: string, player: string) => `lan:${lyrion}#${player}`;
export const isLan = (id: string) => id.startsWith('lan:');
export function parseLanId(id: string): { lyrion: string; player: string } | null {
  if (!isLan(id)) return null;
  const i = id.lastIndexOf('#');
  if (i < 0) return null;
  const lyrion = id.slice(4, i);
  const player = id.slice(i + 1);
  return /^https?:\/\/[^/\s?#]+(?:\/api\/lms\/rpc)?$/.test(lyrion) && player ? { lyrion, player } : null;
}

const broSti = '/api/lms/rpc';
const vert = (h: string) => (h.includes(':') && !h.startsWith('[') ? `[${h}]` : h);
// React Native har ikke alltid AbortSignal.timeout. Avbryt også når en gammel
// Lyrion-adresse ikke svarer, slik at vi kommer videre til Skjold-enheten.
async function medFrist<T>(ms: number, kall: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const kontroll = new AbortController();
  const timer = setTimeout(() => kontroll.abort(), ms);
  try { return await kall(kontroll.signal); }
  finally { clearTimeout(timer); }
}

/** JSON-RPC mot Lyrion på dette nettet. */
export async function lyrionRpc<T = any>(fetchImpl: FetchLike, lyrion: string, player: string, cmd: (string | number)[], ms = 5000): Promise<T> {
  const bro = lyrion.endsWith(broSti);
  return medFrist(ms, async signal => {
    const res = await fetchImpl(bro ? lyrion : `${lyrion}/jsonrpc.js`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bro ? { player, cmd } : { id: 1, method: 'slim.request', params: [player, cmd.map(String)] }),
      signal,
    });
    if (!res.ok) throw new Error(`Lyrion svarte ${res.status}`);
    return ((await res.json()) as { result: T }).result;
  });
}

const SKJOLD_NAVN: Record<string, string> = { generisk: 'Skjold Generisk', generic: 'Skjold Generisk', 'røst': 'Skjold Røst', s1: 'Skjold S1', node: 'Skjold Node', core: 'Skjold Core', touch: 'Skjold Touch', rost: 'Skjold Røst', hub: 'Skjold Hub' };

/**
 * Bygg lista «På dette nettet» av det appen fant: Skjold-enhetene (spør /api/status for navn og hvilken Lyrion de
 * bruker), Lyrion fra mDNS og UDP, og spillerne hver Lyrion har. Bare det appen fant, ingen skanning av nettet.
 */
export async function utgangerPaNettet(fetchImpl: FetchLike, tjenester: Tjeneste[], udp: UdpLyrion[], ms = 2500, direkteAdresse?: string): Promise<Output[]> {
  const lyrioner = new Set<string>();
  if (direkteAdresse) lyrioner.add(direkteAdresse);
  for (const t of tjenester) {
    const web = t.type.startsWith('_http._tcp') && /lyrion|squeezebox|logitech media server|slimserver/i.test(t.name);
    if (web || t.type.startsWith(LYRION_MDNS)) lyrioner.add(`http://${vert(t.host)}:${t.port}`);
  }
  for (const u of udp) lyrioner.add(`http://${vert(u.host)}:${u.port}`);

  // Skjold-enhetene: navn, rom og hvilken Lyrion-spiller de er.
  const skjold = (await Promise.all(
    tjenester.filter((t) => t.type.startsWith(SKJOLD_MDNS)).map(async (t) => {
      try {
        const s = await medFrist(ms, async signal => {
          const res = await fetchImpl(`http://${vert(t.host)}:${t.port}/api/status`, { signal });
          return res.ok ? await res.json() as SkjoldStatus : null;
        });
        if (!s) return null;
        if (s.lyrion_server && /^[\w.-]+:\d+$/.test(s.lyrion_server)) {
          const [h, p] = s.lyrion_server.split(':');
          // 127.0.0.1 er enheten selv.
          lyrioner.add(`http://${h === '127.0.0.1' || h === 'localhost' ? vert(t.host) : h}:${p}`);
        }
        return { bro: `http://${vert(t.host)}:${t.port}${broSti}`, host: t.host, name: s.name || t.txt?.name || t.name, product: s.product || t.txt?.product, player: s.lyrion_player?.toLowerCase(), room: s.rom || s.name || t.name };
      } catch {
        return { bro: undefined, host: t.host, name: t.txt?.name || t.name, product: t.txt?.product, player: undefined, room: t.name };
      }
    }),
  )).filter((x): x is NonNullable<typeof x> => Boolean(x));

  async function hentSpillere(lyrion: string) {
    try {
      const r = await lyrionRpc<{ players_loop?: Spiller[] }>(fetchImpl, lyrion, '', ['players', 0, 100], ms);
      return { lyrion, spillere: Array.isArray(r.players_loop) ? r.players_loop : [] };
    } catch (e) {
      if (lyrion === direkteAdresse) {
        if (e instanceof Error && /^Lyrion svarte (401|403)$/.test(e.message)) throw Error('Lyrion krever innlogging eller nekter tilgang.');
        throw Error('Fikk ikke kontakt med Lyrion. Sjekk adressen, Wi-Fi og tilgang til lokalt nettverk.');
      }
      return { lyrion, spillere: [] as Spiller[] };
    }
  }
  const direkte = await Promise.all([...lyrioner].map(hentSpillere));
  // Bruk enhetens egen bro når telefonen ikke ser spilleren direkte på Lyrion.
  const aktive = new Set(direkte.flatMap(r => r.spillere.filter(p => Number(p.connected) !== 0).map(p => String(p.playerid).toLowerCase())));
  const broer = skjold.flatMap(s => s.bro && (!s.player || !aktive.has(s.player)) ? [s.bro] : []);
  const perLyrion = [...direkte, ...await Promise.all([...new Set(broer)].map(hentSpillere))];

  const ut = new Map<string, Output>();
  for (const { lyrion, spillere } of perLyrion) {
    for (const p of spillere) {
      const pid = String(p.playerid).toLowerCase();
      if (!p.playerid || ut.get(pid)?.connected || (ut.has(pid) && Number(p.connected) === 0)) continue;
      const ip = /^(\d{1,3}(?:\.\d{1,3}){3})/.exec(String(p.ip ?? ''))?.[1];
      const sk = skjold.find((s) => s.player === pid) ?? (ip ? skjold.find((s) => !s.player && s.host === ip) : undefined);
      const radio = /^(baby|radio|(logitech )?squeezebox radio)$/i.test(p.model || '') ||
        /^(logitech )?squeezebox radio$/i.test(p.modelname || '');
      const navnSkjold = !radio && /skjold|røst|rost/i.test(p.name ?? '');
      ut.set(pid, {
        id: lanId(lyrion, p.playerid),
        name: sk?.name ?? p.name ?? 'Spiller',
        kind: sk || navnSkjold ? 'skjold' : 'squeezebox',
        product: sk?.product ?? (/røst|rost/i.test(p.name ?? '') ? 'rost' : undefined),
        model: radio ? 'Squeezebox Radio' : p.modelname ?? p.model,
        connected: Number(p.connected) !== 0,
        playing: p.isplaying === 1,
        ...(sk?.room ? { room: sk.room } : {}),
        lan: true,
      });
    }
  }
  return [...ut.values()];
}

/** Hvilken Lyrion-spiller en utgang er (lms:<id> fra serveren, lan:<lyrion>#<id> fra appen). */
export const spillerAv = (id: string) => (isLan(id) ? parseLanId(id)?.player : id.startsWith('lms:') ? id.slice(4) : undefined)?.toLowerCase();

/**
 * Del opp i «På dette nettet» og «Hjemme» (serverens liste). Er du hjemme, er det de samme spillerne: da står de bare
 * under «Hjemme» (serveren styrer dem, med radio og alt), og «På dette nettet» viser bare det serveren ikke ser.
 */
export function delOpp(hjemme: Output[], lokale: Output[]): { lokale: Output[]; hjemme: Output[] } {
  const identitet = (o: Output) => {
    if (o.kind !== 'dlna') return spillerAv(o.id);
    const udn = o.udn || (o.id.startsWith('dlna:') ? o.id.slice(5) : '');
    return udn ? 'dlna:' + udn.replace(/^uuid:/i, '').toLowerCase() : undefined;
  };
  const tilgjengelige = new Set(lokale.filter(o => o.connected).map(identitet).filter(Boolean));
  const server = hjemme.filter(o => (o.connected && o.tilgjengelig !== false) || !tilgjengelige.has(identitet(o)));
  const kjent = new Set(server.map(identitet).filter(Boolean));
  return {
    lokale: lokale.filter(o => !kjent.has(identitet(o))),
    hjemme: server,
  };
}

export const produktNavn = (p?: string) => (p ? SKJOLD_NAVN[p.toLowerCase()] ?? `Skjold ${p}` : 'Skjold');

// Bare egne signerte musikkstrømmer har serverens MP3-reserve.
function mp3Reserve(url: string) {
  if (!/^https?:\/\/[^/]+\/api\/stream\//.test(url)) return url;
  return url.replace(/([?&])lms=1(?=&|$)/, '$1dlna=mp3');
}

/**
 * Styr en Lyrion-spiller på dette nettet direkte (samme som serverens Lyrion-klasse i musikk/server/src/outputs.ts):
 * husk hva spilleren holdt på med, spill sangen du står på med én gang og legg resten av køen inn etterpå.
 */
export class LokalLyrion {
  private generation = new Map<string, number>();
  private beforeCast = new Map<string, { wasPlaying: boolean; saved: boolean }>();
  private fetchImpl: FetchLike;
  private vent: () => Promise<void>;
  constructor(fetchImpl: FetchLike, vent = () => new Promise<void>(resolve => setTimeout(resolve, 500))) {
    this.vent = vent;
    this.fetchImpl = fetchImpl;
  }
  private savedName = (p: string) => `skjold-for-cast-${p.replace(/[^a-z0-9]/gi, '')}`;
  private rpc = <T = any>(lyrion: string, player: string, cmd: (string | number)[]) => lyrionRpc<T>(this.fetchImpl, lyrion, player, cmd);

  async playQueue(id: string, items: { url: string; title: string }[], startSec = 0): Promise<{ base: number }> {
    const o = parseLanId(id);
    if (!o) throw new Error('Ukjent enhet');
    if (!items.length) throw new Error('Ingen sanger');
    const { lyrion, player } = o;
    const gen = (this.generation.get(player) ?? 0) + 1;
    this.generation.set(player, gen);
    const aktiv = () => this.generation.get(player) === gen;
    if (!this.beforeCast.has(player)) {
      try {
        const st = await this.rpc<{ mode?: string; playlist_tracks?: number | string }>(lyrion, player, ['status', '-', 1]);
        const saved = Number(st.playlist_tracks ?? 0) > 0;
        if (saved) await this.rpc(lyrion, player, ['playlist', 'save', this.savedName(player), 'silent:1']);
        this.beforeCast.set(player, { wasPlaying: st.mode === 'play', saved });
      } catch {
        this.beforeCast.set(player, { wasPlaying: false, saved: false });
      }
    }
    if (!aktiv()) return { base: 0 };
    // LMS kvitterer før spilleren har hentet lyd. Hold resten av køen tilbake
    // til klokka faktisk går. Vent også med spoling så den ikke gir falskt treff.
    const start = async (url: string) => {
      await this.rpc(lyrion, player, ['playlist', 'play', url, items[0].title]);
      let sist: number | undefined;
      let vekket = false;
      for (let i = 0; i < 16 && aktiv(); i++) {
        await this.vent();
        if (!aktiv()) return false;
        const st = await this.rpc<{mode?: string; time?: number; power?: number}>(lyrion, player, ['status', '-', 1]);
        if (!aktiv()) return false;
        if (st.mode === 'play') {
          const tid = Number(st.time);
          if (sist != null && tid > sist) return true;
          sist = tid;
        } else {
          sist = undefined;
          if (!vekket && i >= 1 && (st.mode === 'pause' || Number(st.power) === 0)) {
            vekket = true;
            if (Number(st.power) === 0) await this.rpc(lyrion, player, ['power', 1]);
            if (aktiv()) await this.rpc(lyrion, player, ['pause', 0]);
          }
        }
      }
      return false;
    };
    let spiller = await start(items[0].url);
    const reserve = mp3Reserve(items[0].url);
    if (!spiller && aktiv() && reserve !== items[0].url) {
      spiller = await start(reserve);
      items = items.map(it => ({ ...it, url: mp3Reserve(it.url) }));
    }
    if (!aktiv()) return { base: 0 };
    if (!spiller) {
      await this.rpc(lyrion, player, ['stop']).catch(() => undefined);
      throw Error('Lyrion startet ikke avspillingen. Sjekk at Lyrion og radioen når Musikk-serveren.');
    }
    if (startSec > 3) await this.rpc(lyrion, player, ['time', Math.floor(startSec)]).catch(() => undefined);
    void (async () => {
      for (const it of items.slice(1)) {
        if (this.generation.get(player) !== gen) return;
        await this.rpc(lyrion, player, ['playlist', 'add', it.url, it.title]).catch(() => undefined);
      }
    })();
    return { base: 0 };
  }

  async add(id: string, item: { url: string; title: string }, next: boolean) {
    const o = parseLanId(id);
    if (!o) throw new Error('Ukjent enhet');
    await this.rpc(o.lyrion, o.player, ['playlist', next ? 'insert' : 'add', item.url, item.title]);
  }

  async control(id: string, action: string, value?: number) {
    const o = parseLanId(id);
    if (!o) throw new Error('Ukjent enhet');
    const { lyrion, player } = o;
    switch (action) {
      case 'play': return this.rpc(lyrion, player, ['pause', 0]);
      case 'pause': return this.rpc(lyrion, player, ['pause', 1]);
      case 'toggle': return this.rpc(lyrion, player, ['pause']);
      case 'next': return this.rpc(lyrion, player, ['playlist', 'index', '+1']);
      case 'previous': return this.rpc(lyrion, player, ['playlist', 'index', '-1']);
      case 'seek': return this.rpc(lyrion, player, ['time', value ?? 0]);
      case 'volume': return this.rpc(lyrion, player, ['mixer', 'volume', Math.round(Math.max(0, Math.min(100, value ?? 50)))]);
      case 'index': return this.rpc(lyrion, player, ['playlist', 'index', value ?? 0]);
      case 'stop':
        this.generation.set(player, (this.generation.get(player) ?? 0) + 1);
        return this.rpc(lyrion, player, ['stop']);
      case 'release': return this.release(lyrion, player);
      default: throw new Error(`Ukjent handling: ${action}`);
    }
  }

  private async release(lyrion: string, player: string) {
    this.generation.set(player, (this.generation.get(player) ?? 0) + 1);
    const before = this.beforeCast.get(player);
    this.beforeCast.delete(player);
    await this.rpc(lyrion, player, ['stop']);
    if (before?.saved) await this.rpc(lyrion, player, ['playlist', 'resume', this.savedName(player), 'wipePlaylist:1', `noplay:${before.wasPlaying ? 0 : 1}`]);
    else await this.rpc(lyrion, player, ['playlist', 'clear']);
  }

  async status(id: string): Promise<OutputStatus> {
    const o = parseLanId(id);
    if (!o) throw new Error('Ukjent enhet');
    const r = await this.rpc<any>(o.lyrion, o.player, ['status', '-', 1, 'tags:al']);
    const cur = r.playlist_loop?.[0] ?? {};
    return {
      playing: r.mode === 'play',
      ...(r.playlist_timestamp != null && { koVersjon: r.playlist_timestamp }),
      ...(Number(r.playlist_tracks) > 0 && { antall: Number(r.playlist_tracks) }),
      ...(typeof cur.title === 'string' && { title: cur.title }),
      ...(typeof cur.artist === 'string' && { artist: cur.artist }),
      positionSec: Number(r.time ?? 0),
      durationSec: Number(r.duration ?? cur.duration ?? 0),
      index: Number(r.playlist_cur_index ?? 0),
      volume: Number(r['mixer volume'] ?? 0),
    };
  }
}

type LmsSpor = { id?: number | string; title?: string; artist?: string; album?: string; url?: string; duration?: number };
type LmsSide = { playlist_loop?: LmsSpor[]; playlist_tracks?: number; playlist_cur_index?: number;
  playlist_timestamp?: number; mode?: string; time?: number; duration?: number; 'mixer volume'?: number };

// Ikke kopier signerte lydadresser fra andre brukere. Musikk lager en ny adresse med egen innlogging.
function fraLyrion(t: LmsSpor, i: number, server: string): Track {
  const adr = t.url ?? '';
  const musikk = /\/api\/stream\/([^/?#]+)/.exec(adr);
  const yt = /\/api\/yt\/lms\/([\w-]{11})\.wav/.exec(adr);
  const id = musikk ? decodeURIComponent(musikk[1]) : yt ? 'youtube:' + yt[1] : 'lyrion:' + (t.id ?? i) + ':' + i;
  const [navn, artist] = (t.title || 'Spor ' + (i + 1)).split(' – ');
  const spor: Track = { id, sourceId: id.split(':')[0], title: t.artist ? t.title || navn : navn,
    artist: t.artist || artist || '', album: t.album, durationMs: Math.max(0, Number(t.duration) || 0) * 1000 };
  if (yt) spor.url = '/api/yt/stream/' + yt[1];
  if (musikk || yt) return spor;
  if (/^file:/i.test(adr) && /^\d+$/.test(String(t.id)) && !server.endsWith(broSti)) {
    spor.url = server + '/music/' + t.id + '/download';
  } else if (/^https?:\/\/[^/?#@\s]+(?:\/[^?#\s]*)?$/i.test(adr) && !adr.includes('/api/')) {
    spor.url = adr;
  }
  return spor;
}

export async function lesSpilleko(fetchImpl: FetchLike, id: string) {
  const o = parseLanId(id);
  if (!o) throw Error('Spilleren må være på samme nett som mobilen.');
  const side = (fra: number) => lyrionRpc<LmsSide>(fetchImpl, o.lyrion, o.player, ['status', fra, 100, 'tags:aldu']);
  let r = await side(0);
  const antall = Number(r.playlist_tracks);
  const versjon = r.playlist_timestamp;
  const queue: Track[] = [];
  if (!Number.isInteger(antall) || antall < 1 || antall > 5000) throw Error('Køen er tom eller har over 5000 spor.');
  while (queue.length < antall) {
    if (queue.length) r = await side(queue.length);
    if (!r.playlist_loop?.length || r.playlist_timestamp !== versjon || Number(r.playlist_tracks) !== antall)
      throw Error('Køen ble endret. Prøv igjen.');
    for (const t of r.playlist_loop) queue.push(fraLyrion(t, queue.length, o.lyrion));
  }
  const index = Number(r.playlist_cur_index);
  if (!queue[index] || queue.length !== antall || r.mode !== 'play') throw Error('Start musikken på enheten først.');
  return { queue, index, positionSec: Math.max(0, Number(r.time) || 0), durationSec: Number(r.duration) || 0,
    volume: Math.max(0, Math.min(100, Number(r['mixer volume']) || 0)) / 100, versjon,
    flyttbar: queue.every(t => t.sourceId !== 'lyrion' || !!t.url) };
}
