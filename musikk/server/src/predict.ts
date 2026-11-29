import type { Db } from './db.js';
import { normalize, type Library } from './library.js';
import type { ArtistRelated, RemoteItem } from './ytmusic.js';

// «Smart nedlasting»: forutsier hva du vil høre på de neste dagene og ukene, og ber Yubal laste det
// ned på forhånd, så det alltid ligger i Navidrome når du vil ha det.
//
// 1. Smaksprofil: hvem du har hørt på (nylig teller mest, halvert hver 14. dag), hvem som ligger i
//    spillelistene dine, og favorittene dine.
// 2. Dypere: de mest spilte sangene til artistene du hører mest på, som du ikke har ennå.
// 3. Bredere: artister som fans av dine artister også liker («Fans liker også» på YouTube Music).
//    En artist som dukker opp hos flere av dine artister (f.eks. både Linkin Park og Metallica)
//    får høyere poeng – det er «sjangeren» din, funnet uten at noen har merket den.
// 4. Spillelister: når du legger en sang i en spilleliste, hentes mer fra den artisten med en gang.

export interface PredictPick {
  title: string;
  artist: string;
  url: string;
  kind: 'song' | 'album';
  thumbnail?: string;
  /** Hvorfor: «Du hører mye på Metallica» / «Fans av Linkin Park og Metallica liker Disturbed». */
  reason: string;
  score: number;
  at: string;
}

export interface PredictState {
  running: boolean;
  startedAt?: string;
  finishedAt?: string;
  error?: string;
  /** Artistene profilen bygger på, med vekt. */
  profile: { artist: string; weight: number }[];
  /** Det som ble sendt til Yubal (nyeste først, de siste 200). */
  picks: PredictPick[];
}

export interface PredictDeps {
  /** Hvem forslagene er for (egen smaksprofil og egne forslag per bruker). Utelatt: admin (id 1). */
  userId?: number;
  /** Brukerens egne spillelister (teller med i smaksprofilen). */
  playlists?: () => Promise<{ id: string; sourceId: string; smart?: boolean }[]>;
  /** Ta med favorittene i kildene (bare admin). */
  sourceStars?: boolean;
  related: (artist: string) => Promise<ArtistRelated | null>;
  /** Send til Yubal. */
  queue: (item: RemoteItem, reason: string) => Promise<void>;
  /** Lenker som allerede er sendt til Yubal. */
  requested: () => Set<string>;
  /** Pause mellom kall til YouTube Music (0 i tester). */
  delayMs?: number;
}

export interface PredictOptions {
  /** Maks antall nye sanger per døgn. */
  perDay: number;
  /** Hent også et helt album fra artistene du hører mest på. */
  albums: boolean;
}

const HALF_LIFE_DAYS = 14;

/** «Linkin Park feat. Jay-Z» / «A & B» / «A, B» → «Linkin Park». */
export const mainArtist = (a: string) => a.split(/\s+(?:feat\.?|ft\.?|featuring|with|x|&|og|and)\s+|\s*[,;/]\s*/i)[0].trim();

export class Predictor {
  state: PredictState = { running: false, profile: [], picks: [] };

  constructor(private db: Db, private library: Library, private deps: PredictDeps) {
    const saved = db.getSetting(this.key);
    if (saved) {
      try { this.state = { ...JSON.parse(saved), running: false }; } catch { /* ny start */ }
    }
  }

  private save() {
    this.db.setSetting(this.key, JSON.stringify({ ...this.state, running: false }));
  }

  private get key() {
    const u = this.deps.userId ?? 1;
    return u === 1 ? 'predictState' : `predictState:${u}`;
  }

  private wait = () => new Promise((r) => setTimeout(r, this.deps.delayMs ?? 400));

  /** Hvor mange som er sendt det siste døgnet. */
  usedToday(): number {
    const since = Date.now() - 86400_000;
    return this.state.picks.filter((p) => Date.parse(p.at) > since).length;
  }

