// Gratis filmer (docs/GRATIS-FILMER.md): lovlig gratis innhold fra Internet Archive, offisielle YouTube-kanaler,
// Blender Studio og Wikimedia Commons. Plex-oppsett (sidehode, plakatrader med piler) i Silo-stil (avrundede kort,
// piller). Filmene strømmes rett fra kilden: filer i en enkel spiller, YouTube i YouTube sin egen innebygde spiller.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  freeApi,
  freeCanDownload,
  freeDownloadLabel,
  freeHref,
  freePlayHref,
  freeFilmsVisible,
  SOURCE_NAME,
  type FreeDetail,
  type FreeDownload,
  type FreeDownloadState,
  type FreeEpisode,
  type FreeItem,
  type FreeSourceError,
} from '../api/free';
import { useAuth } from '../auth/AuthContext';
import { EmptyState, ErrorState, PageLoader, Spinner } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { Img } from '../components/Img';
import { Menu, type MenuItem } from '../components/Menu';
import { useToast } from '../components/Toast';
import { PageHeader, posterVars, usePosterSize } from '../components/PageHeader';
import { Shelf } from '../components/Shelf';
import { usePlayerHost } from '../player/PlayerHost';
import { formatRuntime } from '../utils/format';
import { errorMessage, useAsync, useDebounced, useDocumentTitle } from '../utils/hooks';
import '../styles/free.css';

/** Siden finnes bare når modulen er på og brukeren har tilgang. */
function useFreeAccess() {
  const { system, user } = useAuth();
  return freeFilmsVisible(system, user);
}

function NoAccess() {
  return (
    <div className="page page--padded-top">
      <EmptyState icon="filmReel" title="Gratis filmer er ikke slått på" action={<Link to="/" className="btn btn--secondary" data-nav>Til forsiden</Link>}>
        En administrator kan slå det på under Innstillinger › Gratis filmer.
      </EmptyState>
    </div>
  );
}

const yearAndRuntime = (it: Pick<FreeItem, 'year' | 'runtime'>) => [it.year ? String(it.year) : null, formatRuntime(it.runtime)].filter(Boolean).join(' · ');

/* ───────────────────────────── nedlastinger (admin) */

/** Tilstand fra listen over nedlastinger (samme regel som på serveren: én nedlasting, eller alle episodene i serien). */
function stateFrom(list: FreeDownload[]): FreeDownloadState | null {
  if (!list.length) return null;
  const prog = (d: FreeDownload) => (d.status === 'done' ? 1 : d.progress);
  if (list.length === 1) return { status: list[0]!.status, progress: prog(list[0]!) };
  const done = list.filter((d) => d.status === 'done').length;
  const running = list.some((d) => d.status === 'running');
  const queued = list.some((d) => d.status === 'queued');
  const status: FreeDownloadState['status'] = running ? 'running' : queued ? 'queued' : done ? 'done' : list.some((d) => d.status === 'failed') ? 'failed' : 'cancelled';
  return { status, progress: list.reduce((n, d) => n + prog(d), 0) / list.length, done, total: list.length };
}

interface DownloadsCtx {
  isAdmin: boolean;
  /** Levende tilstand for en film, serie eller episode (`<serie-id>#<episode-id>`); undefined = bruk det serveren sendte */
  stateFor: (id: string) => FreeDownloadState | null | undefined;
  start: (item: Pick<FreeItem, 'source' | 'sourceId' | 'title'>, episodes?: string[]) => Promise<void>;
}

const Downloads = createContext<DownloadsCtx>({ isAdmin: false, stateFor: () => undefined, start: async () => undefined });

/** Henter nedlastingene for administratorer, oftere mens noe lastes ned. */
function DownloadsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const isAdmin = !!user?.isAdmin;
  const notify = useToast();
  const [list, setList] = useState<FreeDownload[] | null>(null);
  const load = useCallback(async () => {
    if (!isAdmin) return;
    try {
      setList((await freeApi.downloads()).downloads);
    } catch {
      /* listen er ikke viktig nok til å vise en feil */
    }
  }, [isAdmin]);
  const active = !!list?.some((d) => d.status === 'running' || d.status === 'queued');
  useEffect(() => {
    void load();
    if (!isAdmin) return;
    const t = window.setInterval(() => document.visibilityState === 'visible' && void load(), active ? 2000 : 20000);
    return () => window.clearInterval(t);
  }, [isAdmin, active, load]);
  const value = useMemo<DownloadsCtx>(
    () => ({
      isAdmin,
      stateFor: (id) => {
        if (!list) return undefined;
        const own = list.filter((d) => d.itemId === id);
        return stateFrom(own.length ? own : list.filter((d) => d.seriesId === id));
      },
      start: async (item, episodes) => {
        try {
          const r = await freeApi.download(item.source, item.sourceId, episodes);
          notify(r.downloads.length > 1 ? `${r.downloads.length} episoder lagt i kø` : `«${item.title}» lastes ned til biblioteket`, 'success');
          await load();
        } catch (e) {
          notify(errorMessage(e), 'error');
        }
      },
    }),
    [isAdmin, list, load, notify],
  );
  return <Downloads.Provider value={value}>{children}</Downloads.Provider>;
}

