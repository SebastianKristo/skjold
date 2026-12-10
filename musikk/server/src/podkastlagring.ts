/**
 * Lagre podkaster i mediemappen på serveren (KLANG_PODKAST_DIR), så Plex, Jellyfin og Lyrion også finner dem.
 *
 * - Originalformatet beholdes: lyd som MP3 eller M4A, video som MP4. Ingen omkoding. HLS (noen NRK- og
 *   Podme-episoder) settes sammen til én m4a med ffmpeg uten omkoding.
 * - Mappe: <dir>/<Podkastnavn>/<åååå-mm-dd> - <Episodetittel>.<ext>, og cover.jpg per podkast.
 * - Kø i bakgrunnen, to av gangen. Avbrutte nedlastinger startes ikke på nytt etter omstart.
 * - Automatisk lagring per podkast: «behold de N nyeste», og rydding av eldre (N og/eller X dager).
 *   Ryddingen tar bare episoder som ble lagret automatisk; de du lagrer selv blir liggende.
 */
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join, relative } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db, UserRow } from './db.js';
import { endelseFra, isoDato, trygtNavn, UA } from './mediefiler.js';
import { ffmpegRemux, type Remux } from './podmeHls.js';
import { HttpError } from './types.js';

export interface EpisodeInn {
  guid: string;
  feedUrl: string;
  title: string;
  audioUrl: string;
  publishedAt?: string;
  image?: string;
}

export interface LagretEpisode {
  guid: string;
  feedUrl: string;
  podkast: string;
  tittel: string;
  publisert: string | null;
  /** Stien inne i mediemappen. */
  fil: string;
  bytes: number;
  lagret: string;
  /** Lagret av automatikken (og kan ryddes bort av den). */
  auto: boolean;
}

export interface AutoRegel {
  feedUrl: string;
  podkast: string;
  /** Behold de N nyeste episodene. */
  behold: number;
  /** Slett (og ikke hent) episoder eldre enn så mange dager. null = ingen grense. */
  maksDager: number | null;
}

export interface Jobb {
  guid: string;
  feedUrl: string;
  podkast: string;
  tittel: string;
  status: 'kø' | 'laster' | 'ferdig' | 'feil';
  bytes: number;
  total: number | null;
  feil?: string;
  auto: boolean;
  ferdigAt?: number;
}

/** Hvor episoden lagres: <dir>/<Podkast>/<åååå-mm-dd> - <Tittel>.<ext>. */
export function episodeSti(dir: string, podkast: string, publisert: string | null | undefined, tittel: string, ext: string): string {
  return join(dir, trygtNavn(podkast, 100, 'Podkast'), `${isoDato(publisert ?? undefined)} - ${trygtNavn(tittel, 150, 'Episode')}.${ext}`);
}

/**
 * Hva automatikken skal gjøre for én podkast: hente de N nyeste (innenfor X dager) som mangler, og
 * slette automatisk lagrede som ikke lenger er blant dem. `episoder` er nyeste først.
 */
export function planlegg<E extends { guid: string; publishedAt?: string }>(
  regel: Pick<AutoRegel, 'behold' | 'maksDager'>,
  episoder: E[],
  lagrede: Pick<LagretEpisode, 'guid' | 'auto' | 'publisert'>[],
  naa = Date.now(),
): { hent: E[]; slett: string[] } {
  const grense = regel.maksDager ? naa - regel.maksDager * 86400_000 : -Infinity;
  const nyEnok = (d?: string | null) => !d || !Number.isFinite(Date.parse(d)) || Date.parse(d) >= grense;
  const onsket = episoder.filter((e) => nyEnok(e.publishedAt)).slice(0, Math.max(0, regel.behold));
  const onsketIds = new Set(onsket.map((e) => e.guid));
  const har = new Set(lagrede.map((l) => l.guid));
  return {
    hent: onsket.filter((e) => !har.has(e.guid)),
    slett: lagrede.filter((l) => l.auto && (!onsketIds.has(l.guid) || !nyEnok(l.publisert))).map((l) => l.guid),
  };
}

type FetchLike = typeof fetch;

export interface LagringOpts {
  db: Db;
  dir?: string;
  fetch?: FetchLike;
  /** Gjør appens lydadresse om til en ekte adresse (NRK, Podme). */
  resolve: (audioUrl: string) => Promise<string>;
  /** Hent podkasten (tittel, bilde og episoder, nyeste først) for automatikken. */
  feed: (feedUrl: string) => Promise<{ title: string; image?: string; episodes: EpisodeInn[] }>;
  remux?: Remux;
  samtidig?: number;
  log?: (m: string) => void;
}

