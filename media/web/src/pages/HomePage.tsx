import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/endpoints';
import type { HomeRow, ItemSummary, Library, PlaybackSession } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { Banner } from '../components/Banner';
import { EmptyState, ErrorState, PageLoader } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { Img } from '../components/Img';
import { MediaCard } from '../components/MediaCard';
import { PageHeader, posterVars, usePosterSize } from '../components/PageHeader';
import { libraryHref, useShellData } from '../components/ShellData';
import { Shelf } from '../components/Shelf';
import { episodeCode, formatRelative, itemHref } from '../utils/format';
import { useAsync, useDocumentTitle } from '../utils/hooks';
import { readLocal, writeLocal } from '../utils/storage';

type Tab = 'home' | 'activity';
const TABS: { id: Tab; label: string }[] = [
  { id: 'home', label: 'Hjem' },
  { id: 'activity', label: 'Aktivitet' },
];
const WRAP_KEY = 'skjold.homeGrid';

/** «Fortsett å se» = in-progress items + next episodes (one per show), newest first – like Plex' On Deck. */
function continueItems(cw: ItemSummary[], next: ItemSummary[]): ItemSummary[] {
  const seen = new Set<string>();
  const out: ItemSummary[] = [];
  for (const it of [...cw, ...next]) {
    const key = it.type === 'episode' ? it.showId ?? it.id : it.id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(it);
  }
  return out;
}

/** Hilsen etter tid på døgnet (eierens valg 13.12.2026: hilsen i stedet for et ekstra «Hjem» over fanene). */
function greeting(hour = new Date().getHours()): string {
  if (hour >= 5 && hour < 10) return 'God morgen';
  if (hour >= 10 && hour < 17) return 'God dag';
  if (hour >= 17 && hour < 23) return 'God kveld';
  return 'God natt';
}

/** Det Hjem vet etter at radene er hentet: tallene under hilsenen og bildet som gir fargen bak toppen. */
interface HomeSummary {
  going: number;
  newEpisodes: number;
  art: string | null;
}

/**
 * Fargen bak toppen: gjennomsnittet av et lite utsnitt av bildet, gjort mørkt og mettet nok til å ligge bak hvit tekst.
 * Bildene kommer fra serveren selv (/api/images/…), så lerretet kan leses. Huskes per bilde.
 */
const tintCache = new Map<string, string | null>();
function useArtTint(src: string | null): string | null {
  const [tint, setTint] = useState<string | null>(() => (src ? tintCache.get(src) ?? null : null));
  useEffect(() => {
    if (!src) return setTint(null);
    if (tintCache.has(src)) return setTint(tintCache.get(src) ?? null);
    let alive = true;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      let out: string | null = null;
      try {
        const c = document.createElement('canvas');
        c.width = 12;
        c.height = 18;
        const g = c.getContext('2d', { willReadFrequently: true });
        if (g) {
          g.drawImage(img, 0, 0, 12, 18);
          const d = g.getImageData(0, 0, 12, 18).data;
          let r = 0, gr = 0, b = 0, n = 0;
          for (let i = 0; i < d.length; i += 4) {
            r += d[i];
            gr += d[i + 1];
            b += d[i + 2];
            n++;
          }
          out = calmTint(r / n, gr / n, b / n);
        }
      } catch {
        out = null;
      }
      tintCache.set(src, out);
      if (alive) setTint(out);
    };
    img.onerror = () => {
      tintCache.set(src, null);
      if (alive) setTint(null);
    };
    img.src = src;
    return () => {
      alive = false;
    };
  }, [src]);
  return tint;
}

/** RGB → en rolig farge (HSL med lyshet ~30 % og metning mellom 30 og 60 %). */
function calmTint(r: number, g: number, b: number): string {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  let h = 0, sat = 0;
  if (max !== min) {
    const d = max - min;
    sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
    h *= 60;
  }
  return `hsl(${Math.round(h)} ${Math.round(Math.min(0.6, Math.max(0.3, sat)) * 100)}% 30%)`;
}

