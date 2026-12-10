import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/endpoints';
import type { DownloadJob, ItemDetail, ItemSummary, QualityId, TravelPreset } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { DownloadJobRow } from '../../components/DownloadJobRow';
import { Spinner } from '../../components/Feedback';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { audioTrackLabel, formatBytes } from '../../utils/format';
import { errorMessage, useInterval } from '../../utils/hooks';

/** Reisevalgene – samme som serveren (GET /api/downloads/presets); brukes til serveren har svart (eller er eldre). */
const PRESETS: TravelPreset[] = [
  { id: 'original', label: 'Original', hint: 'Ingen konvertering. Best bilde, mest plass.', quality: 'original' },
  { id: 'high', label: 'Høy (1080p)', hint: 'Skarpt på store skjermer. Rundt 3,7 GB per time.', quality: '1080p-8' },
  { id: 'medium', label: 'Middels (720p)', hint: 'Godt på nettbrett og laptop. Rundt 1,4 GB per time.', quality: '720p-3' },
  { id: 'small', label: 'Liten (480p)', hint: 'Mange timer på lite plass. Rundt 0,5 GB per time.', quality: '480p-1' },
];

/**
 * «Last ned for reise» (fly eller hytte): film, episode, sesong eller hele serien; Original / Høy / Middels / Liten
 * (mindre kvaliteter konverteres av Jellyfin på serveren), anslått plass, «Slett etter sett». Køen og framdriften står
 * under Nedlastinger.
 */