export class PodkastLagring {
  readonly dir?: string;
  private jobber = new Map<string, Jobb>();
  private ko: { jobb: Jobb; ep: EpisodeInn; show: { title: string; image?: string } }[] = [];
  private aktive = 0;
  private f: FetchLike;

  constructor(private o: LagringOpts) {
    this.dir = o.dir;
    this.f = o.fetch ?? fetch;
    o.db.sql.exec(`
      CREATE TABLE IF NOT EXISTS podkast_lagret (
        guid TEXT PRIMARY KEY,
        feed_url TEXT NOT NULL,
        podkast TEXT NOT NULL,
        tittel TEXT NOT NULL,
        publisert TEXT,
        fil TEXT NOT NULL,
        bytes INTEGER NOT NULL DEFAULT 0,
        lagret TEXT NOT NULL,
        auto INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS podkast_auto (
        feed_url TEXT PRIMARY KEY,
        podkast TEXT NOT NULL,
        behold INTEGER NOT NULL,
        maks_dager INTEGER
      );
    `);
  }

  get configured() {
    return Boolean(this.dir);
  }

  lagret(feedUrl?: string): LagretEpisode[] {
    const rows = (feedUrl
      ? this.o.db.sql.prepare('SELECT * FROM podkast_lagret WHERE feed_url = ? ORDER BY publisert DESC').all(feedUrl)
      : this.o.db.sql.prepare('SELECT * FROM podkast_lagret ORDER BY podkast COLLATE NOCASE, publisert DESC').all()) as Record<string, any>[];
    return rows.map((r) => ({
      guid: r.guid, feedUrl: r.feed_url, podkast: r.podkast, tittel: r.tittel, publisert: r.publisert ?? null,
      fil: r.fil, bytes: Number(r.bytes), lagret: r.lagret, auto: Boolean(r.auto),
    }));
  }

  bruk() {
    const l = this.lagret();
    return { podkaster: new Set(l.map((x) => x.feedUrl)).size, episoder: l.length, bytes: l.reduce((n, x) => n + x.bytes, 0) };
  }

  aktiveJobber(): Jobb[] {
    // Ferdige og feilede vises en time.
    const grense = Date.now() - 3600_000;
    for (const [k, j] of this.jobber) if (j.ferdigAt && j.ferdigAt < grense) this.jobber.delete(k);
    return [...this.jobber.values()];
  }

  regler(): AutoRegel[] {
    return (this.o.db.sql.prepare('SELECT feed_url, podkast, behold, maks_dager FROM podkast_auto ORDER BY podkast COLLATE NOCASE').all() as Record<string, any>[])
      .map((r) => ({ feedUrl: r.feed_url, podkast: r.podkast, behold: Number(r.behold), maksDager: r.maks_dager == null ? null : Number(r.maks_dager) }));
  }

  settRegel(r: AutoRegel) {
    if (r.behold <= 0) {
      this.o.db.sql.prepare('DELETE FROM podkast_auto WHERE feed_url = ?').run(r.feedUrl);
      return;
    }
    this.o.db.sql.prepare(`INSERT INTO podkast_auto(feed_url, podkast, behold, maks_dager) VALUES(?, ?, ?, ?)
      ON CONFLICT(feed_url) DO UPDATE SET podkast = excluded.podkast, behold = excluded.behold, maks_dager = excluded.maks_dager`)
      .run(r.feedUrl, r.podkast, Math.min(100, Math.round(r.behold)), r.maksDager && r.maksDager > 0 ? Math.round(r.maksDager) : null);
  }

  /** Legg episoden i køen. Ligger den der fra før (eller er lagret), skjer ingenting. */
  leggIKo(ep: EpisodeInn, show: { title: string; image?: string }, auto = false): Jobb {
    if (!this.dir) throw new HttpError(400, 'Lagring på serveren er av. Sett KLANG_PODKAST_DIR (f.eks. /media/podkaster).');
    const fins = this.jobber.get(ep.guid);
    if (fins && (fins.status === 'kø' || fins.status === 'laster')) return fins;
    const lagret = this.lagret(ep.feedUrl).find((l) => l.guid === ep.guid);
    if (lagret && existsSync(join(this.dir, lagret.fil))) {
      return { guid: ep.guid, feedUrl: ep.feedUrl, podkast: lagret.podkast, tittel: lagret.tittel, status: 'ferdig', bytes: lagret.bytes, total: lagret.bytes, auto: lagret.auto };
    }
    const jobb: Jobb = { guid: ep.guid, feedUrl: ep.feedUrl, podkast: show.title, tittel: ep.title, status: 'kø', bytes: 0, total: null, auto };
    this.jobber.set(ep.guid, jobb);
    this.ko.push({ jobb, ep, show });
    this.pump();
    return jobb;
  }

