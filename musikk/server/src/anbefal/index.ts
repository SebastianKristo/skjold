import type { Db } from '../db.js';
import type { Track } from '../types.js';
import { anbefal, type Forslag, type Kandidat, type Valg } from './motor.js';
import { sangNokkel } from './nokkel.js';
import { byggProfil, type Lytting, type Profil, type SangInfo } from './signaler.js';

export * from './motor.js';
export * from './nokkel.js';
export * from './signaler.js';

// Koblingen mellom motoren og serveren: leser lytteloggen og favorittene til én bruker fra
// databasen, bygger smaksprofilen og holder den i minnet til det kommer nye avspillinger.
// Brukerne er helt adskilt: profilen bygges bare av brukerens egne data.

interface PlayRad {
  track_id: string; source_id: string; title: string; artist: string; album: string | null; album_id: string | null;
  cover_id: string | null; genre: string | null; year: number | null; duration_ms: number | null; played_ms: number; played_at: string;
}

/** Sangen i en avspillingsrad, som `Track`. */
export const sangFraRad = (r: PlayRad): Track & SangInfo => ({
  id: r.track_id, sourceId: r.source_id, title: r.title, artist: r.artist,
  album: r.album ?? undefined, albumId: r.album_id ?? undefined, coverId: r.cover_id ?? undefined,
  genre: r.genre ?? undefined, year: r.year ?? undefined, durationMs: r.duration_ms ?? undefined,
});

const TTL = 15 * 60_000;

export interface AnbefalerDeps {
  /** Sangene i brukerens egne spillelister (hentes i bakgrunnen og huskes en halvtime). */
  spillelister?: (userId: number) => Promise<SangInfo[][]>;
}

export class Anbefaler {
  private cache = new Map<number, { versjon: string; at: number; profil: Profil }>();
  private lister = new Map<number, { at: number; v: SangInfo[][]; henter?: Promise<void> }>();

  constructor(private db: Db, private deps: AnbefalerDeps = {}) {}

  /** Endres når brukeren har spilt noe nytt eller endret favorittene. */
  private versjon(userId: number): string {
    const p = this.db.sql.prepare('SELECT MAX(id) m, COUNT(*) n FROM plays WHERE user_id = ?').get(userId) as { m: number | null; n: number };
    const f = this.db.sql.prepare('SELECT COUNT(*) n, MAX(added_at) a FROM favorites WHERE user_id = ?').get(userId) as { n: number; a: string | null };
    const l = this.lister.get(userId)?.at ?? 0;
    return `${p.m ?? 0}:${p.n}:${f.n}:${f.a ?? ''}:${l}`;
  }

  private spillelister(userId: number): SangInfo[][] {
    const e = this.lister.get(userId);
    if (this.deps.spillelister && (!e || (Date.now() - e.at > 30 * 60_000 && !e.henter))) {
      const ny = { at: e?.at ?? 0, v: e?.v ?? [], henter: undefined as Promise<void> | undefined };
      ny.henter = this.deps.spillelister(userId)
        .then((v) => { this.lister.set(userId, { at: Date.now(), v }); })
        .catch(() => { this.lister.set(userId, { at: Date.now(), v: ny.v }); });
      this.lister.set(userId, ny);
    }
    return this.lister.get(userId)?.v ?? [];
  }

  /** Vent på spillelistene (brukes i tester og når profilen bygges første gang). */
  async klar(userId: number): Promise<void> {
    this.spillelister(userId);
    await this.lister.get(userId)?.henter;
  }

  /** Lytteloggen til brukeren (siste år, uten podkaster). */
  lyttinger(userId: number): Lytting[] {
    const since = new Date(Date.now() - 365 * 86400_000).toISOString();
    const rows = this.db.sql
      .prepare(
        `SELECT track_id, source_id, title, artist, album, album_id, cover_id, genre, year, duration_ms, played_ms, played_at FROM plays
         WHERE user_id = ? AND played_at >= ? AND source_id != 'podcast' ORDER BY played_at DESC LIMIT 60000`,
      )
      .all(userId, since) as unknown as PlayRad[];
    return rows.map((r) => ({ sang: sangFraRad(r), playedMs: r.played_ms, playedAt: Date.parse(r.played_at) }));
  }

  profil(userId: number): Profil {
    const lister = this.spillelister(userId);
    const versjon = this.versjon(userId);
    const hit = this.cache.get(userId);
    if (hit && hit.versjon === versjon && Date.now() - hit.at < TTL) return hit.profil;
    const favoritter = (this.db.favorites(userId) as Track[]).filter((t) => t?.title && t?.artist) as SangInfo[];
    const profil = byggProfil({ lyttinger: this.lyttinger(userId), favoritter, spillelister: lister });
    this.cache.set(userId, { versjon, at: Date.now(), profil });
    return profil;
  }

  /** Alle sangene brukeren har hørt eller lagt som favoritt (kjente kandidater, uten kall til kildene). */
  kjente(userId: number): (Track & SangInfo)[] {
    const p = this.profil(userId);
    return [...p.sanger.values()].filter((s) => s.info.id && s.info.sourceId !== 'podcast').map((s) => ({ sourceId: s.info.id.split(':')[0], ...s.info }) as Track & SangInfo);
  }

  anbefal<T extends SangInfo>(userId: number, kandidater: Kandidat<T>[], valg: Valg): Forslag<T>[] {
    return anbefal(this.profil(userId), kandidater, valg);
  }

  /** Sanger brukeren har hørt sammen med frøene (samme økt/spilleliste), med vekt. */
  hortSammen(userId: number, fro: SangInfo[], maks = 40): (Track & SangInfo)[] {
    const p = this.profil(userId);
    const vekt = new Map<string, number>();
    for (const f of fro) {
      for (const [k, w] of p.sammenSang.get(sangNokkel(f.artist, f.title)) ?? []) vekt.set(k, (vekt.get(k) ?? 0) + w);
    }
    return [...vekt.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, maks)
      .map(([k]) => p.sanger.get(k)?.info)
      .filter((s): s is SangInfo => Boolean(s?.id))
      .map((s) => ({ sourceId: s.id.split(':')[0], ...s }) as Track & SangInfo);
  }

  /**
   * Artistene brukeren hører mest på (etter smak, med hopp trukket fra).
   * `bareSpilt`: bare avspillingene, uten favoritter og spillelister (når den som spør teller dem selv).
   */
  toppArtister(userId: number, n = 10, bareSpilt = false): { navn: string; vekt: number }[] {
    const p = this.profil(userId);
    return [...p.artister.values()]
      .map((a) => ({ navn: a.navn, vekt: (bareSpilt ? a.spilt : a.pos) - a.neg * 0.75 }))
      .filter((a) => a.vekt > 0)
      .sort((a, b) => b.vekt - a.vekt)
      .slice(0, n);
  }

  glem(userId?: number) {
    if (userId === undefined) this.cache.clear();
    else this.cache.delete(userId);
  }
}
