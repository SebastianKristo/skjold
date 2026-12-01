import { newId, now } from './util/misc.js';

export interface Task {
  id: string;
  type: string;
  title: string;
  progress: number;
  status: 'queued' | 'running' | 'done' | 'failed';
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  /** Stabil type for klientene (scan, metadata, segments, trickplay, chapters, download, free-download, arr-download, maintenance …). */
  kind: string;
  /** Norsk tekst for hva som skjer – «Skanner Serier», «Lager forhåndsbilder» (aktivitetsknappen i toppfeltet). */
  label: string;
  /** Det som behandles akkurat nå, f.eks. «Suits – Sesong 6». null når det ikke er kjent. */
  item: string | null;
}

/** Norske etiketter for Skjolds egne oppgavetyper (når enqueue ikke får en egen). */
export const TASK_LABELS: Record<string, string> = {
  scan: 'Skanner biblioteket',
  metadata: 'Henter metadata',
  segments: 'Finner intro og rulletekst',
  trickplay: 'Lager forhåndsbilder',
  download: 'Gjør klar for nedlasting',
  'free-download': 'Laster ned (Gratis filmer)',
  maintenance: 'Vedlikehold',
  'engine-migrate': 'Flytter til Jellyfin',
};

export interface TaskInfo {
  /** Norsk etikett; standard etter typen (TASK_LABELS). */
  label?: string;
  /** Det som behandles fra start. */
  item?: string | null;
}

const tasks = new Map<string, Task>();
const queues = new Map<string, Promise<void>>();
const dedupe = new Map<string, string>(); // key -> task id (queued/running)

/** Fremdrift 0–1, eventuelt ny tittel og hva som behandles nå (`item`, vises under etiketten). */
export type Progress = (p: number, title?: string, item?: string | null) => void;

// Queues with a concurrency limit (e.g. «downloads» = Maks samtidige bakgrunnstranskodinger); others run one at a time.
const limits = new Map<string, () => number>();
const active = new Map<string, number>();
const waiters = new Map<string, (() => void)[]>();
export function setQueueConcurrency(queue: string, fn: () => number) {
  limits.set(queue, fn);
}
async function acquire(queue: string) {
  const max = Math.max(1, limits.get(queue)!());
  if ((active.get(queue) ?? 0) < max) {
    active.set(queue, (active.get(queue) ?? 0) + 1);
    return;
  }
  await new Promise<void>((r) => waiters.set(queue, [...(waiters.get(queue) ?? []), r]));
  active.set(queue, (active.get(queue) ?? 0) + 1);
}
function release(queue: string) {
  active.set(queue, Math.max(0, (active.get(queue) ?? 1) - 1));
  const max = Math.max(1, limits.get(queue)!());
  const w = waiters.get(queue) ?? [];
  // Wake as many waiters as there are free slots (the limit may have been raised meanwhile)
  let free = max - (active.get(queue) ?? 0);
  while (w.length && free-- > 0) w.shift()!();
}

type FailListener = (task: Task, error: unknown) => void;
const failListeners = new Set<FailListener>();
/** Called when a task fails (Varsler). */
export function onTaskFailed(fn: FailListener) {
  failListeners.add(fn);
}

/**
 * Enqueue a background task. Tasks in the same queue run one at a time.
 * `key` dedupes identical queued/running tasks (e.g. scanning the same library twice).
 */
export function enqueue(
  queue: string,
  type: string,
  title: string,
  fn: (progress: Progress) => Promise<void>,
  key?: string,
  info: TaskInfo = {},
): Task {
  if (key) {
    const existing = dedupe.get(key);
    if (existing) {
      const t = tasks.get(existing);
      if (t && (t.status === 'queued' || t.status === 'running')) return t;
    }
  }
  const task: Task = {
    id: newId(), type, title, progress: 0, status: 'queued', startedAt: null, finishedAt: null, error: null,
    kind: type, label: info.label ?? TASK_LABELS[type] ?? title, item: info.item ?? null,
  };
  tasks.set(task.id, task);
  if (key) dedupe.set(key, task.id);
  const body = async () => {
    task.status = 'running';
    task.startedAt = now();
    try {
      await fn((p, t, item) => {
        task.progress = Math.max(0, Math.min(1, p));
        if (t) task.title = t;
        if (item !== undefined) task.item = item;
      });
      task.status = 'done';
      task.progress = 1;
    } catch (e: any) {
      task.status = 'failed';
      task.error = String(e?.message ?? e);
      console.error(`[task] ${type} failed:`, e);
      for (const fn of failListeners) {
        try {
          fn(task, e);
        } catch {
          /* ignore */
        }
      }
    } finally {
      task.finishedAt = now();
      if (key && dedupe.get(key) === task.id) dedupe.delete(key);
      prune();
    }
  };
  if (limits.has(queue)) {
    void (async () => {
      await acquire(queue);
      try {
        await body();
      } finally {
        release(queue);
      }
    })();
    return task;
  }
  const prev = queues.get(queue) ?? Promise.resolve();
  const next = prev.then(body);
  queues.set(queue, next);
  return task;
}

