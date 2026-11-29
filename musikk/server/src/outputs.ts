/**
 * Avspillingsenheter: spill fra Klang på Squeezebox-spillere og Skjold-enheter (S1, Node, Touch, Røst …).
 *
 * Alt går gjennom Lyrion Music Server (LMS), som alle disse spillerne er koblet til (squeezelite).
 * Lyrion styrer køen selv, så musikken går videre også når telefonen sover.
 * Skjold-enhetenes egne API (port 8765) brukes bare for navn og produkt: GET /api/status gir
 * {name, product, lyrion_player}, og GET /api/rom gir de andre Skjold-enhetene på nettet (mDNS på Pi-ene).
 */

export interface Output {
  id: string; // lms:<playerid>
  name: string;
  kind: 'skjold' | 'squeezebox';
  /** Skjold-produkt (s1, node, touch, rost, core …) eller Squeezebox-modell. */
  product?: string;
  model?: string;
  connected: boolean;
  playing: boolean;
}

export interface OutputStatus {
  playing: boolean;
  positionSec: number;
  durationSec: number;
  index: number;
  volume: number;
  title?: string;
  artist?: string;
}

type FetchLike = typeof fetch;

const norm = (u: string) => u.trim().replace(/\/+$/, '');
const withScheme = (u: string, port: number) => (/^https?:\/\//.test(u) ? u : `http://${u}${/:\d+$/.test(u) ? '' : `:${port}`}`);

// Felles for alle Lyrion-objekter (serveren lager et nytt per forespørsel):
// hvilken kø som gjelder per spiller, og hva spilleren holdt på med før du begynte å caste til den.
const generation = new Map<string, number>();
const beforeCast = new Map<string, { wasPlaying: boolean; saved: boolean }>();
const savedName = (player: string) => `skjold-for-cast-${player.replace(/[^a-z0-9]/gi, '')}`;

export class Lyrion {
  constructor(private base: string, private fetchImpl: FetchLike = fetch) {
    this.base = norm(withScheme(base, 9000));
  }

  async rpc<T = any>(player: string, cmd: (string | number)[]): Promise<T> {
    const res = await this.fetchImpl(`${this.base}/jsonrpc.js`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 1, method: 'slim.request', params: [player, cmd.map(String)] }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Lyrion svarte ${res.status}`);
    return ((await res.json()) as { result: T }).result;
  }

  async players(): Promise<{ playerid: string; name: string; model?: string; modelname?: string; isplaying?: number; connected?: number }[]> {
    const r = await this.rpc<{ players_loop?: any[] }>('', ['players', 0, 100]);
    return r.players_loop ?? [];
  }


  /**
   * Start avspilling raskt: sangen du står på spilles med én gang, og resten av køen legges inn i
   * bakgrunnen (før kunne det ta mange sekunder å legge inn hundrevis av sanger først).
   * Enhetens kø starter på `index`, så appen regner enhetens plass + index.
   */
  async playQueue(player: string, items: { url: string; title: string }[], index: number, startSec = 0): Promise<{ base: number }> {
    const i = Math.max(0, Math.min(index, items.length - 1));
    // Første gang du caster til spilleren: husk hva den spilte (f.eks. en radiokanal), så den kan gå
    // tilbake til det når du slutter å caste.
    if (!beforeCast.has(player)) {
      try {
        const st = await this.rpc<{ mode?: string; playlist_tracks?: number | string }>(player, ['status', '-', 1]);
        const saved = Number(st.playlist_tracks ?? 0) > 0;
        if (saved) await this.rpc(player, ['playlist', 'save', savedName(player), 'silent:1']);
        beforeCast.set(player, { wasPlaying: st.mode === 'play', saved });
      } catch {
        beforeCast.set(player, { wasPlaying: false, saved: false });
      }
    }
    const gen = (generation.get(player) ?? 0) + 1;
    generation.set(player, gen);
    await this.rpc(player, ['playlist', 'play', items[i].url, items[i].title]);
    if (startSec > 3) {
      // Hopp til der du var når sangen har begynt å laste.
      setTimeout(() => { if (generation.get(player) === gen) this.rpc(player, ['time', Math.floor(startSec)]).catch(() => undefined); }, 700);
    }
    void (async () => {
      for (const it of items.slice(i + 1)) {
        if (generation.get(player) !== gen) return; // en ny kø har overtatt
        await this.rpc(player, ['playlist', 'add', it.url, it.title]).catch(() => undefined);
      }
    })();
    return { base: i };
  }

  /** Legg én sang i køen: rett etter den som spilles (next) eller sist. */
  async add(player: string, item: { url: string; title: string }, next: boolean) {
    await this.rpc(player, ['playlist', next ? 'insert' : 'add', item.url, item.title]);
  }

  async control(player: string, action: string, value?: number) {
    switch (action) {
      case 'play': return this.rpc(player, ['pause', 0]);
      case 'pause': return this.rpc(player, ['pause', 1]);
      case 'toggle': return this.rpc(player, ['pause']);
      case 'next': return this.rpc(player, ['playlist', 'index', '+1']);
      case 'previous': return this.rpc(player, ['playlist', 'index', '-1']);
      case 'seek': return this.rpc(player, ['time', value ?? 0]);
      case 'volume': return this.rpc(player, ['mixer', 'volume', Math.round(Math.max(0, Math.min(100, value ?? 50)))]);
      case 'index': return this.rpc(player, ['playlist', 'index', value ?? 0]);
      case 'stop': return this.rpc(player, ['stop']);
      case 'release': return this.release(player);
      default: throw new Error(`Ukjent handling: ${action}`);
    }
  }

  /**
   * Slutt å caste: stopp det appen sendte, og gå tilbake til det spilleren holdt på med før
   * (samme kø og sang; spilte den, fortsetter den å spille). Hadde den ingenting, blir den stille.
   */
  async release(player: string) {
    generation.set(player, (generation.get(player) ?? 0) + 1); // stopp køen som legges inn i bakgrunnen
    const before = beforeCast.get(player);
    beforeCast.delete(player);
    await this.rpc(player, ['stop']);
    if (before?.saved) {
      await this.rpc(player, ['playlist', 'resume', savedName(player), 'wipePlaylist:1', `noplay:${before.wasPlaying ? 0 : 1}`]);
    } else {
      await this.rpc(player, ['playlist', 'clear']);
    }
  }

  async status(player: string): Promise<OutputStatus> {
    const r = await this.rpc<any>(player, ['status', '-', 1, 'tags:al']);
    const cur = r.playlist_loop?.[0] ?? {};
    return {
      playing: r.mode === 'play',
      positionSec: Number(r.time ?? 0),
      durationSec: Number(r.duration ?? cur.duration ?? 0),
      index: Number(r.playlist_cur_index ?? 0),
      volume: Number(r['mixer volume'] ?? 0),
      title: cur.title,
      artist: cur.artist,
    };
  }
}

/** En Skjold-enhet: navn, produkt og hvilken Lyrion-spiller den er. */
export interface SkjoldInfo { base: string; name: string; product?: string; lyrionPlayer?: string; id?: string }

export async function skjoldInfo(base: string, fetchImpl: FetchLike = fetch): Promise<SkjoldInfo | null> {
  const b = norm(withScheme(base, 8765));
  try {
    const res = await fetchImpl(`${b}/api/status`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const s = (await res.json()) as Record<string, any>;
    return { base: b, name: String(s.name ?? 'Skjold'), product: s.product ? String(s.product) : undefined, lyrionPlayer: s.lyrion_player ? String(s.lyrion_player).toLowerCase() : undefined, id: s.id };
  } catch {
    return null;
  }
}

/** Finn alle Skjold-enheter ut fra én eller flere kjente: hver Skjold kjenner de andre (mDNS på Pi-en). */
export async function discoverSkjold(seeds: string[], fetchImpl: FetchLike = fetch): Promise<SkjoldInfo[]> {
  const bases = new Set(seeds.map((s) => norm(withScheme(s, 8765))));
  await Promise.all(
    [...bases].map(async (b) => {
      try {
        const res = await fetchImpl(`${b}/api/rom`, { signal: AbortSignal.timeout(4000) });
        const r = (await res.json()) as { rom?: { base?: string }[] };
        for (const p of r.rom ?? []) if (p.base) bases.add(norm(p.base));
      } catch {
        // enheten svarer ikke
      }
    }),
  );
  const infos = await Promise.all([...bases].map((b) => skjoldInfo(b, fetchImpl)));
  return infos.filter((x): x is SkjoldInfo => Boolean(x));
}

const SKJOLD_NAMES: Record<string, string> = { s1: 'Skjold S1', node: 'Skjold Node', core: 'Skjold Core', touch: 'Skjold Touch', rost: 'Skjold Røst', røst: 'Skjold Røst', hub: 'Skjold Hub', kassett: 'Skjold Kassett' };
export const skjoldProductName = (p?: string) => (p ? SKJOLD_NAMES[p.toLowerCase()] ?? `Skjold ${p}` : 'Skjold');

/** Alle spillere fra Lyrion, med Skjold-navn og -produkt der vi kjenner dem igjen. */
export async function listOutputs(lms: Lyrion, skjold: SkjoldInfo[]): Promise<Output[]> {
  const players = await lms.players();
  const byPlayer = new Map(skjold.filter((s) => s.lyrionPlayer).map((s) => [s.lyrionPlayer!, s]));
  return players.map((p) => {
    const sk = byPlayer.get(String(p.playerid).toLowerCase());
    // Røst-høyttalerne og Skjold-squeezelite kjennes også igjen på navnet.
    const looksSkjold = /skjold|røst|rost/i.test(p.name ?? '');
    const product = sk?.product ?? (/røst|rost/i.test(p.name ?? '') ? 'rost' : undefined);
    return {
      id: `lms:${p.playerid}`,
      name: sk?.name ?? p.name ?? 'Spiller',
      kind: sk || looksSkjold ? 'skjold' : 'squeezebox',
      product,
      model: p.modelname ?? p.model,
      connected: p.connected !== 0,
      playing: p.isplaying === 1,
    };
  });
}
