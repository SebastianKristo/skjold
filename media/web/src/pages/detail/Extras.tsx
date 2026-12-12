// «Ekstra» (trailere og ekstramateriale) og trailerknappen på detaljsiden. docs/API.md «Trailere og ekstramateriale».
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/endpoints';
import type { Extra, ExtraKind, ItemDetail } from '../../api/types';
import { Icon } from '../../components/Icon';
import { Img } from '../../components/Img';
import { playHref } from '../../components/PlayContext';
import { Shelf } from '../../components/Shelf';
import { formatRuntime } from '../../utils/format';
import '../../styles/extras.css';

export const EXTRA_LABEL: Record<ExtraKind, string> = {
  trailer: 'Trailer',
  behindTheScenes: 'Bak kulissene',
  deletedScene: 'Slettet scene',
  featurette: 'Featurette',
  interview: 'Intervju',
  short: 'Kortfilm',
  other: 'Ekstra',
};

/**
 * Temamusikken på detaljsiden (egen gren) lytter på denne og toner ut når en trailer starter:
 * `window.addEventListener('skjold:theme-pause', …)`. detail.reason sier hvorfor ('trailer').
 */
export function pauseThemeMusic(reason = 'trailer') {
  window.dispatchEvent(new CustomEvent('skjold:theme-pause', { detail: { reason } }));
}

/** Ekstramaterialet til elementet; sesonger og episoder får seriens (de har sjelden egne). */
export function useExtras(item: ItemDetail) {
  const [own, setOwn] = useState<Extra[] | null>(null);
  const [parent, setParent] = useState<Extra[] | null>(null);
  const showId = item.type === 'season' || item.type === 'episode' ? item.showId : null;
  useEffect(() => {
    const ctrl = new AbortController();
    setOwn(null);
    api.extras(item.id, ctrl.signal).then(setOwn, () => !ctrl.signal.aborted && setOwn([]));
    return () => ctrl.abort();
  }, [item.id]);
  useEffect(() => {
    if (!showId) return setParent([]);
    const ctrl = new AbortController();
    api.extras(showId, ctrl.signal).then(setParent, () => !ctrl.signal.aborted && setParent([]));
    return () => ctrl.abort();
  }, [showId]);
  return { own, parent };
}

function ExtraCard({ extra }: { extra: Extra }) {
  const runtime = formatRuntime(extra.runtime);
  const label = EXTRA_LABEL[extra.kind];
  return (
    <div className="card card--thumb extra-card">
      <div className="card__art">
        <Link to={playHref(extra.id, { t: 0 })} className="card__link" data-nav aria-label={`Spill av ${label.toLowerCase()}: ${extra.title}`} onClick={() => pauseThemeMusic('extra')}>
          <Img src={extra.thumbUrl} title={extra.title} width={560} />
          <span className="extra-card__kind">{label}</span>
          {runtime && <span className="extra-card__time">{runtime}</span>}
        </Link>
        <div className="card__hover" aria-hidden>
          <span className="card__play extra-card__play">
            <Icon name="play" size={26} />
          </span>
        </div>
      </div>
      <div className="card__meta">
        <div className="card__title" title={extra.title}>
          {extra.title}
        </div>
        <div className="card__sub">{label}</div>
      </div>
    </div>
  );
}

/** Raden «Ekstra» (filmer og serier). Ingenting når listen er tom. */
export function ExtrasShelf({ extras }: { extras: Extra[] | null }) {
  if (!extras?.length) return null;
  return (
    <Shelf title="Ekstra" variant="thumb">
      {extras.map((e) => (
        <ExtraCard key={e.id} extra={e} />
      ))}
    </Shelf>
  );
}

/** YouTube-id fra watch?v=, youtu.be/, /embed/, /shorts/ og /v/ – null for alt annet. */
export function youTubeId(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\./, '');
    const ok = (v: string | null | undefined) => (v && /^[\w-]{6,20}$/.test(v) ? v : null);
    if (host === 'youtu.be') return ok(u.pathname.split('/')[1]);
    if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
      if (u.pathname === '/watch') return ok(u.searchParams.get('v'));
      const m = /^\/(?:embed|shorts|v|live)\/([^/?#]+)/.exec(u.pathname);
      if (m) return ok(m[1]);
    }
  } catch {
    /* ikke en adresse */
  }
  return null;
}

/** Trailer fra nettet (YouTube) i et 16:9-vindu over siden. Lukkes med ×, Escape eller klikk utenfor. */
function TrailerModal({ videoId, title, onClose }: { videoId: string; title: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    document.body.classList.add('has-modal');
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.classList.remove('has-modal');
    };
  }, [onClose]);
  return createPortal(
    <div className="trailer-modal" role="dialog" aria-modal="true" aria-label={`Trailer: ${title}`} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="trailer-modal__frame">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0`}
          title={`Trailer: ${title}`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
        <button className="trailer-modal__close" onClick={onClose} aria-label="Lukk traileren" title="Lukk" autoFocus>
          <Icon name="close" size={22} strokeWidth={2.2} />
        </button>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Rund trailerknapp i knapperaden (filmrull). Lokal trailer → vanlig avspiller (tilbake hit etterpå); ellers
 * trailerUrl (YouTube i et vindu, andre adresser i ny fane). Sesonger/episoder bruker sesongens eller seriens
 * trailer. Skjult når det ikke finnes noen.
 */
export function TrailerButton({ item, own, parent }: { item: ItemDetail; own: Extra[] | null; parent: Extra[] | null }) {
  const navigate = useNavigate();
  const [modal, setModal] = useState<string | null>(null);
  const [inherited, setInherited] = useState<string | null>(null);
  const local = own?.find((e) => e.kind === 'trailer') ?? parent?.find((e) => e.kind === 'trailer') ?? null;
  // Sesong/episode uten egen trailerUrl: sesongens (episoder), så seriens
  useEffect(() => {
    setInherited(null);
    if (item.trailerUrl || (item.type !== 'season' && item.type !== 'episode')) return;
    const ctrl = new AbortController();
    const ids = [item.type === 'episode' ? item.seasonId : null, item.showId].filter((x): x is string => !!x);
    // Sesongen og serien hentes samtidig; sesongens trailer vinner
    void Promise.all(ids.map((id) => api.item(id, ctrl.signal).catch(() => null))).then((list) => {
      if (ctrl.signal.aborted) return;
      const url = list.find((d) => d?.trailerUrl)?.trailerUrl;
      if (url) setInherited(url);
    });
    return () => ctrl.abort();
  }, [item.id, item.type, item.trailerUrl, item.seasonId, item.showId]);
  const remote = item.trailerUrl ?? inherited;
  if (!local && !remote) return null;
  const title = item.type === 'episode' || item.type === 'season' ? item.showTitle ?? item.title : item.title;
  const play = () => {
    pauseThemeMusic('trailer');
    if (local) return navigate(playHref(local.id, { t: 0 }));
    const yt = youTubeId(remote);
    if (yt) setModal(yt);
    else if (remote) window.open(remote, '_blank', 'noopener,noreferrer');
  };
  return (
    <>
      <button className="dbtn" onClick={play} aria-label="Spill av trailer" title="Spill av trailer" data-nav>
        <Icon name="filmReel" size={22} />
      </button>
      {modal && <TrailerModal videoId={modal} title={title} onClose={() => setModal(null)} />}
    </>
  );
}