const useDownloads = () => useContext(Downloads);

/** Tilstanden å vise: levende fra listen når den finnes, ellers den serveren sendte med kortet. */
function useDownloadState(id: string, fallback: FreeDownloadState | null | undefined) {
  const live = useDownloads().stateFor(id);
  return live !== undefined ? live : (fallback ?? null);
}

function DownloadPill({ state, className = '' }: { state: FreeDownloadState | null; className?: string }) {
  const label = freeDownloadLabel(state);
  if (!state || !label) return null;
  return (
    <span className={`free-state free-state--${state.status} ${className}`}>
      {state.status === 'done' && <Icon name="check" size={12} strokeWidth={3} />}
      {state.status === 'running' && <Icon name="download" size={12} />}
      {label}
    </span>
  );
}

const isBusy = (d: FreeDownloadState | null) => !!d && (d.status === 'running' || d.status === 'queued');
const isComplete = (d: FreeDownloadState | null) => !!d && d.status === 'done' && (!d.total || (d.done ?? 0) >= d.total);

/* ───────────────────────────── kort */

function FreeCard({ item, variant }: { item: FreeItem; variant: 'poster' | 'thumb' }) {
  const navigate = useNavigate();
  const dl = useDownloads();
  const state = useDownloadState(item.id, item.download);
  const series = item.kind === 'series';
  const img = variant === 'poster' ? item.posterUrl ?? item.thumbUrl : item.thumbUrl ?? item.posterUrl;
  const sub = series ? 'Serie' : yearAndRuntime(item);
  const menu: (MenuItem | 'separator')[] = [
    { label: series ? 'Vis episodene' : 'Spill av', icon: series ? 'list' : 'play', onSelect: () => navigate(series ? freeHref(item) : freePlayHref(item)) },
    ...(dl.isAdmin
      ? freeCanDownload(item)
        ? [
            {
              label: series ? 'Last ned alle' : 'Last ned til biblioteket',
              icon: 'download' as const,
              hint: isComplete(state) ? 'Ligger allerede i biblioteket' : isBusy(state) ? freeDownloadLabel(state) ?? undefined : series ? 'Til mappen for serier' : 'Til mappen for filmer',
              onSelect: () => void dl.start(item),
            },
          ]
        : [{ label: 'Kan bare strømmes', icon: 'info' as const, hint: 'YouTube-filmer lastes ikke ned', onSelect: () => undefined }]
      : []),
    'separator',
    { label: `Åpne hos ${SOURCE_NAME[item.source]}`, icon: 'link', onSelect: () => window.open(item.sourceUrl, '_blank', 'noopener,noreferrer') },
  ];
  return (
    <div className={`card card--${variant} free-card`}>
      <div className="card__art">
        <Link to={freeHref(item)} className="card__link" data-nav aria-label={[item.title, sub, item.licence.label, freeDownloadLabel(state)].filter(Boolean).join(', ')}>
          <Img src={img} title={item.title} width={variant === 'poster' ? 342 : 560} />
          <div className="card__quality" aria-hidden>
            <span className={`qbadge free-badge free-badge--${item.source}`}>{item.source === 'youtube' ? 'YouTube' : item.licence.code === 'pd' || item.licence.code === 'cc0' ? 'PD' : 'CC'}</span>
            {series && <span className="qbadge free-badge">Serie</span>}
          </div>
          <DownloadPill state={state} className="free-state--card" />
          {state?.status === 'running' && (
            <span className="card__progress" aria-hidden>
              <span style={{ width: `${Math.min(100, Math.max(2, state.progress * 100))}%` }} />
            </span>
          )}
        </Link>
        <div className="card__hover">
          <button
            type="button"
            className="card__play"
            tabIndex={-1}
            aria-label={series ? `Vis episodene i ${item.title}` : `Spill av ${item.title}`}
            title={series ? 'Vis episodene' : 'Spill av'}
            onClick={() => navigate(series ? freeHref(item) : freePlayHref(item))}
          >
            <Icon name={series ? 'list' : 'play'} size={variant === 'poster' ? 24 : 28} />
          </button>
          <div className="card__tool card__tool--more">
            <Menu label={`Flere valg for ${item.title}`} tooltip={false} portal dataNav={false} buttonClassName="card__tool-btn" trigger={<Icon name="moreVertical" size={19} />} items={menu} />
          </div>
        </div>
      </div>
      <Link to={freeHref(item)} className="card__meta" tabIndex={-1} aria-hidden>
        <div className="card__title" title={item.title}>
          {item.title}
        </div>
        {sub && <div className="card__sub">{sub}</div>}
        <div className="card__sub card__note">{item.source === 'youtube' ? item.sourceLabel : item.licence.label}</div>
      </Link>
    </div>
  );
}

