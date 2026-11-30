// Gratis filmer (docs/GRATIS-FILMER.md): lovlig gratis innhold fra Internet Archive, offisielle YouTube-kanaler,
// Blender Studio og Wikimedia Commons. Plex-oppsett (sidehode, plakatrader med piler) i Silo-stil (avrundede kort,
// piller). Filmene strømmes rett fra kilden: filer i en enkel spiller, YouTube i YouTube sin egen innebygde spiller.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { freeApi, freeHref, freePlayHref, freeFilmsVisible, SOURCE_NAME, type FreeDetail, type FreeItem, type FreeSourceError } from '../api/free';
import { useAuth } from '../auth/AuthContext';
import { EmptyState, ErrorState, PageLoader, Spinner } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { Img } from '../components/Img';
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

/* ───────────────────────────── kort */

function FreeCard({ item, variant }: { item: FreeItem; variant: 'poster' | 'thumb' }) {
  const navigate = useNavigate();
  const img = variant === 'poster' ? item.posterUrl ?? item.thumbUrl : item.thumbUrl ?? item.posterUrl;
  const sub = yearAndRuntime(item);
  return (
    <div className={`card card--${variant} free-card`}>
      <div className="card__art">
        <Link to={freeHref(item)} className="card__link" data-nav aria-label={[item.title, sub, item.licence.label].filter(Boolean).join(', ')}>
          <Img src={img} title={item.title} width={variant === 'poster' ? 342 : 560} />
          <div className="card__quality" aria-hidden>
            <span className={`qbadge free-badge free-badge--${item.source}`}>{item.source === 'youtube' ? 'YouTube' : item.licence.code === 'pd' || item.licence.code === 'cc0' ? 'PD' : 'CC'}</span>
          </div>
        </Link>
        <div className="card__hover">
          <button type="button" className="card__play" tabIndex={-1} aria-label={`Spill av ${item.title}`} title="Spill av" onClick={() => navigate(freePlayHref(item))}>
            <Icon name="play" size={variant === 'poster' ? 24 : 28} />
          </button>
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
      fra kilden – Skjold lagrer ingenting. «Offentlig eiendom» er slik Internet Archive oppgir det, som regel etter amerikansk lov; reglene
      kan være annerledes i Norge.
    </p>
  );
}

/* ───────────────────────────── /gratis */

export function FreeFilmsPage() {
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
              {data.play && (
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
            </div>
            {data.tags.length > 0 && <div className="detail__genres">{data.tags.slice(0, 5).join(', ')}</div>}
            <div className="detail__actions">
              {data.play ? (
                <button className="btn btn--play" onClick={() => navigate(freePlayHref(data))} data-nav>
                  <Icon name="play" size={20} />
                  Spill av
                </button>
              ) : (
                <span className="free-unplayable">
                  <Icon name="info" size={16} /> Fant ingen fil nettleseren kan spille.
                </span>
              )}
              <a className="btn btn--secondary btn--pill free-source-btn" href={data.sourceUrl} target="_blank" rel="noopener noreferrer" data-nav>
                <Icon name="link" size={16} />
                Åpne hos {SOURCE_NAME[data.source]}
              </a>
            </div>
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
  const { data, error, loading } = useAsync(() => (allowed ? freeApi.item(source, id) : Promise.resolve(null)), [allowed, source, id]);
  useDocumentTitle(data ? `${data.title} – Gratis filmer` : 'Gratis filmer');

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
            <strong>{data.title}</strong>
            <span>
              {data.sourceLabel} · {data.licence.label}
            </span>
          </div>
        )}
      </div>
      <div className="free-player__stage">
        {loading && !data && <Spinner size={40} />}
        {error && <p className="free-player__error">{errorMessage(error)}</p>}
        {data && !data.play && <p className="free-player__error">Fant ingen fil nettleseren kan spille.</p>}
        {data?.play?.kind === 'youtube' && (
          <iframe
            className="free-player__frame"
            src={data.play.embedUrl}
            title={data.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        )}
        {data?.play?.kind === 'file' && !failed && (
          <video
            ref={videoRef}
            className="free-player__video"
            src={data.play.url}
            poster={data.thumbUrl ?? undefined}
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
          «{data.title}»{data.attribution ? ` – ${data.attribution}` : ''} – {data.licence.label}
        </p>
      )}
    </div>
  );
}
