// Opptak (DVR, docs/DIREKTE-TV.md § Opptak): «Ta opp dette programmet» / «Ta opp serien» fra programdetaljene og
// spilleren, manuelt opptak (kanal, start og slutt) og opptakssiden med fanene Planlagt, Tar opp nå og Ferdige.
// Ferdige opptak ligger i biblioteket «Opptak» og spilles som vanlige titler – med «Hopp over reklame».
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { bytesText, clock, livetvApi, span, type LiveChannel, type LiveProgram, type Recording, type RecordingRule, type RecordingsOverview } from '../api/livetv';
import { useAuth } from '../auth/AuthContext';
import { EmptyState, ErrorState, PageLoader } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';
import { ChannelChip } from '../player/LivePlayer';
import { errorMessage, useAsync, useInterval } from '../utils/hooks';

const dayFmt = new Intl.DateTimeFormat('nb-NO', { weekday: 'short', day: 'numeric', month: 'short' });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const when = (r: Pick<Recording, 'start' | 'end'>) => `${cap(dayFmt.format(new Date(r.start)))} · ${span(r)}`;

const KEEP_COUNTS = [0, 3, 5, 10, 20];
const KEEP_DAYS = [0, 7, 14, 30, 90];

/**
 * «Ta opp dette programmet» og «Ta opp serien» (med «bare nye», «behold de siste N» og «slett etter X dager»).
 * Vises i programdetaljene (TV-guiden) og i spilleren.
 */