function SourceErrors({ errors }: { errors: FreeSourceError[] }) {
  if (!errors.length) return null;
  return (
    <div className="page free-errors" role="status">
      <Icon name="info" size={16} />
      <span>
        Noen kilder svarer ikke akkurat nå: {errors.map((e) => e.message).join(' · ')}
      </span>
    </div>
  );
}

function LegalNote() {
  return (
    <p className="page free-legal">
      Bare filmer i offentlig eiendom, med Creative Commons-lisens, eller lagt ut gratis av rettighetshaveren selv. Filmene strømmes rett
      fra kilden. Administratorer kan laste ned filmer og serier til biblioteket (lisensen og kilden følger med i en .nfo og kilde.txt);
      YouTube-filmer kan bare strømmes. «Offentlig eiendom» er slik Internet Archive oppgir det, som regel etter amerikansk lov; reglene
      kan være annerledes i Norge.
    </p>
  );
}

/* ───────────────────────────── /gratis */

export function FreeFilmsPage() {
  return (
    <DownloadsProvider>
      <FreeFilmsPageInner />
    </DownloadsProvider>
  );
}

function FreeFilmsPageInner() {
  const allowed = useFreeAccess();
  const { system } = useAuth();
  const [size, setSize] = usePosterSize();
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim(), 350);
  useDocumentTitle('Gratis filmer');
  const rows = useAsync(() => (allowed ? freeApi.rows() : Promise.resolve(null)), [allowed]);
  const search = useAsync((signal) => (allowed && q.length >= 2 ? freeApi.search(q, signal) : Promise.resolve(null)), [allowed, q]);
  if (!allowed) return <NoAccess />;
  const searching = q.length >= 2;

  return (
    <div className="page--padded-top free" style={posterVars(size)}>
      <PageHeader
        className="page"
        title="Gratis filmer"
        subtitle={`${system?.name || 'Skjold'} · lovlig og gratis`}
        size={size}
        onSize={setSize}
        extra={
          <label className="free-search">
            <Icon name="search" size={18} className="free-search__icon" />
            <span className="sr-only">Søk i Gratis filmer</span>
            <input type="search" placeholder="Søk i gratis filmer" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setQuery('')} data-nav />
            {query && (
              <button type="button" className="free-search__clear" onClick={() => setQuery('')} aria-label="Tøm søket" title="Tøm søket">
                <Icon name="close" size={16} />
              </button>
            )}
          </label>
        }
      />

      {searching ? (
        <>
          {search.loading && !search.data && <PageLoader />}
          {search.error && (
            <div className="page">
              <ErrorState error={search.error} onRetry={search.reload} />
            </div>
          )}
          {search.data && <SourceErrors errors={search.data.errors} />}
          {search.data && search.data.sections.length === 0 && (
            <div className="page">
              <EmptyState icon="search" title={`Ingen treff for «${q}»`}>
                Prøv et annet ord, eller søk på originaltittelen.
              </EmptyState>
            </div>
          )}
          <div className="shelves">
            {search.data?.sections.map((s) => (
              <Shelf key={s.source} title={s.source === 'youtube' ? 'Fra YouTube' : s.title} variant={s.source === 'archive' ? 'poster' : 'thumb'}>
                {s.items.map((it) => (
                  <FreeCard key={it.id} item={it} variant={s.source === 'archive' ? 'poster' : 'thumb'} />
                ))}
              </Shelf>
            ))}
          </div>
        </>
      ) : (
        <>
          {rows.loading && !rows.data && <PageLoader />}
          {rows.error && (
            <div className="page">
              <ErrorState error={rows.error} onRetry={rows.reload} />
            </div>
          )}
          {rows.data && <SourceErrors errors={rows.data.errors} />}
          {rows.data && rows.data.rows.length === 0 && (
            <div className="page">
              <EmptyState icon="filmReel" title="Fant ingen filmer" action={<button className="btn btn--secondary" onClick={rows.reload} data-nav>Prøv igjen</button>}>
                Kildene svarte ikke, eller alle er slått av.
              </EmptyState>
            </div>
          )}
          <div className="shelves">
            {rows.data?.rows.map((row) => (
              <Shelf key={row.id} title={row.title} variant={row.layout}>
                {row.items.map((it) => (
                  <FreeCard key={it.id} item={it} variant={row.layout} />
                ))}
              </Shelf>
            ))}
          </div>
        </>
      )}
      {(rows.data || search.data) && <LegalNote />}
    </div>
  );
}

