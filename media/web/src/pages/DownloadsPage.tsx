import { TorrentButton } from '../components/arr/Catalog';
import { useMemo } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api/endpoints';
import type { DownloadJob } from '../api/types';
import { useArr } from '../components/arr/ArrBits';
import { DownloadJobRow } from '../components/DownloadJobRow';
import { EmptyState, ErrorState, PageLoader } from '../components/Feedback';
import { PageHeader } from '../components/PageHeader';
import { useToast } from '../components/Toast';
import { formatBytes } from '../utils/format';
import { errorMessage, useAsync, useDocumentTitle, useInterval } from '../utils/hooks';
import { ServerQueue } from './ServerQueue';

interface Group {
  key: string;
  title: string;
  jobs: DownloadJob[];
}

const DL_TABS: { id: 'device' | 'server'; label: string }[] = [
  { id: 'device', label: 'På denne enheten' },
  { id: 'server', label: 'På serveren' },
];

/** Nedlastinger: «På denne enheten» (offline files) / «På serveren» (Sonarr/Radarr queue, docs/ARR.md §5). */
export function DownloadsPage() {
  const arr = useArr();
  const [params, setParams] = useSearchParams();
  const tab = arr.any && params.get('tab') === 'server' ? 'server' : 'device';
  useDocumentTitle('Nedlastinger');
  return (
    <div className="page downloads">
      <PageHeader
        title="Nedlastinger"
        tabs={arr.any ? DL_TABS : undefined}
        tab={tab}
        onTab={(t) => setParams(t === 'server' ? { tab: 'server' } : {}, { replace: true })}
      />
      {tab === 'server' ? <><TorrentButton /><ServerQueue /></> : <DeviceDownloads />}
    </div>
  );
}

function DeviceDownloads() {
  const notify = useToast();
  const { data, error, loading, reload, setData } = useAsync(() => api.downloads(), []);

  const active = data?.some((j) => j.status === 'queued' || j.status === 'processing');
  useInterval(
    () => {
      api.downloads().then(setData).catch(() => undefined);
    },
    active ? 3000 : null,
  );

  const groups = useMemo<Group[]>(() => {
    if (!data) return [];
    const map = new Map<string, Group>();
    for (const j of data) {
      const it = j.item;
      const key = it.type === 'episode' && it.showId ? `show:${it.showId}` : `item:${it.id}`;
      const title = it.type === 'episode' ? it.showTitle ?? 'Serie' : 'Filmer';
      const gkey = it.type === 'episode' ? key : 'movies';
      if (!map.has(gkey)) map.set(gkey, { key: gkey, title, jobs: [] });
      map.get(gkey)!.jobs.push(j);
    }
    for (const g of map.values()) {
      g.jobs.sort(
        (a, b) =>
          (a.item.seasonNumber ?? 0) - (b.item.seasonNumber ?? 0) ||
          (a.item.episodeNumber ?? 0) - (b.item.episodeNumber ?? 0) ||
          a.item.title.localeCompare(b.item.title, 'nb'),
      );
    }
    return [...map.values()].sort((a, b) => (a.key === 'movies' ? -1 : b.key === 'movies' ? 1 : a.title.localeCompare(b.title, 'nb')));
  }, [data]);

  const totalSize = data?.reduce((s, j) => s + (j.status === 'ready' ? j.size ?? 0 : 0), 0) ?? 0;
  const queued = data?.filter((j) => j.status === 'queued' || j.status === 'processing') ?? [];
  const readyCount = data?.filter((j) => j.status === 'ready').length ?? 0;
  const { user, updatePreferences } = useAuth();
  const deleteWatchedDefault = !!user?.preferences.downloadsDeleteWatched;

  const toggleWatched = async (job: DownloadJob, on: boolean) => {
    try {
      const next = await api.setDownloadDeleteWatched(job.id, on);
      setData((d) => (d ?? []).map((j) => (j.id === job.id ? next : j)));
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };

  const remove = async (job: DownloadJob) => {
    try {
      await api.deleteDownload(job.id);
      setData((d) => (d ?? []).filter((j) => j.id !== job.id));
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };

  return (
    <>
      {data && data.length > 0 && (
        <section className="download-space" aria-label="Plassbruk">
          <div className="download-space__row">
            <span className="download-space__big">{formatBytes(totalSize)}</span>
            <span className="muted">
              {readyCount} {readyCount === 1 ? 'fil' : 'filer'} klar
              {queued.length > 0 && ` · ${queued.length} i kø`}
            </span>
          </div>
          {queued.length > 0 && (
            <div className="download-space__bar" aria-hidden>
              <span style={{ flex: readyCount }} />
              <span style={{ flex: queued.length }} />
            </div>
          )}
          <label className="check-row">
            <input
              type="checkbox"
              checked={deleteWatchedDefault}
              onChange={(e) => updatePreferences({ downloadsDeleteWatched: e.target.checked }).catch((err) => notify(errorMessage(err), 'error'))}
            />
            <span>
              <span className="check-row__title">Slett etter sett – standard for nye nedlastinger</span>
              <span className="muted check-row__hint">Gjelder også appene. Du kan endre det for hver fil under.</span>
            </span>
          </label>
        </section>
      )}
      {loading && !data && <PageLoader />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && data.length === 0 && (
        <EmptyState icon="download" title="Ingen nedlastinger">
          Skal du på fly eller på hytta? Trykk på nedlastingsknappen på en film, en sesong eller en serie, velg kvalitet – og ta med
          filene.
        </EmptyState>
      )}
      {groups.map((g) => (
        <section key={g.key} className="downloads__group">
          <h2 className="section-title">{g.title}</h2>
          <ul className="download-list">
            {g.jobs.map((j) => (
              <DownloadJobRow key={j.id} job={j} onDelete={() => remove(j)} onDeleteWatched={(on) => void toggleWatched(j, on)} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