  /** Smaksprofilen: artist → vekt. */
  async profile(): Promise<Map<string, { name: string; weight: number }>> {
    const w = new Map<string, { name: string; weight: number }>();
    const add = (artist: string, x: number) => {
      const name = mainArtist(artist);
      const k = normalize(name);
      if (!k || k === 'ukjent' || k === 'unknown artist' || k === 'various artists') return;
      const e = w.get(k) ?? { name, weight: 0 };
      e.weight += x;
      w.set(k, e);
    };
    // Avspillinger de siste 120 dagene, minutter × halveringsfaktor.
    const since = new Date(Date.now() - 120 * 86400_000).toISOString();
    const rows = this.db.sql
      .prepare("SELECT artist, played_ms, played_at FROM plays WHERE played_at >= ? AND user_id = ? AND source_id != 'podcast'")
      .all(since, this.deps.userId ?? 1) as { artist: string; played_ms: number; played_at: string }[];
    const now = Date.now();
    for (const r of rows) {
      const ageDays = (now - Date.parse(r.played_at)) / 86400_000;
      add(r.artist, (r.played_ms / 60_000) * Math.pow(0.5, ageDays / HALF_LIFE_DAYS));
    }
    // Spillelister og favoritter: det du har valgt selv teller også.
    try {
      const playlists = this.deps.playlists ? await this.deps.playlists() : (await this.library.playlists()).playlists;
      for (const p of playlists.filter((x) => !x.smart).slice(0, 40)) {
        const full = await this.library.source(p.sourceId).playlist(p.id.slice(p.sourceId.length + 1)).catch(() => null);
        for (const t of full?.tracks ?? []) add(t.artist, 1.5);
      }
    } catch { /* kildene svarer ikke: bare avspillinger */ }
    if (this.deps.sourceStars !== false) {
      try {
        const { tracks } = await this.library.starred();
        for (const t of tracks) add(t.artist, 2);
      } catch { /* ingen favoritter */ }
    }
    // Favorittene du har satt i appen.
    try {
      const favs = this.db.favorites(this.deps.userId ?? 1) as { artist?: string }[];
      for (const t of favs) if (t.artist) add(t.artist, 2);
    } catch { /* ingen */ }
    return w;
  }

  /** Har vi sangen allerede i en av kildene? */
  private async have(item: RemoteItem): Promise<boolean> {
    const r = await this.library.search(`${mainArtist(item.artist)} ${item.title}`, 8).catch(() => null);
    const t = normalize(item.title.replace(/\s*[([].*?(remaster|live|version|edit|mono|stereo).*?[)\]]/gi, ''));
    const a = normalize(mainArtist(item.artist));
    const list = item.kind === 'album' ? r?.albums ?? [] : r?.tracks ?? [];
    return list.some((x) => normalize(mainArtist(x.artist)) === a && normalize(x.title).startsWith(t));
  }