  /** Vent til køen er tom (brukes i tester). */
  async ferdig(): Promise<void> {
    while (this.ko.length || this.aktive) await new Promise((r) => setTimeout(r, 10));
  }

  slett(guid: string): boolean {
    const l = this.o.db.sql.prepare('SELECT fil FROM podkast_lagret WHERE guid = ?').get(guid) as { fil: string } | undefined;
    if (!l) return false;
    if (this.dir) rmSync(join(this.dir, l.fil), { force: true });
    this.o.db.sql.prepare('DELETE FROM podkast_lagret WHERE guid = ?').run(guid);
    this.jobber.delete(guid);
    return true;
  }

  /** Gå gjennom alle podkaster med automatisk lagring: hent nye og rydd bort gamle. */
  async kjorAuto(naa = Date.now()): Promise<{ hentet: number; slettet: number }> {
    if (!this.dir) return { hentet: 0, slettet: 0 };
    let hentet = 0;
    let slettet = 0;
    for (const r of this.regler()) {
      let feed: Awaited<ReturnType<LagringOpts['feed']>>;
      try {
        feed = await this.o.feed(r.feedUrl);
      } catch (err) {
        this.o.log?.(`Podkastlagring: fikk ikke hentet ${r.podkast}: ${(err as Error).message}`);
        continue; // ikke rydd når vi ikke vet hva som er nytt
      }
      const plan = planlegg(r, feed.episodes, this.lagret(r.feedUrl), naa);
      for (const guid of plan.slett) if (this.slett(guid)) slettet++;
      for (const e of plan.hent) {
        this.leggIKo(e, { title: feed.title || r.podkast, image: feed.image }, true);
        hentet++;
      }
    }
    return { hentet, slettet };
  }

  private pump() {
    while (this.aktive < (this.o.samtidig ?? 2) && this.ko.length) {
      const neste = this.ko.shift()!;
      this.aktive++;
      void this.last(neste.jobb, neste.ep, neste.show)
        .catch((err: Error) => {
          neste.jobb.status = 'feil';
          neste.jobb.feil = err.message;
          this.o.log?.(`Podkastlagring: ${neste.ep.title}: ${err.message}`);
        })
        .finally(() => {
          neste.jobb.ferdigAt = Date.now();
          this.aktive--;
          this.pump();
        });
    }
  }

