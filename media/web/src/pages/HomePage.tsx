import { Hero } from '../components/Hero';
import {PersonalHome} from '../components/Personal';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getToken } from '../api/client';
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

type Tab = 'home' | 'activity';
const TABS: { id: Tab; label: string }[] = [
  { id: 'home', label: 'Hjem' },
  { id: 'activity', label: 'Aktivitet' },
];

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

interface HomeSummary {
  going: number;
  newEpisodes: number;
}

export function HomePage() {
  const [params, setParams] = useSearchParams();
  // OS-porten setter studio-session. Vanlig Skjold-innlogging i frittstående Media beholder fanene.
  const viaOS = getToken() === 'studio-session';
  const tab: Tab = !viaOS && params.get('tab') === 'activity' ? 'activity' : 'home';
  // Kortstørrelsen følger valget i bibliotekene; Hjem har ikke egen glidebryter eller rutenettknapp (eierens ønske 13.12.2026)
  const [size] = usePosterSize();
  const { user } = useAuth();
  const [summary, setSummary] = useState<HomeSummary | null>(null);
  useDocumentTitle(tab === 'activity' ? 'Aktivitet' : 'Hjem');

  const name = (user?.displayName?.trim() || user?.username || '').split(/\s+/)[0];
  const facts = summary
    ? [summary.going > 0 && `${summary.going} PÅ GANG`, summary.newEpisodes > 0 && `${summary.newEpisodes} ${summary.newEpisodes === 1 ? 'NY EPISODE' : 'NYE EPISODER'}`].filter(Boolean).join(' · ')
    : '';

  const header = (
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
      // Linjen tar alltid plass, så fanene Hjem / Aktivitet står i samme høyde på begge fanene.
      subtitle={<span className="home__facts">{facts || '\u00a0'}</span>}
      tabs={viaOS ? undefined : TABS}
      tab={tab}
      onTab={(t) => setParams(t === 'home' ? {} : { tab: t }, { replace: true })}
    />
  );

  return (
    <div className="home" style={posterVars(size)}>
      {tab === 'home' ? <HomeHubs header={header} onSummary={setSummary} /> : <>{header}<ActivityTab /></>}
    </div>
  );
}

interface Hub {
  key: string;
  kind?: 'movies' | 'shows';
  title: string;
  items: ItemSummary[];
  seeAll?: string;
}

/** Ordet i telleren over radene fra serveren («— 08 · FORDI DU SÅ»). */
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

function HomeHubs({ header, onSummary }: { header: ReactNode; onSummary: (s: HomeSummary) => void }) {
  const { user, system } = useAuth();
  const { libraries, libraryVersion } = useShellData();
  // libraryVersion: en skanning fant noe nytt – Hjem lastes på nytt uten å tømme siden
  const { data, error, loading, reload } = useAsync(() => api.home(), [libraryVersion]);
  const [libRows, setLibRows] = useState<Hub[] | null>(null);
  const [tmdbMissing, setTmdbMissing] = useState(false);
  const jellyfin = system?.engine?.mode === 'jellyfin';

  useEffect(() => {
    // Brukeren kan ha satt en episode på pause i en annen fane.
    const refresh = () => { if (!document.hidden) reload(); };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [reload]);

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
        return { key: `lib-${lib.id}`, kind: lib.type, title: `Nylig lagt til i ${lib.name}`, items: res.items, seeAll: `${libraryHref(lib, 'library')}&sort=added` };
      }),
    ).then((rows) => !ctrl.signal.aborted && setLibRows(rows));
    return () => ctrl.abort();
  }, [libraries]);

  useEffect(() => {
    if (!data) return;
    onSummary({
      going: continueItems(data.continueWatching, data.nextUp).length,
      newEpisodes: (data.recentlyReleasedEpisodes ?? []).filter((e) => !e.userData?.played).length,
    });
  }, [data, onSummary]);

  if (loading && !data) return <>{header}<PageLoader /></>;
  // En stille omlasting som feiler (nytt i biblioteket) lar det som vises stå
  if (error && !data) return <>{header}<div className="page"><ErrorState error={error} onRetry={reload} /></div></>;
  if (!data) return header;

  const cont = continueItems(data.continueWatching, data.nextUp);
  const rows: HomeRow[] = data.rows.filter((r) => r.items.length);
  const releasedEps = data.recentlyReleasedEpisodes ?? [];
  const releasedMovies = data.recentlyReleasedMovies ?? [];
  const empty = !cont.length && !releasedEps.length && !releasedMovies.length && !rows.length && !(libRows ?? []).some((r) => r.items.length) && !data.recentMovies.length && !data.recentShows.length;

  if (empty && libRows && !data.featured?.length) {
    return (
      <>
        {header}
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
      </>
    );
  }

  return (
    <div className="shelves">
      <Hero items={data.featured ?? []} header={header} />
      <PersonalHome items={cont} />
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
          <Shelf key="cw" title="Fortsett å se">
            {cont.map((it) => (
              <MediaCard key={it.id} item={it} />
            ))}
          </Shelf>
        ),
        // Plex: serieplakaten, serienavnet og «S1 · E3» under; ✓ for sett. Trykk åpner episoden.
        released: [
          releasedEps.length > 0 && (
            <Shelf key="released-eps" title="Nylig utgitte episoder" seeAll="/calendar">
              {releasedEps.map((it) => (
                <MediaCard key={it.id} item={it} subtitle={episodeCode(it)} />
              ))}
            </Shelf>
          ),
          releasedMovies.length > 0 && (
            <Shelf key="released-movies" title="Nylig utgitte filmer" seeAll="/movies?tab=library&sort=premiere&order=desc">
              {releasedMovies.map((it) => (
                <MediaCard key={it.id} item={it} />
              ))}
            </Shelf>
          ),
        ],
        // Hjem-seksjoner (admin): «Nylig lagt til – filmer / serier» switch the per-library rows of that type
        recentMovies: (libRows ?? []).filter((r) => r.items.length && r.kind === 'movies').map((r) => (
          <Shelf key={r.key} title={r.title} seeAll={r.seeAll}>
            {r.items.map((it) => (
              <MediaCard key={it.id} item={it} />
            ))}
          </Shelf>
        )),
        recentShows: [
          ...(libRows ?? []).filter((r) => r.items.length && r.kind === 'shows').map((r) => (
            <Shelf key={r.key} title={r.title} seeAll={r.seeAll}>
              {r.items.map((it) => (
                <MediaCard key={it.id} item={it} />
              ))}
            </Shelf>
          )),
        ],
        rows: rows.map((row) => (
          <Shelf key={`${row.reason}-${row.title}`} title={row.title} seeAll={row.reason === 'favorites' ? '/favorites' : undefined}>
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