  /** Hele runden: profil → kandidater → de beste innenfor dagens kvote sendes til Yubal. */
  async run(opts: PredictOptions): Promise<PredictPick[]> {
    if (this.state.running) return [];
    this.state = { ...this.state, running: true, startedAt: new Date().toISOString(), error: undefined };
    try {
      const prof = await this.profile();
      const seeds = [...prof.values()].sort((a, b) => b.weight - a.weight).slice(0, 10);
      this.state.profile = seeds.map((s) => ({ artist: s.name, weight: Math.round(s.weight * 10) / 10 }));
      if (!seeds.length) return [];
      const max = seeds[0].weight;
      const known = new Set(prof.keys());

      const cands = new Map<string, { item: RemoteItem; score: number; reason: string; from: Set<string> }>();
      const consider = (item: RemoteItem, score: number, reason: string, from?: string) => {
        const k = `${normalize(mainArtist(item.artist))}|${normalize(item.title)}`;
        const e = cands.get(k);
        if (e) {
          e.score += score;
          if (from) e.from.add(from);
        } else cands.set(k, { item, score, reason, from: new Set(from ? [from] : []) });
      };

      for (const [i, seed] of seeds.entries()) {
        const w = seed.weight / max; // 0–1
        const rel = await this.deps.related(seed.name).catch(() => null);
        await this.wait();
        if (!rel) continue;
        // Dypere: toppsangene til artisten.
        rel.songs.slice(0, 6).forEach((s, j) => consider(s, w * (1 - j * 0.1), `Du hører mye på ${seed.name}`));
        if (opts.albums && i < 2 && rel.albums[0]) consider(rel.albums[0], w * 0.9, `Mest populære album fra ${seed.name}`);
        // Bredere: lignende artister (bare for de fem viktigste, så det ikke blir for mange kall).
        if (i >= 5) continue;
        for (const [k, simName] of rel.similar.slice(0, 4).entries()) {
          const sim = await this.deps.related(simName).catch(() => null);
          await this.wait();
          if (!sim) continue;
          const fresh = !known.has(normalize(simName));
          sim.songs.slice(0, 3).forEach((s, j) =>
            consider(s, w * (fresh ? 0.6 : 0.8) * (1 - k * 0.12) * (1 - j * 0.15), `Fans av ${seed.name} liker ${sim.name}`, seed.name),
          );
        }
      }

      // Når samme artist anbefales via flere av dine artister, nevn dem.
      for (const c of cands.values()) {
        if (c.from.size > 1) {
          const names = [...c.from].slice(0, 3);
          c.reason = `Fans av ${names.slice(0, -1).join(', ')} og ${names.at(-1)} liker ${mainArtist(c.item.artist)}`;
        }
      }

      const requested = this.deps.requested();
      const budget = Math.max(0, opts.perDay - this.usedToday());
      const perArtist = new Map<string, number>();
      const picks: PredictPick[] = [];
      for (const c of [...cands.values()].sort((a, b) => b.score - a.score)) {
        if (picks.length >= budget) break;
        if (requested.has(c.item.url)) continue;
        const ak = normalize(mainArtist(c.item.artist));
        if ((perArtist.get(ak) ?? 0) >= 3) continue;
        if (await this.have(c.item)) continue;
        await this.deps.queue(c.item, c.reason).catch(() => undefined);
        perArtist.set(ak, (perArtist.get(ak) ?? 0) + 1);
        picks.push({ title: c.item.title, artist: c.item.artist, url: c.item.url, kind: c.item.kind, thumbnail: c.item.thumbnail, reason: c.reason, score: Math.round(c.score * 100) / 100, at: new Date().toISOString() });
      }
      this.state.picks = [...picks, ...this.state.picks].slice(0, 200);
      return picks;
    } catch (err) {
      this.state.error = (err as Error).message;
      return [];
    } finally {
      this.state.running = false;
      this.state.finishedAt = new Date().toISOString();
      this.save();
    }
  }

  /**
   * Du la nye sanger i en spilleliste: hent mer fra de artistene (toppsanger, og et album om det er på),
   * så spillelista kan vokse av seg selv.
   */
  async fromPlaylist(artists: string[], opts: PredictOptions): Promise<PredictPick[]> {
    const uniq = [...new Map(artists.map((a) => [normalize(mainArtist(a)), mainArtist(a)])).values()].slice(0, 3);
    const requested = this.deps.requested();
    const picks: PredictPick[] = [];
    let budget = Math.max(0, opts.perDay - this.usedToday());
    for (const name of uniq) {
      if (budget <= 0) break;
      const rel = await this.deps.related(name).catch(() => null);
      await this.wait();
      if (!rel) continue;
      const items = [...rel.songs.slice(0, 5), ...(opts.albums && rel.albums[0] ? [rel.albums[0]] : [])];
      let n = 0;
      for (const item of items) {
        if (budget <= 0 || n >= 3) break;
        if (requested.has(item.url) || (await this.have(item))) continue;
        const reason = `Du la ${rel.name} i en spilleliste`;
        await this.deps.queue(item, reason).catch(() => undefined);
        picks.push({ title: item.title, artist: item.artist, url: item.url, kind: item.kind, thumbnail: item.thumbnail, reason, score: 1, at: new Date().toISOString() });
        n++;
        budget--;
      }
    }
    if (picks.length) {
      this.state.picks = [...picks, ...this.state.picks].slice(0, 200);
      this.save();
    }
    return picks;
  }
}
