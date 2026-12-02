import type { ItemSummary } from '../api/types';
import type { AutoNextMode } from './autoNext';
import { Icon } from '../components/Icon';
import { Img } from '../components/Img';
import { formatRuntime, starRating } from '../utils/format';
import { episodeTitle } from '../utils/episodeTitle';

/**
 * «Neste episode». `countdown`: «Spill av om 10» med fyll som går (et klikk spiller av nå). `manual`: tre episoder har
 * startet av seg selv på rad – bare «Spill av neste», videoen stopper på slutten. `off`: «Spill av nå» uten nedtelling.
 */
export function NextEpisodeCard({
  episode,
  mode,
  countdown,
  total,
  onPlay,
  onDismiss,
}: {
  episode: ItemSummary;
  mode: AutoNextMode;
  countdown: number | null;
  total: number;
  onPlay: () => void;
  onDismiss: () => void;
}) {
  const counting = mode === 'countdown' && countdown != null;
  const pct = counting && total > 0 ? (countdown / total) * 100 : 0;
  const label = counting ? `Spill av om ${countdown}` : mode === 'manual' ? 'Spill av neste' : 'Spill av nå';
  return (
    <div className="next-card glass" role="dialog" aria-label="Neste episode">
      <div className="next-card__thumb">
        <Img src={episode.thumbUrl ?? episode.backdropUrl} title={episode.title} width={400} />
      </div>
      <div className="next-card__body">
        <div className="next-card__label">Neste episode</div>
        <div className="next-card__title">
          {episode.seasonNumber != null && <span className="muted">Sesong {episode.seasonNumber} · </span>}
          {episodeTitle(episode)}
        </div>
        {mode === 'manual' ? (
          <div className="next-card__meta">Spill av neste når du er klar</div>
        ) : (formatRuntime(episode.runtime) || starRating(episode.rating)) && (
          <div className="next-card__meta">{[formatRuntime(episode.runtime), starRating(episode.rating)].filter(Boolean).join(' · ')}</div>
        )}
        <div className="next-card__actions">
          <button className="btn btn--play btn--sm next-card__play" onClick={onPlay} autoFocus>
            {counting && <span className="next-card__fill" style={{ width: `${100 - pct}%` }} aria-hidden />}
            <Icon name="play" size={14} />
            <span>{label}</span>
          </button>
          <button className="btn btn--glass btn--sm" onClick={onDismiss}>
            Lukk
          </button>
        </div>
      </div>
    </div>
  );
}