export function HomePage() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'activity' ? 'activity' : 'home';
  const [size, setSize] = usePosterSize();
  const [wrap, setWrap] = useState<boolean>(() => readLocal(WRAP_KEY, false));
  const { user } = useAuth();
  const [summary, setSummary] = useState<HomeSummary | null>(null);
  const tint = useArtTint(tab === 'home' ? summary?.art ?? null : null);
  useDocumentTitle(tab === 'activity' ? 'Aktivitet' : 'Hjem');

  const name = (user?.displayName?.trim() || user?.username || '').split(/\s+/)[0];
  const facts = summary
    ? [summary.going > 0 && `${summary.going} PÅ GANG`, summary.newEpisodes > 0 && `${summary.newEpisodes} ${summary.newEpisodes === 1 ? 'NY EPISODE' : 'NYE EPISODER'}`].filter(Boolean).join(' · ')
    : '';

  return (
    <div className="home" style={{ ...posterVars(size), ...(tint ? ({ '--home-tint': tint } as CSSProperties) : {}) }}>
      <div className={`home__glow ${tint ? 'is-on' : ''}`} aria-hidden />
      <PageHeader
        className="page home__head"
        title={
          <span className="home__hello">
            {greeting()}
            {name && (
              <>
                , <em>{name}</em>
              </>
            )}
          </span>
        }
        subtitle={facts ? <span className="home__facts">{facts}</span> : undefined}
        tabs={TABS}
        tab={tab}
        onTab={(t) => setParams(t === 'home' ? {} : { tab: t }, { replace: true })}
        size={size}
        onSize={setSize}
        onGrid={() =>
          setWrap((w) => {
            writeLocal(WRAP_KEY, !w);
            return !w;
          })
        }
        gridActive={wrap}
        gridLabel={wrap ? 'Vis som rader' : 'Vis som rutenett'}
      />
      {tab === 'home' ? <HomeHubs wrap={wrap} onSummary={setSummary} /> : <ActivityTab />}
    </div>
  );
}

interface Hub {
  key: string;
  kind?: 'movies' | 'shows';
  title: string;
  items: ItemSummary[];
  seeAll?: string;
  kicker?: string;
}

/** Ordet i telleren over radene fra serveren («— 08 · FORDI DU SÅ»). */
const ROW_KICKER: Record<string, string> = {
  because: 'FORDI DU SÅ',
  genre: 'SJANGER',
  favorites: 'FAVORITTER',
  toprated: 'BEST VURDERT',
  unwatched: 'IKKE SETT',
};

/**
 * Hjem-seksjoner (Administrer › Biblioteker): the server sends the enabled sections in order (`sectionOrder`) and has
 * already removed disabled rows. «Neste episode» is merged into «Fortsett å se» here.
 */
function orderBlocks(
  order: string[] | undefined,
  blocks: { continueWatching: ReactNode; released: ReactNode[]; recentMovies: ReactNode[]; recentShows: ReactNode[]; rows: ReactNode[] },
  rows: HomeRow[],
): ReactNode[] {
  const ord = order ?? ['continueWatching', 'recentMovies', 'recentShows', ...rows.map((r) => r.reason)];
  const out: ReactNode[] = [];
  let cw = false;
  const used = new Set<number>();
  for (const id of ord) {
    if (id === 'continueWatching' || id === 'nextUp') {
      // «Nylig utgitte episoder/filmer» kommer rett etter «Fortsett å se»
      if (!cw) out.push(blocks.continueWatching, ...blocks.released);
      cw = true;
    } else if (id === 'recentMovies') out.push(...blocks.recentMovies);
    else if (id === 'recentShows') out.push(...blocks.recentShows);
    else
      rows.forEach((r, i) => {
        if (r.reason === id && !used.has(i)) {
          used.add(i);
          out.push(blocks.rows[i]);
        }
      });
  }
  rows.forEach((r, i) => !used.has(i) && !ord.includes(r.reason) && out.push(blocks.rows[i]));
  // «Fortsett å se» slått av: radene står likevel først
  if (!cw) out.unshift(...blocks.released);
  return out;
}