function prune() {
  const finished = [...tasks.values()].filter((t) => t.status === 'done' || t.status === 'failed');
  if (finished.length > 50) {
    finished
      .sort((a, b) => (a.finishedAt ?? '').localeCompare(b.finishedAt ?? ''))
      .slice(0, finished.length - 50)
      .forEach((t) => tasks.delete(t.id));
  }
}

export function listTasks(): Task[] {
  return [...tasks.values()].sort((a, b) => {
    const rank = (t: Task) => (t.status === 'running' ? 0 : t.status === 'queued' ? 1 : 2);
    return rank(a) - rank(b) || (b.startedAt ?? '').localeCompare(a.startedAt ?? '');
  });
}

/**
 * Slår sammen Skjolds egne oppgaver med andre kilder (Jellyfin, Sonarr/Radarr-køen) for GET /api/tasks:
 * det som kjører eller venter først, så det som er ferdig.
 */
export function mergeTasks(...lists: Task[][]): Task[] {
  const items = lists.flat();
  const rank = (t: Task) => (t.status === 'running' ? 0 : t.status === 'queued' ? 1 : 2);
  // stabil sortering: rekkefølgen innenfor hver gruppe beholdes
  return items.map((t, i) => ({ t, i })).sort((a, b) => rank(a.t) - rank(b.t) || a.i - b.i).map((x) => x.t);
}

/**
 * Jellyfins planlagte oppgaver på norsk (Key eller navn → type og etikett). Ukjente oppgaver beholder navnet fra Jellyfin.
 * Rene funksjon – testet i test/tasks.test.ts.
 */
const JELLYFIN_TASKS: { test: RegExp; kind: string; label: string }[] = [
  { test: /^RefreshLibrary$|scan media library/i, kind: 'scan', label: 'Skanner bibliotekene' },
  { test: /trickplay/i, kind: 'trickplay', label: 'Lager forhåndsbilder' },
  { test: /chapter.?images?/i, kind: 'chapters', label: 'Lager kapittelbilder' },
  { test: /intro|credits|skipper/i, kind: 'segments', label: 'Finner intro og rulletekst' },
  { test: /segment/i, kind: 'segments', label: 'Leser mediesegmenter' },
  { test: /keyframe/i, kind: 'keyframes', label: 'Leser nøkkelbilder' },
  { test: /subtitle/i, kind: 'subtitles', label: 'Laster ned undertekster' },
  { test: /theme.?song|theme.?music/i, kind: 'theme', label: 'Laster ned temasanger' },
  { test: /guide/i, kind: 'livetv', label: 'Oppdaterer TV-guiden' },
  { test: /people|person/i, kind: 'metadata', label: 'Oppdaterer personer' },
  { test: /audio.?normali[sz]ation/i, kind: 'audio', label: 'Måler lydnivå' },
  { test: /transcod/i, kind: 'cleanup', label: 'Rydder transkodingsmappen' },
  { test: /cache/i, kind: 'cleanup', label: 'Rydder bufferen' },
  { test: /log/i, kind: 'cleanup', label: 'Rydder logger' },
  { test: /plugin/i, kind: 'plugins', label: 'Oppdaterer plugins' },
  { test: /optimi[sz]e|database/i, kind: 'maintenance', label: 'Optimaliserer databasen' },
  { test: /collection|playlist/i, kind: 'maintenance', label: 'Rydder samlinger og spillelister' },
];

export function jellyfinTaskInfo(key: string | null | undefined, name: string | null | undefined): { kind: string; label: string } {
  const k = key ?? '';
  const n = name ?? '';
  const hit = JELLYFIN_TASKS.find((t) => t.test.test(k)) ?? JELLYFIN_TASKS.find((t) => t.test.test(n));
  return hit ? { kind: hit.kind, label: hit.label } : { kind: 'jellyfin', label: n || k || 'Oppgave i Jellyfin' };
}
