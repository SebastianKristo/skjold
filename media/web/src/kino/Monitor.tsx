import { useEffect, useState } from 'react';
import { admin, type Overview } from '../api/admin';
import { livetvApi, span, type LiveChannel } from '../api/livetv';
import { api } from '../api/endpoints';
import type { Task } from '../api/types';

export function Monitor({ page }: { page: string }) {
  const [data, set] = useState<Overview>(),
    [tv, channels] = useState<LiveChannel[]>(),
    [tasks, jobs] = useState<Task[]>(),
    [error, fail] = useState(false);
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        if (page === 'Serveroversikt') {
          const r = await admin.overview();
          if (active) set(r);
        }
        if (page === 'Direkte-TV') {
          const r = await livetvApi.channels();
          if (active) channels(r);
        }
        if (page === 'Vedlikehold') {
          const r = await api.tasks();
          if (active) jobs(r);
        }
        if (active) fail(false);
      } catch {
        if (active) fail(true);
      }
    }
    refresh();
    const timer = setInterval(
      () => {
        if (!document.hidden) refresh();
      },
      page === 'Direkte-TV' ? 60000 : 15000,
    );
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [page]);
  if (error) return <p>Kunne ikke oppdatere oversikten. Prøver igjen automatisk.</p>;
  if (tv)
    return (
      <>
        <h2>På lufta nå</h2>
        {!tv.length && <p>Det er ingen tilgjengelige kanaler.</p>}
        {tv.map((c) => (
          <a key={c.id} className="kentry" href={'/tv/play/' + encodeURIComponent(c.id)}>
            <b>{c.name}</b>
            {c.now ? span(c.now) + ' · ' + c.now.title : 'Se direkte'}
            {c.next && <span>Neste · {c.next.title}</span>}
          </a>
        ))}
      </>
    );
  if (tasks)
    return (
      <>
        <h2>Oppgaver på serveren</h2>
        {!tasks.length && <p>Ingen oppgaver å vise.</p>}
        {tasks.map((t) => (
          <div key={t.id} className="kentry">
            <b>{t.label || t.title}</b>
            {t.item || t.result || t.status}
          </div>
        ))}
      </>
    );
  if (!data) return <p>Henter data …</p>;
  const {
    stats,
    system: { load },
  } = data;
  return (
    <>
      <h2>
        {stats.movies} filmer · {stats.shows} serier · {stats.users} brukere
      </h2>
      <p>
        {stats.transcodes} omkodinger · {stats.outMbps.toFixed(1)} Mbit/s ut
      </p>
      {Object.entries({
        Prosessor: load.processCpuPct / 100,
        Minne: 1 - load.freeMemBytes / load.totalMemBytes,
        Lagring: 1 - stats.storage.freeBytes / stats.storage.totalBytes,
      }).map(
        ([title, value]) =>
          Number.isFinite(value) && (
            <div key={title} className="kentry">
              <b>{title}</b>
              {Math.round(value * 100)} %<progress value={value} />
            </div>
          ),
      )}
    </>
  );
}