function HomeHubs({ wrap, onSummary }: { wrap: boolean; onSummary: (s: HomeSummary) => void }) {
  const { user, system } = useAuth();
  const { libraries, libraryVersion } = useShellData();
  // libraryVersion: en skanning fant noe nytt – Hjem lastes på nytt uten å tømme siden
  const { data, error, loading, reload } = useAsync(() => api.home(), [libraryVersion]);
  const [libRows, setLibRows] = useState<Hub[] | null>(null);
  const [tmdbMissing, setTmdbMissing] = useState(false);
  const jellyfin = system?.engine?.mode === 'jellyfin';

  useEffect(() => {
    // Jellyfin fetches metadata itself – the TMDB key only matters for the builtin engine.
    if (!user?.isAdmin || jellyfin) return setTmdbMissing(false);
    api
      .settings()
      .then((s) => setTmdbMissing(!s.tmdbApiKey?.trim()))
      .catch(() => undefined);
  }, [user?.isAdmin, jellyfin]);

  // «Nylig lagt til i …»: hentes på nytt når bibliotekene er hentet på nytt – det skjer også når libraryVersion øker
  // (ShellData), så nye titler dukker opp her uten at siden lastes på nytt. Radene står til de nye er hentet.
  useEffect(() => {
    if (!libraries) return;
    const ctrl = new AbortController();
    Promise.all(
      libraries.map(async (lib: Library): Promise<Hub> => {
        const res = await api.items({ libraryId: lib.id, type: lib.type === 'shows' ? 'show' : 'movie', sort: 'added', order: 'desc', limit: 30 }, ctrl.signal).catch(() => ({ items: [] as ItemSummary[], total: 0 }));
        return { key: `lib-${lib.id}`, kind: lib.type, title: `Nylig lagt til i ${lib.name}`, kicker: `NYTT I ${lib.name.toLocaleUpperCase('nb-NO')}`, items: res.items, seeAll: `${libraryHref(lib, 'library')}&sort=added` };
      }),
    ).then((rows) => !ctrl.signal.aborted && setLibRows(rows));
    return () => ctrl.abort();
  }, [libraries]);

  // Tallene under hilsenen og bildet til første kort i «Fortsett å se» (fargen bak toppen)
  useEffect(() => {
    if (!data) return;
    const first = continueItems(data.continueWatching, data.nextUp)[0];
    const art = first ? (first.type === 'episode' && first.showId ? `/api/images/items/${encodeURIComponent(first.showId)}/poster` : first.posterUrl ?? first.thumbUrl ?? first.backdropUrl) : null;
    onSummary({
      going: continueItems(data.continueWatching, data.nextUp).length,
      newEpisodes: (data.recentlyReleasedEpisodes ?? []).filter((e) => !e.userData?.played).length,
      art: art ?? null,
    });
  }, [data, onSummary]);

  if (loading && !data) return <PageLoader />;
  // En stille omlasting som feiler (nytt i biblioteket) lar det som vises stå
  if (error && !data) return <div className="page"><ErrorState error={error} onRetry={reload} /></div>;
  if (!data) return null;

  const cont = continueItems(data.continueWatching, data.nextUp);
  const rows: HomeRow[] = data.rows.filter((r) => r.items.length);
  const releasedEps = data.recentlyReleasedEpisodes ?? [];
  const releasedMovies = data.recentlyReleasedMovies ?? [];
  const empty = !cont.length && !releasedEps.length && !releasedMovies.length && !rows.length && !(libRows ?? []).some((r) => r.items.length) && !data.recentMovies.length && !data.recentShows.length;

  if (empty && libRows) {
    return (
      <div className="page">
        <EmptyState
          icon="library"
          title="Biblioteket er tomt"
          action={
            user?.isAdmin ? (
              <Link to="/settings/server/biblioteker" className="btn btn--primary" data-nav>
                Legg til bibliotek
              </Link>
            ) : undefined
          }
        >
          {user?.isAdmin ? 'Legg til en mappe med filmer eller serier for å komme i gang.' : 'Ingen filmer eller serier er lagt til ennå.'}
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="shelves">
      {tmdbMissing && (
        <div className="page home__banner">
          <Banner
            id="tmdb"
            icon="sparkles"
            title="Få plakater, beskrivelser og skuespillere"
            text="Legg inn en gratis TMDB-nøkkel, så henter Skjold metadata automatisk."
            cta="Legg inn nøkkel"
            to="/settings/server/metadata#kilder"
          />
        </div>
      )}
      {orderBlocks(data.sectionOrder, {
        continueWatching: cont.length > 0 && (
          <Shelf key="cw" title="Fortsett å se" kicker="FORTSETT" wrap={wrap}>
            {cont.map((it) => (
              <MediaCard key={it.id} item={it} />
            ))}
          </Shelf>
        ),
        // Plex: serieplakaten, serienavnet og «S1 · E3» under; ✓ for sett. Trykk åpner episoden.
        released: [
          releasedEps.length > 0 && (
            <Shelf key="released-eps" title="Nylig utgitte episoder" kicker="NYE EPISODER" seeAll="/calendar" wrap={wrap}>
              {releasedEps.map((it) => (
                <MediaCard key={it.id} item={it} subtitle={episodeCode(it)} />
              ))}
            </Shelf>
          ),
          releasedMovies.length > 0 && (
            <Shelf key="released-movies" title="Nylig utgitte filmer" kicker="NYE FILMER" seeAll="/movies?tab=library&sort=premiere&order=desc" wrap={wrap}>
              {releasedMovies.map((it) => (
                <MediaCard key={it.id} item={it} />
              ))}
            </Shelf>
          ),
        ],
        // Hjem-seksjoner (admin): «Nylig lagt til – filmer / serier» switch the per-library rows of that type
        recentMovies: (libRows ?? []).filter((r) => r.items.length && r.kind === 'movies').map((r) => (
          <Shelf key={r.key} title={r.title} kicker={r.kicker} seeAll={r.seeAll} wrap={wrap}>
            {r.items.map((it) => (
              <MediaCard key={it.id} item={it} />
            ))}
          </Shelf>
        )),
        recentShows: [
          ...(libRows ?? []).filter((r) => r.items.length && r.kind === 'shows').map((r) => (
            <Shelf key={r.key} title={r.title} kicker={r.kicker} seeAll={r.seeAll} wrap={wrap}>
              {r.items.map((it) => (
                <MediaCard key={it.id} item={it} />
              ))}
            </Shelf>
          )),
        ],
        rows: rows.map((row) => (
          <Shelf key={`${row.reason}-${row.title}`} title={row.title} kicker={ROW_KICKER[row.reason]} seeAll={row.reason === 'favorites' ? '/favorites' : undefined} wrap={wrap}>
            {row.items.map((it) => (
              <MediaCard key={it.id} item={it} />
            ))}
          </Shelf>
        )),
      }, rows)}
    </div>
  );
}

/* ───────────────────────────── Aktivitet: what's playing, recently watched and recently added on this server */

function ActivityTab() {
  const { user } = useAuth();
  const { libraryVersion } = useShellData();
  const watched = useAsync((signal) => api.items({ type: ['movie', 'episode'], sort: 'played', order: 'desc', limit: 40 }, signal), []);
  // Nytt i biblioteket: lastes på nytt i stillhet
  const added = useAsync((signal) => api.items({ type: ['movie', 'episode'], sort: 'added', order: 'desc', limit: 30 }, signal), [libraryVersion]);
  const [sessions, setSessions] = useState<PlaybackSession[] | null>(null);
  useEffect(() => {
    if (user?.isAdmin) api.sessions().then(setSessions, () => setSessions([]));
  }, [user?.isAdmin]);

  const plays = (watched.data?.items ?? []).filter((i) => i.userData.lastPlayedAt).sort((a, b) => (b.userData.lastPlayedAt! > a.userData.lastPlayedAt! ? 1 : -1));
  const playing = (sessions ?? []).filter((s) => s.active !== false);

  if ((watched.loading && !watched.data) || (added.loading && !added.data)) return <PageLoader />;
  if (watched.error && added.error) return <div className="page"><ErrorState error={watched.error} onRetry={watched.reload} /></div>;

  return (
    <div className="page activity-page">
      {user?.isAdmin && (
        <ActivitySection title="Spilles nå" empty="Ingen spiller noe akkurat nå." wide>
          {playing.map((s) => (
            <Link key={s.id} to={`/item/${encodeURIComponent(s.itemId)}`} className="act-row" data-nav>
              <span className="act-row__icon">
                <Icon name="play" size={16} />
              </span>
              <span className="act-row__main">
                <span className="act-row__title">{s.title ?? 'Ukjent'}</span>
                <span className="act-row__sub">{[s.user, s.device].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="act-row__time">{s.method === 'direct' ? 'Direkte' : s.method === 'remux' ? 'Remux' : 'Omkoding'}</span>
            </Link>
          ))}
        </ActivitySection>
      )}
      <ActivitySection title="Nylig sett" empty="Du har ikke sett noe ennå.">
        {plays.map((it) => (
          <ActivityItem key={it.id} item={it} when={formatRelative(it.userData.lastPlayedAt)} verb={it.userData.played ? 'Sett' : 'Påbegynt'} />
        ))}
      </ActivitySection>
      <ActivitySection title="Nylig lagt til" empty="Ingenting er lagt til ennå.">
        {(added.data?.items ?? []).map((it) => (
          <ActivityItem key={it.id} item={it} when={formatRelative(it.addedAt)} verb="Lagt til" />
        ))}
      </ActivitySection>
    </div>
  );
}

function ActivitySection({ title, empty, children, wide }: { title: string; empty: string; children: ReactNode[]; wide?: boolean }) {
  return (
    <section className={`act-section ${wide ? 'act-section--wide' : ''}`}>
      <h2 className="shelf__title">{title}</h2>
      {children.length ? <div className="act-list">{children}</div> : <p className="muted act-empty">{empty}</p>}
    </section>
  );
}

function ActivityItem({ item, when, verb }: { item: ItemSummary; when: string | null; verb: string }) {
  const title = item.type === 'episode' ? item.showTitle ?? item.title : item.title;
  const sub = item.type === 'episode' ? [item.title, episodeCode(item)].filter(Boolean).join(' · ') : item.year ? String(item.year) : '';
  return (
    <Link to={itemHref(item)} className="act-row" data-nav>
      <span className="act-row__art">
        <Img src={item.posterUrl ?? item.thumbUrl} title={title} width={92} showTitle={false} />
      </span>
      <span className="act-row__main">
        <span className="act-row__title">{title}</span>
        {sub && <span className="act-row__sub">{sub}</span>}
      </span>
      <span className="act-row__time">
        {verb}
        {when ? ` ${when}` : ''}
      </span>
    </Link>
  );
}