export function RecordActions({ program, onChanged, compact = false }: { program: LiveProgram; onChanged?: (p: LiveProgram) => void; compact?: boolean }) {
  const { user } = useAuth();
  const notify = useToast();
  const [busy, setBusy] = useState(false);
  const [series, setSeries] = useState(false);
  const [newOnly, setNewOnly] = useState(true);
  const [keepCount, setKeepCount] = useState(0);
  const [keepDays, setKeepDays] = useState(0);
  if (user?.isKid || program.placeholder || Date.parse(program.end) <= Date.now()) return null;

  if (program.recording) {
    return (
      <div className="rec-state">
        <span className="rec-dot" aria-hidden /> {program.recording === 'series' ? 'Serien tas opp' : 'Programmet tas opp'}
        <Link to="/tv/opptak" className="rec-state__link" data-nav>
          Opptak ›
        </Link>
      </div>
    );
  }

  const record = async (asSeries: boolean) => {
    setBusy(true);
    try {
      await livetvApi.recordings.create(
        asSeries ? { programId: program.id, series: true, newOnly, keepCount: keepCount || null, keepDays: keepDays || null } : { programId: program.id },
      );
      notify(asSeries ? `«${program.title}» tas opp som serie` : `«${program.title}» tas opp`, 'success');
      onChanged?.({ ...program, recording: asSeries ? 'series' : 'program' });
      setSeries(false);
    } catch (e) {
      notify(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`rec-actions ${compact ? 'rec-actions--compact' : ''}`}>
      <div className="btn-row">
        <button className="btn btn--secondary" onClick={() => void record(false)} disabled={busy} data-nav>
          <Icon name="record" size={16} className="rec-ico" /> Ta opp dette programmet
        </button>
        <button className={`btn btn--secondary ${series ? 'is-on' : ''}`} onClick={() => setSeries((s) => !s)} aria-expanded={series} disabled={busy} data-nav>
          <Icon name="stack" size={16} /> Ta opp serien
        </button>
      </div>
      {series && (
        <div className="rec-series">
          <p className="rec-series__help">Alle sendinger av «{program.title}» på denne kanalen.</p>
          <label className="rec-check">
            <input type="checkbox" checked={newOnly} onChange={(e) => setNewOnly(e.target.checked)} /> Bare nye episoder (ikke reprise)
          </label>
          <div className="rec-series__row">
            <label>
              Behold
              <select value={keepCount} onChange={(e) => setKeepCount(Number(e.target.value))}>
                {KEEP_COUNTS.map((n) => (
                  <option key={n} value={n}>
                    {n ? `de siste ${n}` : 'alle'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Slett etter
              <select value={keepDays} onChange={(e) => setKeepDays(Number(e.target.value))}>
                {KEEP_DAYS.map((n) => (
                  <option key={n} value={n}>
                    {n ? `${n} dager` : 'aldri'}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button className="btn btn--primary" onClick={() => void record(true)} disabled={busy} data-nav>
            {busy ? 'Lagrer …' : 'Ta opp serien'}
          </button>
        </div>
      )}
    </div>
  );
}

/** Manuelt opptak: kanal, start og slutt (lokal tid). */
export function ManualRecordingModal({ channels, onClose, onSaved }: { channels: LiveChannel[]; onClose: () => void; onSaved: (o: RecordingsOverview) => void }) {
  const notify = useToast();
  const local = (t: number) => {
    const d = new Date(t - new Date(t).getTimezoneOffset() * 60_000);
    return d.toISOString().slice(0, 16);
  };
  const start0 = Math.ceil(Date.now() / 300_000) * 300_000;
  const [channelId, setChannelId] = useState(channels[0]?.id ?? '');
  const [start, setStart] = useState(local(start0));
  const [end, setEnd] = useState(local(start0 + 3600_000));
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await livetvApi.recordings.create({ channelId, start: new Date(start).toISOString(), end: new Date(end).toISOString(), title: title.trim() || undefined });
      notify('Opptaket er planlagt', 'success');
      onSaved(r.overview);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Manuelt opptak" onClose={onClose} size="sm" icon="record">
      <div className="rec-form">
        <label>
          Kanal
          <select value={channelId} onChange={(e) => setChannelId(e.target.value)}>
            {channels.map((c) => (
              <option key={c.id} value={c.id}>
                {c.number ?? ''} {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Start
          <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label>
          Slutt
          <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <label>
          Navn (valgfritt)
          <input type="text" value={title} placeholder="F.eks. Fotballkamp" onChange={(e) => setTitle(e.target.value)} maxLength={120} />
        </label>
        {error && (
          <p className="rec-error" role="alert">
            <Icon name="info" size={16} /> {error}
          </p>
        )}
        <div className="btn-row">
          <button className="btn btn--primary" onClick={() => void save()} disabled={busy || !channelId}>
            {busy ? 'Lagrer …' : 'Planlegg opptak'}
          </button>
          <button className="btn btn--secondary" onClick={onClose}>
            Avbryt
          </button>
        </div>
      </div>
    </Modal>
  );
}

type RecTab = 'scheduled' | 'recording' | 'done';
const REC_TABS: { id: RecTab; label: string }[] = [
  { id: 'scheduled', label: 'Planlagt' },
  { id: 'recording', label: 'Tar opp nå' },
  { id: 'done', label: 'Ferdige' },
];

/** Opptakssiden: Planlagt / Tar opp nå / Ferdige, seriene, diskplass og manuelt opptak. */
export function RecordingsView() {
  const { user } = useAuth();
  const notify = useToast();
  const navigate = useNavigate();
  const [tab, setTab] = useState<RecTab>('scheduled');
  const [tick, setTick] = useState(0);
  const { data, error, loading, reload, setData } = useAsync((signal) => livetvApi.recordings.list(signal), [tick]);
  const channels = useAsync((signal) => livetvApi.channels(signal), []);
  const [manual, setManual] = useState(false);
  useInterval(() => setTick((t) => t + 1), 15_000);

  const groups = useMemo(() => {
    const list = data?.recordings ?? [];
    return {
      scheduled: list.filter((r) => r.status === 'scheduled').sort((a, b) => Date.parse(a.start) - Date.parse(b.start)),
      recording: list.filter((r) => r.status === 'recording'),
      done: list.filter((r) => r.status === 'done' || r.status === 'failed' || r.status === 'cancelled').sort((a, b) => Date.parse(b.start) - Date.parse(a.start)),
    };
  }, [data]);

  if (user?.isKid) return <EmptyState icon="record" title="Opptak">Barneprofiler kan ikke ta opp.</EmptyState>;
  if (loading && !data) return <PageLoader />;
  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return null;
  const st = data.status;
  const failed = groups.done.filter((r) => r.status === 'failed' && r.finishedAt && Date.now() - Date.parse(r.finishedAt) < 7 * 86400_000);

  const act = async (fn: () => Promise<RecordingsOverview>, ok: string) => {
    try {
      setData(await fn());
      notify(ok, 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };

  const shown = groups[tab];
  return (
    <section className="recs" aria-label="Opptak">
      <div className="recs__bar">
        <div className="recs__tabs" role="tablist" aria-label="Opptak">
          {REC_TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={`tvg-day ${tab === t.id ? 'is-on' : ''}`} onClick={() => setTab(t.id)} data-nav>
              {t.label}
              {groups[t.id].length > 0 && <span className="recs__n tabular">{groups[t.id].length}</span>}
              {t.id === 'recording' && groups.recording.length > 0 && <span className="rec-dot" aria-hidden />}
            </button>
          ))}
        </div>
        <div className="recs__disk" title={st.folder}>
          <Icon name="folder" size={16} />
          {st.disk ? (
            <>
              <span className="tabular">{bytesText(st.disk.free)} ledig</span>
              <span className="recs__meter" aria-hidden>
                <span style={{ width: `${Math.min(100, (1 - st.disk.free / Math.max(1, st.disk.total)) * 100)}%` }} />
              </span>
              <span className="tabular recs__used">opptak {bytesText(st.disk.used)}</span>
            </>
          ) : (
            <span>Opptaksmappen finnes ikke</span>
          )}
        </div>
        <button className="btn btn--secondary" onClick={() => setManual(true)} disabled={!channels.data?.length} data-nav>
          <Icon name="plus" size={16} /> Manuelt opptak
        </button>
      </div>

      {failed.length > 0 && (
        <div className="rec-alert" role="alert">
          <Icon name="info" size={18} />
          <span>
            {failed.length === 1 ? `Opptaket «${failed[0]!.title}» feilet` : `${failed.length} opptak feilet`} – {failed[0]!.error ?? 'ukjent feil'}
          </span>
        </div>
      )}

      {shown.length === 0 ? (
        <EmptyState icon="record" title={tab === 'scheduled' ? 'Ingen planlagte opptak' : tab === 'recording' ? 'Ingenting tas opp nå' : 'Ingen ferdige opptak'}>
          {tab === 'scheduled' ? 'Åpne et program i TV-guiden og velg «Ta opp dette programmet» eller «Ta opp serien».' : tab === 'done' ? 'Ferdige opptak havner her og i biblioteket «Opptak».' : null}
        </EmptyState>
      ) : (
        <ul className="recs__list">
          {shown.map((r) => (
            <RecordingRow
              key={r.id}
              r={r}
              canChange={!!user?.isAdmin || r.createdBy === user?.id}
              onPlay={r.itemId ? () => navigate(`/play/${encodeURIComponent(r.itemId!)}`) : undefined}
              onCancel={() => void act(() => livetvApi.recordings.cancel(r.id), r.status === 'recording' ? 'Opptaket er stoppet' : 'Opptaket er avbrutt')}
              onDelete={() => {
                if (window.confirm(r.status === 'done' ? `Slette opptaket «${r.title}» og filen?` : `Fjerne «${r.title}»?`)) void act(() => livetvApi.recordings.remove(r.id), 'Opptaket er slettet');
              }}
              onDetect={user?.isAdmin && r.status === 'done' ? () => void act(() => livetvApi.recordings.detect(r.id), 'Leter etter reklame på nytt') : undefined}
            />
          ))}
        </ul>
      )}

      {data.rules.length > 0 && (
        <>
          <h2 className="recs__h">Serier som tas opp</h2>
          <ul className="recs__list">
            {data.rules.map((rule) => (
              <RuleRow key={rule.id} rule={rule} canChange={!!user?.isAdmin || rule.createdBy === user?.id} onSaved={setData} />
            ))}
          </ul>
        </>
      )}

      <p className="recs__foot">
        Opptakene lagres i <code>{st.folder}</code> og spilles fra biblioteket «Opptak». Buffer: {st.prePad} min før og {st.postPad} min etter.{' '}
        {st.commercials === 'off' ? 'Reklamehopp er av.' : st.comskip && st.commercials === 'auto' ? 'Reklame finnes med Comskip.' : 'Reklame finnes med svart bilde og stillhet (ffmpeg).'}
      </p>

      {manual && channels.data && <ManualRecordingModal channels={channels.data} onClose={() => setManual(false)} onSaved={setData} />}
    </section>
  );
}

function RecordingRow({ r, canChange, onPlay, onCancel, onDelete, onDetect }: {
  r: Recording;
  canChange: boolean;
  onPlay?: () => void;
  onCancel: () => void;
  onDelete: () => void;
  onDetect?: () => void;
}) {
  const live = r.status === 'recording';
  const pct = live ? Math.min(100, Math.max(0, ((Date.now() - Date.parse(r.recordFrom)) / (Date.parse(r.recordTo) - Date.parse(r.recordFrom))) * 100)) : 0;
  const ads = r.commercials;
  return (
    <li className={`rec-row ${r.status === 'failed' ? 'is-failed' : ''}`}>
      <ChannelChip channel={{ name: r.channelName, color: r.color, logoUrl: r.logoUrl, logoBackground: r.logoBackground }} size={34} />
      <div className="rec-row__text">
        <div className="rec-row__title">
          {r.title}
          {r.episodeTitle && <span className="rec-row__ep"> · {r.episodeTitle}</span>}
          {r.kind === 'series' && <span className="live-pill">Serie</span>}
          {r.kind === 'manual' && <span className="live-pill">Manuelt</span>}
          {live && (
            <span className="live-badge live-badge--sm rec-badge">
              <span className="live-badge__dot" aria-hidden />
              TAR OPP
            </span>
          )}
        </div>
        <div className="rec-row__meta tabular">
          {r.channelName} · {when(r)}
          {r.status === 'scheduled' && ` · tas opp ${clock(r.recordFrom)}–${clock(r.recordTo)}`}
          {r.status === 'done' && r.size != null && ` · ${bytesText(r.size)}`}
          {r.status === 'done' && ads.status === 'done' && ` · ${ads.count ? `${ads.count} reklamepause${ads.count === 1 ? '' : 'r'}` : 'ingen reklame funnet'}`}
          {r.status === 'done' && (ads.status === 'pending' || ads.status === 'running') && ' · leter etter reklame …'}
          {r.status === 'done' && !r.itemId && ' · venter på biblioteket'}
        </div>
        {live && (
          <div className="tvnow__bar rec-row__bar" aria-hidden>
            <span style={{ width: `${pct}%` }} />
          </div>
        )}
        {r.status === 'failed' && <div className="rec-row__err">{r.error ?? 'Opptaket feilet'}</div>}
        {r.status === 'cancelled' && <div className="rec-row__meta">Avbrutt – det som ble tatt opp, er beholdt.</div>}
      </div>
      <div className="rec-row__acts">
        {onPlay && (
          <button className="btn btn--play" onClick={onPlay} data-nav>
            <Icon name="play" size={16} /> Spill av
          </button>
        )}
        {onDetect && (
          <button className="btn btn--ghost" onClick={onDetect} title="Finn reklame på nytt" aria-label="Finn reklame på nytt" data-nav>
            <Icon name="scan" size={16} />
          </button>
        )}
        {canChange && (r.status === 'scheduled' || live) && (
          <button className="btn btn--secondary" onClick={onCancel} data-nav>
            {live ? 'Stopp' : 'Avbryt'}
          </button>
        )}
        {canChange && !live && r.status !== 'scheduled' && (
          <button className="btn btn--ghost" onClick={onDelete} aria-label={`Slett ${r.title}`} title="Slett" data-nav>
            <Icon name="trash" size={16} />
          </button>
        )}
      </div>
    </li>
  );
}

function RuleRow({ rule, canChange, onSaved }: { rule: RecordingRule; canChange: boolean; onSaved: (o: RecordingsOverview) => void }) {
  const notify = useToast();
  const save = async (fn: () => Promise<RecordingsOverview>, ok: string) => {
    try {
      onSaved(await fn());
      notify(ok, 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };
  return (
    <li className="rec-row">
      <ChannelChip channel={{ name: rule.channelName ?? '', color: null, logoUrl: rule.logoUrl, logoBackground: rule.logoBackground }} size={34} />
      <div className="rec-row__text">
        <div className="rec-row__title">
          {rule.title} {rule.newOnly && <span className="live-pill">Bare nye</span>}
        </div>
        <div className="rec-row__meta">
          {rule.channelName} · {rule.upcoming} planlagt · {rule.recorded} tatt opp · buffer {rule.prePad}/{rule.postPad} min
        </div>
        {canChange && (
          <div className="rec-series__row">
            <label>
              Behold
              <select value={rule.keepCount ?? 0} onChange={(e) => void save(() => livetvApi.recordings.patchRule(rule.id, { keepCount: Number(e.target.value) || null }), 'Lagret')}>
                {KEEP_COUNTS.map((n) => (
                  <option key={n} value={n}>
                    {n ? `de siste ${n}` : 'alle'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Slett etter
              <select value={rule.keepDays ?? 0} onChange={(e) => void save(() => livetvApi.recordings.patchRule(rule.id, { keepDays: Number(e.target.value) || null }), 'Lagret')}>
                {KEEP_DAYS.map((n) => (
                  <option key={n} value={n}>
                    {n ? `${n} dager` : 'aldri'}
                  </option>
                ))}
              </select>
            </label>
            <label className="rec-check">
              <input type="checkbox" checked={rule.newOnly} onChange={(e) => void save(() => livetvApi.recordings.patchRule(rule.id, { newOnly: e.target.checked }), 'Lagret')} /> Bare nye
            </label>
          </div>
        )}
      </div>
      {canChange && (
        <div className="rec-row__acts">
          <button
            className="btn btn--ghost"
            onClick={() => {
              if (window.confirm(`Slutte å ta opp «${rule.title}»? Ferdige opptak beholdes.`)) void save(() => livetvApi.recordings.removeRule(rule.id), 'Serien tas ikke lenger opp');
            }}
            aria-label={`Slutt å ta opp ${rule.title}`}
            title="Slutt å ta opp serien"
            data-nav
          >
            <Icon name="trash" size={16} />
          </button>
        </div>
      )}
    </li>
  );
}
