import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/endpoints';
import type { ItemDetail } from '../api/types';
import { formatRuntime, itemHref } from '../utils/format';
import { errorMessage } from '../utils/hooks';
import { Icon } from './Icon';
import { Img } from './Img';
import { usePlay } from './PlayContext';
import { useToast } from './Toast';

// Behold rekkefølgen innen hver type og start med serverens første forslag.
function alternate(items: ItemDetail[]) {
  const first = items.filter((it) => it.type === items[0]?.type);
  const other = items.filter((it) => it.type !== items[0]?.type);
  const slides: ItemDetail[] = [];
  for (let i = 0; i < Math.max(first.length, other.length); i++) {
    if (first[i]) slides.push(first[i]);
    if (other[i]) slides.push(other[i]);
  }
  return slides;
}

export function Hero({ items, header }: { items: ItemDetail[]; header: ReactNode }) {
  const [selected, setSelected] = useState<string>();
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const slides = alternate(items);
  const index = Math.max(0, slides.findIndex((it) => it.id === selected));
  const nextId = slides.length > 1 ? slides[(index + 1) % slides.length].id : undefined;

  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const stopMotion = () => { if (motion.matches) setPaused(true); };
    const visibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', visibility);
    motion.addEventListener('change', stopMotion);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      motion.removeEventListener('change', stopMotion);
    };
  }, []);

  useEffect(() => {
    if (!nextId || paused || hover || focused || hidden) return;
    const timer = window.setTimeout(() => setSelected(nextId), 8000);
    return () => window.clearTimeout(timer);
  }, [nextId, paused, hover, focused, hidden]);

  if (!slides.length) return header;
  const label = paused ? 'Start automatisk bytte' : 'Stans automatisk bytte';
  return (
    <div className="hero"
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHover(true); }}
      onPointerLeave={() => setHover(false)}
    >
      {header}
      <section aria-roledescription="karusell" aria-label="Utvalgt"
        onFocus={(e) => setFocused(!e.target.closest('.hero__toggle'))}
        onBlur={() => setFocused(false)}
      >
        <div className="hero__scrim" />
        <div className="hero__slides">
          {slides.map((item, i) => (
            <HeroSlide key={item.id} item={item} active={i === index} />
          ))}
        </div>
        {slides.length > 1 && (
          <div className="hero__dots">
            <button className="hero__toggle" data-nav aria-label={label} title={label} onClick={() => setPaused(!paused)}>
              <Icon name={paused ? 'play' : 'pause'} size={15} />
            </button>
            {slides.map((it, i) => (
              <button
                key={it.id}
                aria-pressed={i === index}
                aria-label={it.title}
                title={it.title}
                className="hero__dot"
                data-nav
                onClick={() => setSelected(it.id)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function HeroSlide({ item, active }: { item: ItemDetail; active: boolean }) {
  const { play } = usePlay();
  const notify = useToast();
  const episode = item.type === 'show' ? item.nextUp : null;
  const target = episode ?? item;
  const [favorite, setFavorite] = useState(item.userData.favorite);
  const [played, setPlayed] = useState(target.userData.played);
  const [busy, setBusy] = useState(false);
  useEffect(() => setFavorite(item.userData.favorite), [item]);
  useEffect(() => setPlayed(target.userData.played), [target]);

  async function toggle(kind: 'favorite' | 'played') {
    setBusy(true);
    try {
      if (kind === 'favorite') {
        setFavorite((await api.setFavorite(item.id, !favorite)).favorite);
        notify(favorite ? 'Fjernet fra favoritter' : 'Lagt til i favoritter', 'success');
      } else {
        setPlayed((await api.setPlayed(target.id, !played)).played);
        notify(played ? 'Merket som usett' : 'Merket som sett', 'success');
      }
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  const favLabel = favorite ? 'Fjern fra favoritter' : 'Legg til i favoritter';
  const seenLabel = played ? 'Merk som usett' : 'Merk som sett';
  const code = episode && [episode.seasonNumber != null && `Sesong ${episode.seasonNumber}`,
    episode.episodeNumber != null && `Episode ${episode.episodeNumber}`].filter(Boolean).join(' · ');
  const detail = itemHref(item);
  return (
    <div className={`hero__slide${active ? ' is-active' : ''}`} aria-hidden={!active}
      ref={(node) => { if (node) node.inert = !active; }}>
      <Img src={item.backdropUrl || target.thumbUrl || item.posterUrl} title={item.title} width={1920} className="hero__backdrop" showTitle={false} eager={active} />
      <div className="hero__content">
        <div className="hero__eyebrow">
          {[item.studios?.[0] || (item.type === 'show' ? 'Serie' : 'Film'), item.genres?.[0]].filter(Boolean).join('　/　')}
        </div>
        <h1 className="hero__title"><Link to={detail} data-nav>{item.title}</Link></h1>
        <div className="hero__meta">
          <strong>{code || item.year}</strong>
          {target.runtime ? <span>{formatRuntime(target.runtime)}</span> : null}
          {target.badges?.slice(0, 2).map((badge) => <span className="age-box" key={badge}>{badge}</span>)}
        </div>
        <p className="hero__overview">{episode?.overview || item.overview || item.tagline}</p>
        <div className="hero__actions">
          <button className="btn btn--play" data-nav onClick={() => play({ ...target, userData: { ...target.userData, played } })}>
            <Icon name="play" size={18} filled /> {target.userData.position > 0 && !played ? 'Fortsett' : 'Spill av'}
          </button>
          <button data-nav disabled={busy} aria-label={favLabel} title={favLabel} aria-pressed={favorite} onClick={() => toggle('favorite')}>
            <Icon name="bookmark" filled={favorite} />
          </button>
          {target.type !== 'show' && <>
            <button data-nav disabled={busy} aria-label={seenLabel} title={seenLabel} aria-pressed={played} onClick={() => toggle('played')}>
              <Icon name="checkCircle" />
            </button>
            <Link data-nav to={itemHref(target) + '?action=download'} aria-label="Last ned" title="Last ned"><Icon name="download" /></Link>
          </>}
          <Link data-nav to={detail} aria-label="Mer info" title="Mer info"><Icon name="info" /></Link>
        </div>
      </div>
    </div>
  );
}