  private async last(jobb: Jobb, ep: EpisodeInn, show: { title: string; image?: string }) {
    const dir = this.dir!;
    jobb.status = 'laster';
    const url = await this.o.resolve(ep.audioUrl);
    const hls = /\.m3u8(\?|$)/i.test(url);
    let tmp = '';
    let mål = '';
    try {
      if (hls) {
        mål = this.ledig(episodeSti(dir, show.title, ep.publishedAt, ep.title, 'm4a'));
        mkdirSync(dirname(mål), { recursive: true });
        tmp = join(dirname(mål), `.${process.pid}-${randomBytes(6).toString('hex')}.del`);
        await (this.o.remux ?? ffmpegRemux)(url, tmp);
      } else {
        const res = await this.f(url, { headers: { 'User-Agent': UA }, redirect: 'follow' });
        if (!res.ok || !res.body) throw new Error(`Utgiveren svarte ${res.status}`);
        const ext = endelseFra(res.headers.get('content-type'), res.url || url, endelseFra(null, ep.audioUrl));
        mål = this.ledig(episodeSti(dir, show.title, ep.publishedAt, ep.title, ext));
        mkdirSync(dirname(mål), { recursive: true });
        tmp = join(dirname(mål), `.${process.pid}-${randomBytes(6).toString('hex')}.del`);
        jobb.total = Number(res.headers.get('content-length')) || null;
        const teller = new Transform({
          transform(chunk: Buffer, _enc, cb) {
            jobb.bytes += chunk.length;
            cb(null, chunk);
          },
        });
        await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), teller, createWriteStream(tmp));
      }
      renameSync(tmp, mål);
      tmp = '';
    } finally {
      if (tmp) rmSync(tmp, { force: true });
      if (mål) this.reservert.delete(mål);
    }
    const bytes = statSync(mål).size;
    jobb.bytes = bytes;
    jobb.total = bytes;
    await this.omslag(dirname(mål), show.image ?? ep.image);
    this.o.db.sql.prepare(`INSERT INTO podkast_lagret(guid, feed_url, podkast, tittel, publisert, fil, bytes, lagret, auto) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(guid) DO UPDATE SET fil = excluded.fil, bytes = excluded.bytes, lagret = excluded.lagret`)
      .run(ep.guid, ep.feedUrl, show.title, ep.title, ep.publishedAt ?? null, relative(dir, mål), bytes, new Date().toISOString(), jobb.auto ? 1 : 0);
    jobb.status = 'ferdig';
  }

  /** Finnes fila fra før (to episoder med samme navn og dato), legg til « (2)». */
  private ledig(sti: string): string {
    const opptatt = (s: string) => existsSync(s) || this.reservert.has(s);
    let ut = sti;
    if (opptatt(sti)) {
      const m = /^(.*)(\.[^.]+)$/.exec(sti)!;
      for (let i = 2; opptatt(ut); i++) ut = `${m[1]} (${i})${m[2]}`;
    }
    this.reservert.add(ut);
    return ut;
  }
  /** Filnavn som er tatt av nedlastinger som pågår. */
  private reservert = new Set<string>();

  /** cover.jpg i podkastmappa (én gang). Feil her stopper ikke lagringen. */
  private async omslag(mappe: string, bilde?: string) {
    const fil = join(mappe, 'cover.jpg');
    if (!bilde || !/^https?:\/\//.test(bilde) || existsSync(fil)) return;
    try {
      const r = await this.f(bilde, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15_000) });
      if (r.ok) writeFileSync(fil, Buffer.from(await r.arrayBuffer()));
    } catch {
      // uten omslag
    }
  }
}

// ---------- ruter ----------

export function registerPodkastLagring(app: FastifyInstance, ctx: { lagring: PodkastLagring; me: (req: FastifyRequest) => UserRow; requireAdmin: (req: FastifyRequest) => void }) {
  const { lagring, requireAdmin } = ctx;

  app.get('/api/podcasts/lagring', async (req) => {
    const feedUrl = (req.query as Record<string, string>).feedUrl;
    return {
      configured: lagring.configured,
      dir: lagring.dir ?? null,
      jobber: lagring.aktiveJobber().filter((j) => !feedUrl || j.feedUrl === feedUrl),
      lagret: lagring.lagret(feedUrl || undefined),
      regler: lagring.regler().filter((r) => !feedUrl || r.feedUrl === feedUrl),
      bruk: lagring.bruk(),
    };
  });

  app.post('/api/podcasts/lagring', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { episode?: Partial<EpisodeInn>; show?: { title?: string; image?: string } };
    const e = b.episode;
    if (!e?.guid || !e.feedUrl || !e.audioUrl || !e.title) throw new HttpError(400, 'Episoden mangler guid, feedUrl, audioUrl eller tittel');
    const jobb = lagring.leggIKo(
      { guid: e.guid, feedUrl: e.feedUrl, title: e.title, audioUrl: e.audioUrl, publishedAt: e.publishedAt, image: e.image },
      { title: b.show?.title || 'Podkast', image: b.show?.image },
    );
    return { jobb };
  });

  app.delete('/api/podcasts/lagring', async (req) => {
    requireAdmin(req);
    const guid = String((req.query as Record<string, string>).guid ?? '');
    if (!lagring.slett(guid)) throw new HttpError(404, 'Fant ikke episoden');
    return { ok: true };
  });

  app.put('/api/podcasts/lagring/auto', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { feedUrl?: string; podkast?: string; behold?: number; maksDager?: number | null };
    if (!b.feedUrl) throw new HttpError(400, 'feedUrl mangler');
    if (!lagring.configured) throw new HttpError(400, 'Lagring på serveren er av. Sett KLANG_PODKAST_DIR.');
    lagring.settRegel({ feedUrl: b.feedUrl, podkast: b.podkast || 'Podkast', behold: Number(b.behold) || 0, maksDager: b.maksDager ? Number(b.maksDager) : null });
    // Kjør med en gang, så de nyeste kommer uten å vente på neste runde.
    void lagring.kjorAuto().catch(() => undefined);
    return { regler: lagring.regler() };
  });

  app.post('/api/podcasts/lagring/auto/kjor', async (req) => {
    requireAdmin(req);
    return lagring.kjorAuto();
  });
}