/* ───────────────────────────── /gratis/:source/:id */

function Attribution({ item }: { item: FreeDetail }) {
  const lic = item.licence.url ? (
    <a href={item.licence.url} target="_blank" rel="noopener noreferrer">
      {item.licence.label}
    </a>
  ) : (
    item.licence.label
  );
  return (
    <p className="free-attrib">
      «{item.title}»{item.attribution ? <> – {item.attribution}</> : null} – {lic}
    </p>
  );
}

export function FreeDetailPage() {
  return (
    <DownloadsProvider>
      <FreeDetailPageInner />
    </DownloadsProvider>
  );
}

/** «Last ned til biblioteket» / tilstanden / «Kan bare strømmes» på detaljsiden. */
function DownloadButton({ data }: { data: FreeDetail }) {
  const dl = useDownloads();
  const state = useDownloadState(data.id, data.download);
  const [busy, setBusy] = useState(false);
  const series = data.kind === 'series';
  if (!freeCanDownload(data) || data.downloadable === false) {
    return data.source === 'youtube' ? (
      <span className="free-pill free-pill--yt free-stream-only" title="YouTube-filmer lastes aldri ned">
        Kan bare strømmes
      </span>
    ) : null;
  }
  if (!dl.isAdmin) return <DownloadPill state={state} />;
  if (isBusy(state) || isComplete(state)) return <DownloadPill state={state} />;
  return (
    <>
      <button
        className="btn btn--secondary btn--pill"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await dl.start(data);
          setBusy(false);
        }}
        data-nav
      >
        <Icon name="download" size={16} />
        {series ? (state?.done ? 'Last ned resten' : 'Last ned alle') : 'Last ned til biblioteket'}
      </button>
      {state?.status === 'failed' && <DownloadPill state={state} />}
    </>
  );
}

/** Episodelisten for en serie: spill av hver episode, og last ned én og én (admin). */
function EpisodeList({ series }: { series: FreeDetail }) {
  const navigate = useNavigate();
  const eps = series.episodes ?? [];
  const seasons = [...new Set(eps.map((e) => e.season))];
  return (
    <section className="page free-episodes" aria-label="Episoder">
      <h2 className="free-episodes__title">
        Episoder <span>{eps.length}</span>
      </h2>
      {seasons.map((s) => (
        <div key={s} className="free-episodes__season">
          {seasons.length > 1 && <h3>Sesong {s}</h3>}
          <ol className="free-episodes__list">
            {eps
              .filter((e) => e.season === s)
              .map((e) => (
                <EpisodeRow key={e.id} series={series} ep={e} onPlay={() => navigate(episodePlayHref(series, e))} />
              ))}
          </ol>
        </div>
      ))}
    </section>
  );
}

/** Episoder som er egne Archive-poster spilles fra sin egen side; filer i en post fra seriens spiller (?ep=). */
const episodePlayHref = (series: FreeDetail, e: FreeEpisode) =>
  e.file ? `${freePlayHref(series)}?ep=${encodeURIComponent(e.id)}` : freePlayHref({ source: 'archive', sourceId: e.itemId });

