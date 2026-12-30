import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api/endpoints';
import type { Genre, ItemSummary, LetterIndex, RecommendedRow, SortKey } from '../api/types';
import { EmptyState, ErrorState, PageLoader, Spinner } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { Img } from '../components/Img';
import { LibraryMenu } from '../components/LibraryMenu';
import { MediaCard } from '../components/MediaCard';
import { Menu } from '../components/Menu';
import { posterVars, usePosterSize } from '../components/PageHeader';
import { usePlay } from '../components/PlayContext';
import { useShellData } from '../components/ShellData';
import { Shelf } from '../components/Shelf';
import { useToast } from '../components/Toast';
import { errorMessage, useDocumentTitle, useIntersection } from '../utils/hooks';
import { readLocal, writeLocal } from '../utils/storage';
import { getWebPrefs } from '../utils/webPrefs';
import { CollectionsView } from './CollectionsPages';
import '../styles/library.css';

const PAGE = 60;

const SORTS: { key: SortKey; label: string; order: 'asc' | 'desc'; hidden?: boolean }[] = [
  { key: 'title', label: 'Tittel', order: 'asc' },
  { key: 'added', label: 'Lagt til', order: 'desc' },
  { key: 'premiere', label: 'Utgitt', order: 'desc' },
  { key: 'rating', label: 'Vurdering', order: 'desc' },
  { key: 'runtime', label: 'Spilletid', order: 'desc' },
  { key: 'played', label: 'Sist sett', order: 'desc' },
  { key: 'random', label: 'Tilfeldig', order: 'asc' },
  // eldre lenker (?sort=year)
  { key: 'year', label: 'Utgivelsesår', order: 'desc', hidden: true },
];

/** A–Å-skinnen: «#», A–Z, Æ Ø Å. */
const RAIL = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''), 'Æ', 'Ø', 'Å'];

type Tab = 'recommended' | 'library' | 'collections' | 'categories';
const TABS: { id: Tab; label: string }[] = [
  { id: 'recommended', label: 'Anbefalt' },
  { id: 'library', label: 'Bibliotek' },
  { id: 'collections', label: 'Samlinger' },
];
/** Kategorier (sjangerflisene) nås fortsatt med ?tab=categories (sidemenyen › Sjangre). */
const ALL_TABS: Tab[] = ['recommended', 'library', 'collections', 'categories'];
const FILTER_KEYS = ['genre', 'sort', 'order', 'unplayed', 'favorite', 'missingText'];

/** `/library/:id` */
export function LibraryRoute() {
  const { id = '' } = useParams();
  return <LibraryPage key={id} libraryId={id} />;
}

/** Filtrene i Bibliotek-fanen, lest fra adressen (også brukt av «Bland»). */
function useLibraryFilters() {
  const [params] = useSearchParams();
  const sort = (params.get('sort') as SortKey | null) ?? 'title';
  const sortDef = SORTS.find((s) => s.key === sort) ?? SORTS[0]!;
  return {
    genre: params.get('genre') ?? '',
    sort: sortDef.key,
    sortDef,
    order: ((params.get('order') as 'asc' | 'desc' | null) ?? sortDef.order) as 'asc' | 'desc',
    unplayed: params.get('unplayed') === '1',
    favorite: params.get('favorite') === '1',
  };
}

/** Stien øverst på biblioteksidene: «BIBLIOTEK / FILMER» i IBM Plex Mono. */
function LibraryCrumb({ parts }: { parts: string[] }) {
  return (
    <nav className="lib-crumb" aria-label="Plassering">
      {parts.map((p, i) => (
        <span key={i} className="lib-crumb__part" aria-current={i === parts.length - 1 ? 'page' : undefined}>
          {i > 0 && (
            <span className="lib-crumb__sep" aria-hidden>
              /
            </span>
          )}
          {p}
        </span>
      ))}
    </nav>
  );
}