export function DownloadDialog({ item, season, onClose }: { item: ItemDetail; season?: ItemSummary | null; onClose: () => void }) {
  const { qualities, user } = useAuth();
  const notify = useToast();
  const [presets, setPresets] = useState<TravelPreset[]>(PRESETS);
  const [quality, setQuality] = useState<QualityId>('720p-3');
  const [exact, setExact] = useState(false);
  const [deleteWatched, setDeleteWatched] = useState(!!user?.preferences.downloadsDeleteWatched);
  const [sizes, setSizes] = useState<Record<string, number | null>>({});
  const [count, setCount] = useState<number | null>(null);
  const audioTracks = item.mediaSources[0]?.audioTracks ?? [];
  const [audioIndex, setAudioIndex] = useState<number | undefined>(audioTracks.find((a) => a.default)?.index);
  const [scope, setScope] = useState<'show' | 'season'>(season ? 'season' : 'show');
  const [jobs, setJobs] = useState<DownloadJob[] | null>(null);
  const [busy, setBusy] = useState(false);

  const targetId = item.type === 'show' && scope === 'season' && season ? season.id : item.id;
  const source = item.mediaSources[0];
  /** Lokalt anslag for én fil (eldre servere uten /estimate). */
  const localEstimate = (qid: QualityId) => {
    const q = qualities.find((x) => x.id === qid);
    if (!source || item.type === 'show') return null;
    if (!q || q.id === 'original' || !q.videoBitrate) return source.size;
    return Math.min(source.size || Infinity, ((q.videoBitrate + (q.audioBitrate ?? 128)) * 1000 * source.duration) / 8);
  };

  useEffect(() => {
    api.downloadPresets().then(setPresets, () => undefined);
  }, []);

  // Anslått plass for hvert valg (og for kvaliteten valgt under «Velg nøyaktig kvalitet»)
  useEffect(() => {
    let live = true;
    const ids = [...new Set([...presets.map((p) => p.quality), quality])];
    setSizes({});
    Promise.all(
      ids.map((q) =>
        api.downloadEstimate(targetId, q).then(
          (e) => {
            if (live) setCount(e.count);
            return [q, e.bytes] as const;
          },
          () => [q, localEstimate(q)] as const,
        ),
      ),
    ).then((rows) => live && setSizes(Object.fromEntries(rows)));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetId, presets, quality]);

  const est = sizes[quality] ?? null;

  const start = async () => {
    setBusy(true);
    try {
      const res = await api.createDownload({ itemId: targetId, quality, audioIndex, deleteWatched });
      setJobs(Array.isArray(res) ? res : [res]);
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const active = jobs?.some((j) => j.status === 'queued' || j.status === 'processing');
  useInterval(
    async () => {
      if (!jobs) return;
      try {
        if (jobs.length === 1) {
          const j = await api.download(jobs[0].id);
          setJobs([j]);
        } else {
          const all = await api.downloads();
          const ids = new Set(jobs.map((j) => j.id));
          setJobs(all.filter((j) => ids.has(j.id)));
        }
      } catch {
        /* keep polling */
      }
    },
    active ? 2000 : null,
  );

  return (
    <Modal
      title="Last ned for reise"
      onClose={onClose}
      size="md"
      footer={
        jobs ? (
          <>
            <Link to="/downloads" className="btn btn--secondary" onClick={onClose}>
              Gå til Nedlastinger
            </Link>
            <button className="btn btn--primary" onClick={onClose}>
              Ferdig
            </button>
          </>
        ) : (
          <>
            <button className="btn btn--secondary" onClick={onClose}>
              Avbryt
            </button>
            <button className="btn btn--primary" onClick={start} disabled={busy}>
              {busy ? <Spinner size={18} /> : 'Start nedlasting'}
            </button>
          </>
        )
      }
    >
      {!jobs ? (
        <div className="form">
          {item.type === 'show' && season && (
            <div className="segmented" role="radiogroup" aria-label="Omfang">
              <button role="radio" aria-checked={scope === 'season'} className={scope === 'season' ? 'is-active' : ''} onClick={() => setScope('season')}>
                {season.title}
              </button>
              <button role="radio" aria-checked={scope === 'show'} className={scope === 'show' ? 'is-active' : ''} onClick={() => setScope('show')}>
                Hele serien
              </button>
            </div>
          )}
          <fieldset className="field">
            <legend className="field__label">Kvalitet</legend>
            <div className="radio-list travel-presets">
              {presets.map((p) => (
                <label key={p.id} className={`radio-row travel-preset ${quality === p.quality ? 'is-active' : ''}`}>
                  <input type="radio" name="preset" value={p.id} checked={quality === p.quality} onChange={() => setQuality(p.quality)} />
                  <span className="travel-preset__text">
                    <span className="travel-preset__label">{p.label}</span>
                    <span className="muted travel-preset__hint">{p.hint}</span>
                  </span>
                  <span className="travel-preset__size tabular">{sizes[p.quality] != null ? `ca. ${formatBytes(sizes[p.quality]!)}` : ''}</span>
                </label>
              ))}
            </div>
            <button type="button" className="btn btn--ghost btn--sm travel-presets__more" onClick={() => setExact((x) => !x)} aria-expanded={exact}>
              {exact ? 'Skjul nøyaktige kvaliteter' : 'Velg nøyaktig kvalitet'}
            </button>
            {exact && (
              <div className="radio-list">
                {qualities.map((q) => (
                  <label key={q.id} className={`radio-row ${quality === q.id ? 'is-active' : ''}`}>
                    <input type="radio" name="quality" value={q.id} checked={quality === q.id} onChange={() => setQuality(q.id)} />
                    <span>{q.label}</span>
                    {q.id === 'original' && <span className="muted">Ingen konvertering</span>}
                  </label>
                ))}
              </div>
            )}
          </fieldset>
          <label className="check-row">
            <input type="checkbox" checked={deleteWatched} onChange={(e) => setDeleteWatched(e.target.checked)} />
            <span>
              <span className="check-row__title">Slett etter sett</span>
              <span className="muted check-row__hint">Filen slettes når du har sett ferdig, så det blir plass til mer.</span>
            </span>
          </label>
          {audioTracks.length > 1 && (
            <label className="field">
              <span className="field__label">Lydspor</span>
              <select className="input" value={audioIndex ?? ''} onChange={(e) => setAudioIndex(e.target.value === '' ? undefined : Number(e.target.value))}>
                {audioTracks.map((a) => (
                  <option key={a.index} value={a.index}>
                    {audioTrackLabel(a)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {est != null && (
            <p className="field__hint">
              {count != null && count > 1 ? `${count} episoder · ` : ''}Anslått plass: ca. {formatBytes(est)}
            </p>
          )}
          <p className="field__hint">
            Mindre kvaliteter konverteres på serveren (MP4, H.264/AAC). Følg køen under Nedlastinger, og lagre filen på enheten når den er klar.
            Undertekster følger med som .srt.
          </p>
        </div>
      ) : (
        <ul className="download-list">
          {jobs.map((j) => (
            <DownloadJobRow key={j.id} job={j} compact={jobs.length > 1} />
          ))}
        </ul>
      )}
    </Modal>
  );
}