function EpisodeRow({ series, ep, onPlay }: { series: FreeDetail; ep: FreeEpisode; onPlay: () => void }) {
  const dl = useDownloads();
  const state = useDownloadState(`${series.id}#${ep.id}`, ep.download);
  const runtime = formatRuntime(ep.runtime);
  return (
    <li className="free-ep">
      <button className="free-ep__play" onClick={onPlay} aria-label={`Spill av ${ep.title}`} title="Spill av" data-nav>
        <Icon name="play" size={16} />
      </button>
      <span className="free-ep__num">{String(ep.episode).padStart(2, '0')}</span>
      <span className="free-ep__text">
        <strong>{ep.title}</strong>
        <span>{[ep.year ? String(ep.year) : null, runtime, ep.licence.label].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="free-ep__state">
        {state && (isBusy(state) || isComplete(state)) ? (
          <DownloadPill state={state} />
        ) : dl.isAdmin && freeCanDownload(series) ? (
          <button className="free-ep__dl" onClick={() => void dl.start({ ...series, title: ep.title }, [ep.id])} aria-label={`Last ned ${ep.title} til biblioteket`} title="Last ned til biblioteket" data-nav>
            <Icon name="download" size={16} />
          </button>
        ) : null}
      </span>
    </li>
  );
}

function FreeDetailPageInner() {
  const allowed = useFreeAccess();
  const { source = '', id = '' } = useParams();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useAsync(() => (allowed ? freeApi.item(source, id) : Promise.resolve(null)), [allowed, source, id]);
  useDocumentTitle(data?.title ?? 'Gratis filmer');
  if (!allowed) return <NoAccess />;
  if (loading && !data) return <PageLoader />;
  if (error || !data)
    return (
      <div className="page page--padded-top">
        <ErrorState error={error ?? 'Fant ikke filmen'} onRetry={reload} />
      </div>
    );

  const wide = !data.posterUrl;
  const art = data.posterUrl ?? data.thumbUrl;
  const runtime = formatRuntime(data.runtime);
  const isYoutube = data.play?.kind === 'youtube';
  const series = data.kind === 'series';

  return (
    <div className={`detail ${art ? 'detail--backdrop' : ''} free-detail`}>
      <div className="detail__bg" aria-hidden>
        {art && <Img src={data.thumbUrl ?? art} title={data.title} width={1280} showTitle={false} eager />}
        <div className="detail__bg-tint" />
      </div>
      <div className="detail__content">
        <PageHeader className="page" title={<Link to="/gratis">Gratis filmer</Link>} subtitle={data.sourceLabel} />
        <div className="detail__top page">
          <div className={`detail__art ${wide ? 'detail__art--wide' : ''}`}>
            <div className="detail__poster">
              <Img src={art} title={data.title} width={wide ? 780 : 500} eager />
              {data.play && !series && (
                <button className="detail__art-play" onClick={() => navigate(freePlayHref(data))} aria-label={`Spill av ${data.title}`} tabIndex={-1}>
                  <Icon name="play" size={30} />
                </button>
              )}
            </div>
          </div>
          <div className="detail__info">
            <h1 className="detail__title">{data.title}</h1>
            <div className="detail__meta">
              {data.year && <span>{data.year}</span>}
              {runtime && <span>{runtime}</span>}
              <span className={`free-pill free-pill--${data.licence.code === 'pd' || data.licence.code === 'cc0' ? 'pd' : data.source === 'youtube' ? 'yt' : 'cc'}`}>{data.licence.label}</span>
              {isYoutube && <span className="free-pill free-pill--yt">Fra YouTube</span>}
              {series && <span className="free-pill">{data.episodes?.length ?? 0} episoder</span>}
            </div>
            {data.tags.length > 0 && <div className="detail__genres">{data.tags.slice(0, 5).join(', ')}</div>}
            <div className="detail__actions">
              {series ? null : data.play ? (
                <button className="btn btn--play" onClick={() => navigate(freePlayHref(data))} data-nav>
                  <Icon name="play" size={20} />
                  Spill av
                </button>
              ) : (
                <span className="free-unplayable">
                  <Icon name="info" size={16} /> Fant ingen fil nettleseren kan spille.
                </span>
              )}
              <DownloadButton data={data} />
              <a className="btn btn--secondary btn--pill free-source-btn" href={data.sourceUrl} target="_blank" rel="noopener noreferrer" data-nav>
                <Icon name="link" size={16} />
                Åpne hos {SOURCE_NAME[data.source]}
              </a>
            </div>
            {data.seriesId && (
              <p className="free-part-of">
                Del av en serie: <Link to={`/gratis/archive/${encodeURIComponent(data.seriesId.replace(/^archive:/, ''))}`}>se alle episodene</Link>
              </p>
            )}
            {data.overview && <p className="free-overview">{data.overview}</p>}
            <dl className="tech">
              <div className="tech__col">
                <div className="tech__row">
                  <dt>Lisens</dt>
                  <dd>{data.licence.url ? <a href={data.licence.url} target="_blank" rel="noopener noreferrer">{data.licence.label}</a> : data.licence.label}</dd>
                </div>
                {data.attribution && (
                  <div className="tech__row">
                    <dt>{isYoutube ? 'Lagt ut av' : 'Opphav'}</dt>
                    <dd>{data.attribution}</dd>
                  </div>
                )}
                <div className="tech__row">
                  <dt>Kilde</dt>
                  <dd>{data.sourceLabel}</dd>
                </div>
              </div>
            </dl>
            <Attribution item={data} />
          </div>
        </div>
        {series && <EpisodeList series={data} />}
        <LegalNote />
      </div>
    </div>
  );
}

/* ───────────────────────────── /gratis/:source/:id/spill */

/**
 * Spilleren for Gratis filmer: filer spilles rett fra kilden med nettleserens egen spiller (archive.org, Commons og
 * Blender støtter Range), YouTube i YouTube sin innebygde spiller (youtube-nocookie.com). Ingen fremdrift lagres.
 */
export function FreePlayerPage() {
  const allowed = useFreeAccess();
  const { source = '', id = '' } = useParams();
  const navigate = useNavigate();
  const host = usePlayerHost();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [params] = useSearchParams();
  const { data, error, loading } = useAsync(() => (allowed ? freeApi.item(source, id) : Promise.resolve(null)), [allowed, source, id]);
  // En episode i en serie (?ep=<episode-id>): filen fra episodelisten
  const ep = data?.episodes?.find((e) => e.id === params.get('ep')) ?? null;
  const play = ep ? ep.play : data?.play ?? null;
  const title = data ? (ep ? `${data.title} – S${String(ep.season).padStart(2, '0')}E${String(ep.episode).padStart(2, '0')} – ${ep.title}` : data.title) : '';
  useDocumentTitle(data ? `${title} – Gratis filmer` : 'Gratis filmer');

  // En film eller episode i miniavspilleren stoppes – ikke to lydkilder samtidig
  useEffect(() => {
    if (host.session) host.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const back = () => (window.history.length > 1 ? navigate(-1) : navigate(data ? freeHref(data) : '/gratis'));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  if (!allowed) return <NoAccess />;

  return (
    <div className="free-player">
      <div className="free-player__top">
        <button className="free-player__back" onClick={back} aria-label="Tilbake" title="Tilbake" data-nav>
          <Icon name="chevronLeft" size={26} />
        </button>
        {data && (
          <div className="free-player__title">
            <strong>{title}</strong>
            <span>
              {data.sourceLabel} · {data.licence.label}
            </span>
          </div>
        )}
      </div>
      <div className="free-player__stage">
        {loading && !data && <Spinner size={40} />}
        {error && <p className="free-player__error">{errorMessage(error)}</p>}
        {data && !play && <p className="free-player__error">{data.kind === 'series' ? 'Velg en episode på seriesiden.' : 'Fant ingen fil nettleseren kan spille.'}</p>}
        {play?.kind === 'youtube' && (
          <iframe
            className="free-player__frame"
            src={play.embedUrl}
            title={title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        )}
        {play?.kind === 'file' && !failed && (
          <video
            key={play.url}
            ref={videoRef}
            className="free-player__video"
            src={play.url}
            poster={data?.thumbUrl ?? undefined}
            controls
            autoPlay
            playsInline
            preload="metadata"
            onError={() => setFailed('Nettleseren kan ikke spille denne filen. Prøv å åpne den hos kilden.')}
          />
        )}
        {data && failed && (
          <div className="free-player__error">
            <p>{failed}</p>
            <a className="btn btn--secondary btn--pill" href={data.sourceUrl} target="_blank" rel="noopener noreferrer">
              Åpne hos {SOURCE_NAME[data.source]}
            </a>
          </div>
        )}
      </div>
      {data && (
        <p className="free-player__credit">
          «{title}»{data.attribution ? ` – ${data.attribution}` : ''} – {data.licence.label}
        </p>
      )}
    </div>
  );
}