/** Et bibliotek (`libraryId`) eller alle av en type (`/movies`, `/shows`). Silo-oppsett: sti, «Bland» og faner øverst. */
export function LibraryPage({ libraryId, kind }: { libraryId?: string; kind?: 'movie' | 'show' }) {
  const { libraries } = useShellData();
  const [params, setParams] = useSearchParams();
  const { play } = usePlay();
  const notify = useToast();
  const lib = libraryId ? libraries?.find((l) => l.id === libraryId) : undefined;
  const type: 'movie' | 'show' = lib ? (lib.type === 'movies' ? 'movie' : 'show') : kind ?? 'movie';
  const title = lib?.name ?? (libraryId ? '' : type === 'movie' ? 'Filmer' : 'Serier');
  useDocumentTitle(title || 'Bibliotek');
  const [size] = usePosterSize();
  const filters = useLibraryFilters();
  const [shuffling, setShuffling] = useState(false);

  const explicitTab = params.get('tab') as Tab | null;
  // Denne nettleseren › Utseende «Husk valgt fane»: reopen the tab last used for this library
  const tabKey = `skjold.libTab.${libraryId ?? kind ?? 'movie'}`;
  const remembered = getWebPrefs().rememberTab ? readLocal<Tab | null>(tabKey, null) : null;
  const tab: Tab =
    explicitTab && ALL_TABS.includes(explicitTab)
      ? explicitTab
      : FILTER_KEYS.some((k) => params.has(k))
        ? 'library'
        : remembered && ALL_TABS.includes(remembered)
          ? remembered
          : 'recommended';

  const setTab = (next: Tab) => {
    if (getWebPrefs().rememberTab) writeLocal(tabKey, next);
    const sp = new URLSearchParams(params);
    sp.set('tab', next);
    if (next !== 'library') FILTER_KEYS.forEach((k) => sp.delete(k));
    setParams(sp, { replace: true });
  };

  /** «Bland»: en tilfeldig tittel fra det som vises (filtrene i Bibliotek-fanen gjelder). */
  const shuffle = async () => {
    setShuffling(true);
    try {
      const f = tab === 'library' ? filters : null;
      const r = await api.items({ type, libraryId, genre: f?.genre || undefined, unplayed: f?.unplayed, favorite: f?.favorite, sort: 'random', limit: 1 });
      if (r.items[0]) play(r.items[0]);
      else notify('Fant ingenting å spille av', 'error');
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setShuffling(false);
    }
  };

  if (libraryId && libraries && !lib) {
    return (
      <div className="page page--padded-top">
        <EmptyState icon="library" title="Biblioteket finnes ikke" action={<Link to="/" className="btn btn--primary" data-nav>Til forsiden</Link>} />
      </div>
    );
  }
  if (libraryId && !lib) return <PageLoader />;

  return (
    <div className="library" style={posterVars(size)}>
      {/* Bibliotekene beholder Silo-hodet (eierens valg 30.11.2026): stien i mono til venstre, «Bland» og fanene i en
          kapsel til høyre. Alle andre sider bruker PageHeader. */}
      <header className="lib-head page">
        <div className="lib-head__id">
          <LibraryCrumb parts={['Bibliotek', title]} />
          <LibraryMenu library={lib} />
        </div>
        <div className="lib-head__tools">
          <button className="btn lib-shuffle" onClick={() => void shuffle()} disabled={shuffling} data-nav>
            {shuffling ? <Spinner size={16} /> : <Icon name="shuffle" size={17} strokeWidth={2} />}
            Bland
          </button>
          <nav className="lib-tabs" role="tablist" aria-label="Visning">
            {TABS.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} className={`lib-tabs__tab ${tab === t.id ? 'is-active' : ''}`} onClick={() => setTab(t.id)} data-nav>
                {t.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {tab === 'recommended' && <Recommended type={type} libraryId={libraryId} />}
      {tab === 'library' && <LibraryGrid type={type} libraryId={libraryId} title={title} />}
      {tab === 'collections' && (
        <div className="page">
          <CollectionsView />
        </div>
      )}
      {tab === 'categories' && <Categories type={type} libraryId={libraryId} onPick={(g) => setParams({ tab: 'library', genre: g }, { replace: false })} />}
    </div>
  );
}

/* ───────────────────────────── Anbefalt (rader fra GET /api/recommended) */

/** Radene som viser det brukeren har sett: kortene der har «Fjern fra Nylig sett». */
const WATCHED_ROWS = new Set(['watched', 'watched-episodes']);

/** Plassholderrader mens «Anbefalt» lastes – siden får form med en gang i stedet for en snurrende ring. */
function RowsSkeleton() {
  return (
    <div className="shelves lib-rec" aria-busy="true" aria-label="Laster anbefalinger">
      {[0, 1, 2].map((i) => (
        <section className="shelf" key={i} aria-hidden="true">
          <header className="shelf__header">
            <span className="skel skel--title" style={{ width: [180, 240, 150][i] }} />
          </header>
          <div className="shelf__row">
            {Array.from({ length: 10 }, (_, j) => (
              <div className="card card--poster" key={j}>
                <div className="card__art">
                  <div className="img is-loading" style={{ height: '100%', borderRadius: 'inherit' }} />
                </div>
                <span className="skel skel--line" />
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function Recommended({ type, libraryId }: { type: 'movie' | 'show'; libraryId?: string }) {
  const { pathname } = useLocation();
  const [rows, setRows] = useState<RecommendedRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const { libraryVersion } = useShellData();

  useEffect(() => {
    const ctrl = new AbortController();
    setRows(null);
    setError(null);
    api
      .recommended(type, libraryId, ctrl.signal)
      .then((r) => !ctrl.signal.aborted && setRows(r.rows))
      .catch((e) => !ctrl.signal.aborted && setError(errorMessage(e)));
    return () => ctrl.abort();
  }, [type, libraryId, tick]);

  // En skanning fant noe nytt: hent «Anbefalt» på nytt i stillhet (radene står til de nye er hentet)
  const firstVersion = useRef(libraryVersion);
  useEffect(() => {
    if (libraryVersion === firstVersion.current) return;
    firstVersion.current = libraryVersion;
    const ctrl = new AbortController();
    api
      .recommended(type, libraryId, ctrl.signal)
      .then((r) => !ctrl.signal.aborted && setRows(r.rows))
      .catch(() => undefined);
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libraryVersion]);

  // «Fjern fra Nylig sett»: kortet (og serien til en episode) går ut av raden med en gang; tom rad faller bort
  const hideWatched = useCallback((gone: ItemSummary) => {
    const drop = new Set([gone.id, gone.showId].filter(Boolean));
    setRows((rs) =>
      rs
        ?.map((r) => (WATCHED_ROWS.has(r.key) ? { ...r, items: r.items.filter((x) => !drop.has(x.id) && !(x.showId && drop.has(x.showId))) } : r))
        .filter((r) => !WATCHED_ROWS.has(r.key) || r.items.length > 0) ?? null,
    );
  }, []);

  if (error) return <div className="page"><ErrorState error={error} onRetry={() => setTick((t) => t + 1)} /></div>;
  if (!rows) return <RowsSkeleton />;
  if (!rows.length)
    return (
      <div className="page">
        <EmptyState icon={type === 'movie' ? 'film' : 'tv'} title="Ingenting her ennå">
          Biblioteket er tomt eller blir fortsatt skannet.
        </EmptyState>
      </div>
    );

  return (
    <div className="shelves lib-rec">
      {rows.map((row) => (
        <Shelf
          key={row.key}
          title={row.title}
          extra={
            row.seeAll ? (
              <Link to={`${pathname}${row.seeAll}`} className="lib-explore" data-nav>
                Utforsk alle
              </Link>
            ) : undefined
          }
        >
          {row.items.map((it) => (
            <MediaCard key={it.id} item={it} onHideWatched={WATCHED_ROWS.has(row.key) ? hideWatched : undefined} />
          ))}
        </Shelf>
      ))}
    </div>
  );
}

/* ───────────────────────────── Bibliotek (sortering, Filtre, rutenett og A–Å-skinne) */

function LibraryGrid({ type, libraryId, title }: { type: 'movie' | 'show'; libraryId?: string; title: string }) {
  const [params, setParams] = useSearchParams();
  const missingText = params.get('missingText') || undefined;
  const { genre, sort, sortDef, order, unplayed, favorite } = useLibraryFilters();

  const [genres, setGenres] = useState<Genre[]>([]);
  const [items, setItems] = useState<ItemSummary[]>([]);
  const itemsRef = useRef<ItemSummary[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [letters, setLetters] = useState<LetterIndex[] | null>(null);
  const [activeLetter, setActiveLetter] = useState<string | null>(null);
  const reqId = useRef(0);
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.genres(type, libraryId).then(setGenres).catch(() => setGenres([]));
  }, [type, libraryId]);

  /** Henter `limit` titler fra `offset`; svarer med hvor mange som er lastet (eller null når en nyere forespørsel tok over). */
  const load = useCallback(
    async (offset: number, limit = PAGE): Promise<number | null> => {
      const id = ++reqId.current;
      setLoading(true);
      setError(null);
      try {
        const res = await api.items({ missingText, type: missingText && type === 'show' ? 'episode' : type, genre: genre || undefined, sort, order, unplayed, favorite, libraryId, limit, offset });
        if (id !== reqId.current) return null;
        itemsRef.current = offset === 0 ? res.items : [...itemsRef.current.slice(0, offset), ...res.items];
        setItems(itemsRef.current);
        setTotal(res.total);
        return itemsRef.current.length;
      } catch (e) {
        if (id !== reqId.current) return null;
        setError(errorMessage(e));
        return null;
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    },
    [type, genre, sort, order, unplayed, favorite, libraryId, missingText],
  );

  useEffect(() => {
    itemsRef.current = [];
    setItems([]);
    setTotal(null);
    setActiveLetter(null);
    void load(0);
  }, [load]);

  // En skanning fant noe nytt: last det som allerede vises på nytt uten å tømme rutenettet (posisjonen beholdes)
  const { libraryVersion } = useShellData();
  const firstVersion = useRef(libraryVersion);
  useEffect(() => {
    if (libraryVersion === firstVersion.current) return;
    firstVersion.current = libraryVersion;
    void load(0, Math.min(500, Math.max(PAGE, itemsRef.current.length)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libraryVersion]);

  // A–Å-skinnen gjelder bare når listen er sortert på tittel
  useEffect(() => {
    setLetters(null);
    if (sort !== 'title' || missingText) return;
    const ctrl = new AbortController();
    api
      .letters({ type, genre: genre || undefined, order, unplayed, favorite, libraryId }, ctrl.signal)
      .then((r) => !ctrl.signal.aborted && setLetters(r.letters))
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [sort, type, genre, order, unplayed, favorite, libraryId, missingText]);

  const hasMore = total != null && items.length < total;
  const sentinel = useIntersection(() => {
    if (!loading && hasMore && !error) void load(items.length);
  }, hasMore && !loading);

  const byLetter = useMemo(() => new Map((letters ?? []).map((l) => [l.letter, l])), [letters]);

  const jump = async (letter: string) => {
    const hit = byLetter.get(letter);
    if (!hit) return;
    setActiveLetter(letter);
    // last inn sidene frem til bokstaven først (uendelig rulling)
    let have = itemsRef.current.length;
    while (have <= hit.offset && total != null && have < total) {
      const n = await load(have, Math.min(500, hit.offset - have + PAGE));
      if (n == null || n === have) return;
      have = n;
    }
    requestAnimationFrame(() => {
      const el = grid.current?.children[hit.offset] as HTMLElement | undefined;
      if (!el) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
      el.querySelector<HTMLElement>('[data-nav]')?.focus({ preventScroll: true });
    });
  };

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    next.set('tab', 'library');
    for (const [k, v] of Object.entries(patch)) {
      if (v == null || v === '') next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  const activeFilters = (missingText ? 1 : 0) + (genre ? 1 : 0) + (unplayed || favorite ? 1 : 0);

  return (
    <div className="page lib-grid">
      <div className="lib-controls" role="toolbar" aria-label="Sortering og filtre">
        <Menu
          label="Sorter etter"
          align="left"
          tooltip={false}
          buttonClassName="lib-select"
          trigger={
            <>
              <span className="lib-select__label">Sorter</span>
              {sortDef.label}
              <Icon name="caretDown" size={14} />
            </>
          }
          items={SORTS.filter((s) => !s.hidden || s.key === sort).map((s) => ({
            label: s.label,
            checked: s.key === sort,
            onSelect: () => update({ sort: s.key === 'title' ? null : s.key, order: null }),
          }))}
        />
        {sort !== 'random' && (
          <Menu
            label="Rekkefølge"
            align="left"
            tooltip={false}
            buttonClassName="lib-select"
            trigger={
              <>
                {order === 'asc' ? 'Stigende' : 'Synkende'}
                <Icon name="caretDown" size={14} />
              </>
            }
            items={[
              { label: 'Stigende', checked: order === 'asc', onSelect: () => update({ order: sortDef.order === 'asc' ? null : 'asc' }) },
              { label: 'Synkende', checked: order === 'desc', onSelect: () => update({ order: sortDef.order === 'desc' ? null : 'desc' }) },
            ]}
          />
        )}
        <button className={`lib-select ${showFilters || activeFilters ? 'is-on' : ''}`} onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters} aria-controls="lib-filters" data-nav>
          <Icon name="sliders" size={16} />
          Filtre
          {activeFilters > 0 && <span className="lib-select__badge">{activeFilters}</span>}
        </button>
        {activeFilters > 0 && (
          <button className="lib-toolbar__clear" onClick={() => update({ genre: null, unplayed: null, favorite: null, missingText: null })} data-nav>
            Nullstill
          </button>
        )}
        <span className="lib-controls__spacer" />
        {total != null && <span className="lib-toolbar__count">{total.toLocaleString('nb-NO')}</span>}
      </div>

      {showFilters && (
        <div id="lib-filters" className="lib-filters" data-nav-scope>
          <div className="lib-filters__group">
            <span className="lib-filters__label">Vis</span>
            <div className="chips chips--wrap">
              <select className="chip chip--sm" aria-label="Mangler tekst" value={missingText ?? ''} onChange={e=>update({missingText:e.target.value || null})}>
                <option value="">Alle tekstspor</option>
                {Object.entries({nor:'norsk',eng:'engelsk',swe:'svensk',dan:'dansk'}).map(([code,label])=><option key={code} value={code}>Mangler tekst · {label}</option>)}
              </select>
              <button className={`chip chip--sm ${!unplayed && !favorite ? 'is-active' : ''}`} onClick={() => update({ unplayed: null, favorite: null })} data-nav>
                Alle
              </button>
              <button className={`chip chip--sm ${unplayed ? 'is-active' : ''}`} onClick={() => update({ unplayed: unplayed ? null : '1', favorite: null })} data-nav>
                Usett
              </button>
              <button className={`chip chip--sm ${favorite ? 'is-active' : ''}`} onClick={() => update({ favorite: favorite ? null : '1', unplayed: null })} data-nav>
                Favoritter
              </button>
            </div>
          </div>
          {genres.length > 0 && (
            <div className="lib-filters__group">
              <span className="lib-filters__label">Sjanger</span>
              <div className="chips chips--wrap">
                <button className={`chip chip--sm ${!genre ? 'is-active' : ''}`} onClick={() => update({ genre: null })} data-nav>
                  Alle
                </button>
                {genres.map((g) => (
                  <button key={g.name} className={`chip chip--sm ${genre === g.name ? 'is-active' : ''}`} onClick={() => update({ genre: genre === g.name ? null : g.name })} data-nav>
                    {g.name} <span className="chip__count">{g.count}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className={`lib-body ${letters ? 'has-rail' : ''}`}>
        <div className="lib-body__main">
          {items.length === 0 && loading && <PageLoader />}
          {items.length === 0 && error && <ErrorState error={error} onRetry={() => load(0)} />}
          {items.length === 0 && !loading && !error && total === 0 && (
            <EmptyState icon={type === 'movie' ? 'film' : 'tv'} title="Ingen treff">
              {activeFilters ? 'Prøv å fjerne noen filtre.' : `Ingen titler i ${title || 'biblioteket'} ennå.`}
            </EmptyState>
          )}

          {items.length > 0 && (
            <div className="poster-grid" ref={grid}>
              {items.map((it) => (
                <MediaCard key={it.id} item={it} />
              ))}
            </div>
          )}
          <div ref={sentinel} className="grid-sentinel">
            {loading && items.length > 0 && <Spinner />}
            {error && items.length > 0 && (
              <button className="btn btn--secondary" onClick={() => load(items.length)}>
                Last flere
              </button>
            )}
          </div>
        </div>
        {letters && (
          <nav className="az-rail" aria-label="Hopp til bokstav">
            {RAIL.map((l) => {
              const hit = byLetter.get(l);
              return (
                <button
                  key={l}
                  className={`az-rail__letter ${activeLetter === l ? 'is-active' : ''}`}
                  disabled={!hit}
                  onClick={() => void jump(l)}
                  aria-label={hit ? `${l === '#' ? 'Tall og tegn' : l}: ${hit.count} ${hit.count === 1 ? 'tittel' : 'titler'}` : `${l}: ingen titler`}
                  data-nav
                >
                  {l}
                </button>
              );
            })}
          </nav>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────────── Kategorier */

function Categories({ type, libraryId, onPick }: { type: 'movie' | 'show'; libraryId?: string; onPick: (genre: string) => void }) {
  const [genres, setGenres] = useState<Genre[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setGenres(null);
    api
      .genres(type, libraryId)
      .then(setGenres)
      .catch((e) => setError(errorMessage(e)));
  }, [type, libraryId]);

  if (error) return <div className="page"><ErrorState error={error} /></div>;
  if (!genres) return <PageLoader />;
  if (!genres.length)
    return (
      <div className="page">
        <EmptyState icon="tag" title="Ingen sjangre ennå">
          Sjangre hentes fra metadata. Legg inn en TMDB-nøkkel for å få dem automatisk.
        </EmptyState>
      </div>
    );
  return (
    <div className="page">
      <div className="genre-grid">
        {genres.map((g) => (
          <button key={g.name} className="genre-tile" onClick={() => onPick(g.name)} data-nav aria-label={`${g.name}, ${g.count} titler`}>
            <Img src={g.backdropUrl} title={g.name} width={640} showTitle={false} />
            <span className="genre-tile__scrim" aria-hidden />
            <span className="genre-tile__text" aria-hidden>
              <span className="genre-tile__name">{g.name}</span>
              <span className="genre-tile__count">
                {g.count} {g.count === 1 ? 'tittel' : 'titler'}
              </span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
