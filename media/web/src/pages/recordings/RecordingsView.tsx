// Opptaksmaskinen (docs/DIREKTE-TV.md § Opptak): fanen «Opptak» i Direkte-TV.
//  - Oversikt: det som tar opp nå (fremdrift, «Se fra start», «Stopp»), diskplass med anslag («Plass til ca. 42 timer
//    i 720p»), konfliktvarsler og de neste opptakene som en tidslinje per dag.
//  - Serier og gjentakelser: regelkort (tittel, kanal, kvalitet, hvor mange som ligger og kommer) – rediger, pause, slett.
//  - Ferdige: rutenett med bilde, varighet, kvalitet, størrelse og reklamemerker – spill, behold for alltid, slett, og
//    komprimeringen («Komprimerer … 42 %», «2,1 GB → 540 MB») med «Komprimer nå» i menyen.
// «Nytt opptak» åpner veiviseren (NewRecording.tsx).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type HlsType from 'hls.js';
import { imageUrl, mediaUrl } from '../../api/client';
import {
  REC_COMPRESS,
  REC_QUALITIES,
  REPEAT_LABEL,
  clock,
  compressBytesPerHour,
  livetvApi,
  qualityShort,
  type RecCompress,
  type RecQuality,
  type Recording,
  type RecordingRule,
  type RecordingsOverview,
} from '../../api/livetv';
import { useAuth } from '../../auth/AuthContext';
import { EmptyState, ErrorState, PageLoader, Spinner } from '../../components/Feedback';
import { Icon } from '../../components/Icon';
import { Menu, type MenuEntry } from '../../components/Menu';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { ChannelChip } from '../../player/LivePlayer';
import { loadHls } from '../../player/hlsLoader';
import { preferNativeHls } from '../../player/deviceProfile';
import { errorMessage, useAsync, useInterval } from '../../utils/hooks';
import { commercialsText, compressText, dayLabel, durationText, expectText, groupByDay, leftText, perHourText, progress, sizeText, spaceText, untilText, windowText } from './model';
import { NewRecordingModal, RuleEditModal } from './NewRecording';
import '../../styles/recordings.css';

type Tab = 'overview' | 'rules' | 'done';
const longDay = new Intl.DateTimeFormat('nb-NO', { weekday: 'short', day: 'numeric', month: 'short' });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const chipOf = (r: Pick<Recording, 'channelName' | 'logoUrl' | 'logoBackground'>) => ({ name: r.channelName, color: null, logoUrl: r.logoUrl, logoBackground: r.logoBackground });
const qLabel = (r: { quality?: RecQuality; resolutionLabel?: string | null }) => r.resolutionLabel ?? (r.quality ? qualityShort(r.quality) : null);

export function RecordingsView() {
  const { user } = useAuth();
  const notify = useToast();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('overview');
  const [tick, setTick] = useState(0);
  const { data, error, loading, reload, setData } = useAsync((signal) => livetvApi.recordings.list(signal), [tick]);
  const channels = useAsync((signal) => livetvApi.channels(signal), []);
  const [wizard, setWizard] = useState(false);
  const [editRule, setEditRule] = useState<RecordingRule | null>(null);
  const [watch, setWatch] = useState<Recording | null>(null);
  const [now, setNow] = useState(Date.now());
  // Oftere mens noe komprimeres (fremdriften står på opptaket)
  const compressing = !!data?.recordings.some((r) => r.compression?.status === 'running' || r.compression?.status === 'pending');
  useInterval(() => setTick((t) => t + 1), compressing ? 3_000 : 15_000);
  useInterval(() => setNow(Date.now()), 5_000);

  const groups = useMemo(() => {
    const list = data?.recordings ?? [];
    return {
      live: list.filter((r) => r.status === 'recording'),
      scheduled: list.filter((r) => r.status === 'scheduled').sort((a, b) => Date.parse(a.start) - Date.parse(b.start)),
      done: list.filter((r) => r.status === 'done' || (r.status === 'cancelled' && r.size)).sort((a, b) => Date.parse(b.start) - Date.parse(a.start)),
      failed: list.filter((r) => r.status === 'failed').sort((a, b) => Date.parse(b.start) - Date.parse(a.start)),
    };
  }, [data]);

  if (user?.isKid) return <EmptyState icon="record" title="Opptak">Barneprofiler kan ikke ta opp.</EmptyState>;
  if (loading && !data) return <PageLoader />;
  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return null;

  const canChange = (createdBy: string | null) => !!user?.isAdmin || createdBy === user?.id;
  const act = async (fn: () => Promise<RecordingsOverview>, ok: string) => {
    try {
      setData(await fn());
      notify(ok, 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };
  const play = (r: Recording) => r.itemId && navigate(`/play/${encodeURIComponent(r.itemId)}`);

  const tabs: { id: Tab; label: string; long?: string; n: number }[] = [
    { id: 'overview', label: 'Oversikt', n: groups.scheduled.length + groups.live.length },
    { id: 'rules', label: 'Serier', long: ' og gjentakelser', n: data.rules.length },
    { id: 'done', label: 'Ferdige', n: groups.done.length },
  ];

  return (
    <section className="rm" aria-label="Opptak">
      <div className="rm-bar">
        <div className="segmented rm-tabs" role="tablist" aria-label="Opptak">
          {tabs.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'is-active' : ''} onClick={() => setTab(t.id)} data-nav>
              {t.id === 'overview' && groups.live.length > 0 && <span className="rm-pulse" aria-hidden />}
              <span>
                {t.label}
                {t.long && <span className="rm-tabs__long">{t.long}</span>}
              </span>
              {t.n > 0 && <span className="rm-tabs__n tabular">{t.n}</span>}
            </button>
          ))}
        </div>
        <button className="btn btn--primary rm-new" onClick={() => setWizard(true)} disabled={!channels.data?.length} data-nav>
          <span className="rm-recdot" aria-hidden /> Nytt opptak
        </button>
      </div>

      {tab === 'overview' && (
        <Overview
          data={data}
          live={groups.live}
          scheduled={groups.scheduled}
          failed={groups.failed}
          now={now}
          canChange={canChange}
          onWatch={setWatch}
          onStop={(r) => void act(() => livetvApi.recordings.cancel(r.id), 'Opptaket er stoppet')}
          onCancel={(r) => void act(() => livetvApi.recordings.cancel(r.id), `«${r.title}» tas ikke opp`)}
          onQuality={(r, q) => void act(() => livetvApi.recordings.patch(r.id, { quality: q }), `Kvalitet: ${q ? qualityShort(q) : 'standard'}`)}
          onCompress={(r, c) =>
            void act(() => livetvApi.recordings.patch(r.id, { compress: c }), `Komprimering: ${c ? (REC_COMPRESS.find((x) => x.id === c)?.label ?? c) : 'standard'}`)
          }
          onNew={() => setWizard(true)}
        />
      )}

      {tab === 'rules' &&
        (data.rules.length === 0 ? (
          <EmptyState
            icon="stack"
            title="Ingen serier eller gjentakelser"
            action={
              <button className="btn btn--primary" onClick={() => setWizard(true)} data-nav>
                Nytt opptak
              </button>
            }
          >
            Velg «Serie» for å ta opp alle episoder av et program, eller «Manuelt» med gjentakelse.
          </EmptyState>
        ) : (
          <ul className="rm-rules">
            {data.rules.map((rule) => (
              <RuleCard
                key={rule.id}
                rule={rule}
                canChange={canChange(rule.createdBy)}
                onEdit={() => setEditRule(rule)}
                onPause={() => void act(() => livetvApi.recordings.patchRule(rule.id, { enabled: !rule.enabled }), rule.enabled ? `«${rule.title}» er satt på pause` : `«${rule.title}» tas opp igjen`)}
                onDelete={() => {
                  if (window.confirm(`Slutte å ta opp «${rule.title}»? Ferdige opptak beholdes.`)) void act(() => livetvApi.recordings.removeRule(rule.id), `«${rule.title}» tas ikke lenger opp`);
                }}
              />
            ))}
          </ul>
        ))}

      {tab === 'done' && (
        <>
          {groups.done.length === 0 ? (
            <EmptyState icon="record" title="Ingen ferdige opptak">
              Ferdige opptak havner her og i biblioteket «Opptak».
            </EmptyState>
          ) : (
            <ul className="rm-grid">
              {groups.done.map((r) => (
                <DoneCard
                  key={r.id}
                  r={r}
                  canChange={canChange(r.createdBy)}
                  onPlay={r.itemId ? () => play(r) : undefined}
                  onKeep={() => void act(() => livetvApi.recordings.patch(r.id, { keepForever: !r.keepForever }), r.keepForever ? 'Følger seriens sletteregel igjen' : 'Beholdes for alltid')}
                  onDelete={() => {
                    if (window.confirm(`Slette opptaket «${r.title}» og filen?`)) void act(() => livetvApi.recordings.remove(r.id), 'Opptaket er slettet');
                  }}
                  onDetect={user?.isAdmin ? () => void act(() => livetvApi.recordings.detect(r.id), 'Leter etter reklame på nytt') : undefined}
                  onCompress={(c) => void act(() => livetvApi.recordings.compress(r.id, { compress: c }), `«${r.title}» komprimeres`)}
                  onStopCompress={() => void act(() => livetvApi.recordings.stopCompress(r.id), 'Komprimeringen er stoppet – originalen er beholdt')}
                />
              ))}
            </ul>
          )}
          {groups.failed.length > 0 && (
            <section className="rm-sect">
              <h2 className="rm-h">
                Feilet <span className="rm-h__n tabular">{groups.failed.length}</span>
              </h2>
              <ul className="rm-failed">
                {groups.failed.slice(0, 10).map((r) => (
                  <li key={r.id} className="rm-failed__row">
                    <ChannelChip channel={chipOf(r)} size={26} />
                    <div className="rm-failed__text">
                      <b>{r.title}</b>
                      <span>
                        {cap(longDay.format(new Date(r.start)))} {clock(r.start)} · {r.error ?? 'Opptaket feilet'}
                      </span>
                    </div>
                    {canChange(r.createdBy) && (
                      <button className="icon-btn icon-btn--sm" onClick={() => void act(() => livetvApi.recordings.remove(r.id), 'Fjernet')} aria-label={`Fjern ${r.title}`} title="Fjern" data-nav>
                        <Icon name="close" size={14} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <p className="rm-foot">
        Opptakene lagres i <code>{data.status.folder}</code> og spilles fra biblioteket «Opptak».{' '}
        {data.status.compression && data.status.compression.mode !== 'off'
          ? `Strømmen kopieres og komprimeres etterpå (${data.status.compression.label}, ${perHourText(data.status.compression.bytesPerHour).replace('≈ ', '≈ ')}, ${data.status.compression.codecUsed === 'hevc' ? 'H.265' : 'H.264'}${data.status.compression.hardware ? ` med ${data.status.compression.hardware.toUpperCase()}` : ''}).`
          : 'Strømmen kopieres uten omkoding.'}{' '}
        Buffer som standard: {data.status.prePad} min før og{' '}
        {data.status.postPad} min etter.{' '}
        {data.status.commercials === 'off' ? 'Reklamehopp er av.' : data.status.comskip && data.status.commercials === 'auto' ? 'Reklame finnes med Comskip.' : 'Reklame finnes med svart bilde og stillhet (ffmpeg).'}
      </p>

      {wizard && channels.data && <NewRecordingModal channels={channels.data} defaults={{ prePad: data.status.prePad, postPad: data.status.postPad }} onClose={() => setWizard(false)} onSaved={setData} />}
      {editRule && <RuleEditModal rule={editRule} onClose={() => setEditRule(null)} onSaved={setData} />}
      {watch && <WatchModal r={watch} onClose={() => setWatch(null)} />}
    </section>
  );
}

// ---------------------------------------------------------------- oversikt

function Overview(p: {
  data: RecordingsOverview;
  live: Recording[];
  scheduled: Recording[];
  failed: Recording[];
  now: number;
  canChange: (createdBy: string | null) => boolean;
  onWatch: (r: Recording) => void;
  onStop: (r: Recording) => void;
  onCancel: (r: Recording) => void;
  onQuality: (r: Recording, q: RecQuality | null) => void;
  onCompress: (r: Recording, c: RecCompress | null) => void;
  onNew: () => void;
}) {
  const [all, setAll] = useState(false);
  const st = p.data.status;
  const next = p.scheduled[0];
  const recentFail = p.failed.filter((r) => r.finishedAt && p.now - Date.parse(r.finishedAt) < 7 * 86_400_000);
  const shown = all ? p.scheduled : p.scheduled.slice(0, 12);
  const days = groupByDay(shown, p.now);
  const conflicts = p.data.conflicts ?? [];

  return (
    <>
      <div className="rm-top">
        <div className="rm-now">
          {p.live.length ? (
            p.live.map((r) => <NowCard key={r.id} r={r} now={p.now} canStop={p.canChange(r.createdBy)} onWatch={() => p.onWatch(r)} onStop={() => p.onStop(r)} />)
          ) : (
            <div className="rm-card rm-idle">
              <span className="rm-idle__icon" aria-hidden>
                <Icon name="record" size={22} />
              </span>
              <div>
                <div className="rm-idle__title">Ingenting tas opp nå</div>
                <div className="rm-idle__text">
                  {next ? (
                    <>
                      Neste: <b>{next.title}</b> på {next.channelName} {untilText(next.recordFrom, p.now)}
                    </>
                  ) : (
                    'Ingen planlagte opptak. Velg «Nytt opptak» for å planlegge.'
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
        <DiskCard data={p.data} />
      </div>

      {st.folderProblem && (
        <div className={`rm-alert ${st.folderFallback ? 'rm-alert--warn' : 'rm-alert--danger'}`} role={st.folderFallback ? 'status' : 'alert'}>
          <Icon name="info" size={18} />
          <div>
            <b>{st.folderFallback ? `Opptakene lagres midlertidig i ${st.folder}` : `Opptaksmappen ${st.configuredFolder ?? st.folder} kan ikke brukes`}</b>
            <span>{st.folderProblem}</span>
            {st.folderFallback && <span>Når mappen virker igjen, lagres nye opptak der automatisk. Opptakene i reservemappen ligger i biblioteket «Opptak».</span>}
          </div>
        </div>
      )}

      {conflicts.length > 0 && (
        <div className="rm-alert rm-alert--warn" role="status">
          <Icon name="info" size={18} />
          <div>
            <b>
              {conflicts.length === 1 ? 'Ett opptak' : `${conflicts.length} opptak`} får ikke plass – grensen er {st.maxConcurrent} samtidig
            </b>
            {conflicts.slice(0, 3).map((c) => (
              <span key={c.recordingId}>
                {cap(dayLabel(Date.parse(c.from), p.now).toLowerCase())} {clock(c.from)}: «{c.title}» kolliderer med {c.withTitles.map((t) => `«${t}»`).join(' og ')}. Det starter når et av dem er ferdig.
              </span>
            ))}
          </div>
        </div>
      )}
      {st.enoughSpace === false && (
        <div className="rm-alert rm-alert--danger" role="alert">
          <Icon name="info" size={18} />
          <div>
            <b>For lite plass</b>
            <span>
              De planlagte opptakene trenger ca. {sizeText(st.scheduledBytes)}, men det er bare {sizeText(st.disk?.free)} ledig.
            </span>
          </div>
        </div>
      )}
      {recentFail.length > 0 && (
        <div className="rm-alert rm-alert--danger" role="alert">
          <Icon name="info" size={18} />
          <div>
            <b>{recentFail.length === 1 ? `Opptaket «${recentFail[0]!.title}» feilet` : `${recentFail.length} opptak feilet siste uke`}</b>
            <span>{recentFail[0]!.error ?? 'Ukjent feil'}</span>
          </div>
        </div>
      )}

      <section className="rm-sect" aria-label="Neste opptak">
        <h2 className="rm-h">
          Neste opptak {p.scheduled.length > 0 && <span className="rm-h__n tabular">{p.scheduled.length}</span>}
        </h2>
        {p.scheduled.length === 0 ? (
          <div className="rm-card rm-emptyline">
            <span>Ingen planlagte opptak.</span>
            <button className="btn btn--sm" onClick={p.onNew} data-nav>
              <Icon name="plus" size={14} /> Nytt opptak
            </button>
          </div>
        ) : (
          <>
            {days.map((d) => (
              <div key={d.key} className="rm-day">
                <h3 className="rm-day__h">
                  {d.label} <span className="tabular">{d.items.length} {d.items.length === 1 ? 'opptak' : 'opptak'}</span>
                </h3>
                <ol className="rm-tl">
                  {d.items.map((r) => (
                    <TimelineItem key={r.id} r={r} canChange={p.canChange(r.createdBy)} onCancel={() => p.onCancel(r)} onQuality={(q) => p.onQuality(r, q)} onCompress={(c) => p.onCompress(r, c)} />
                  ))}
                </ol>
              </div>
            ))}
            {p.scheduled.length > shown.length && (
              <button className="btn btn--ghost rm-more" onClick={() => setAll(true)} data-nav>
                Vis alle {p.scheduled.length} planlagte
              </button>
            )}
          </>
        )}
      </section>
    </>
  );
}

function NowCard({ r, now, canStop, onWatch, onStop }: { r: Recording; now: number; canStop: boolean; onWatch: () => void; onStop: () => void }) {
  const pct = progress(r.recordFrom, r.recordTo, now) * 100;
  const bg = imageUrl(r.imageUrl, 960);
  return (
    <article className="rm-card rm-live">
      {bg && <div className="rm-live__bg" style={{ backgroundImage: `url("${bg}")` }} aria-hidden />}
      <div className="rm-live__body">
        <div className="rm-live__head">
          <ChannelChip channel={chipOf(r)} size={30} />
          <span className="rm-live__chan">{r.channelName}</span>
          <span className="rm-livepill">
            <span className="rm-pulse" aria-hidden /> Tar opp
          </span>
        </div>
        <h3 className="rm-live__title">{r.title}</h3>
        {r.episodeTitle && <div className="rm-live__ep">{r.episodeTitle}</div>}
        <div className="rm-live__bar" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Fremdrift">
          <span style={{ width: `${pct}%` }} />
        </div>
        <div className="rm-live__meta tabular">
          <span>
            {clock(r.recordFrom)}–{clock(r.recordTo)}
          </span>
          <span>{leftText(r.recordTo, now)}</span>
          {qLabel(r) && <span className="pill">{qLabel(r)}</span>}
          {r.estimatedBytes ? <span>≈ {sizeText(r.estimatedBytes)}</span> : null}
        </div>
        <div className="rm-live__acts">
          <button className="btn btn--play" onClick={onWatch} data-nav>
            <Icon name="play" size={16} /> Se fra start
          </button>
          {canStop && (
            <button className="btn" onClick={onStop} data-nav>
              <Icon name="stop" size={16} /> Stopp
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

function DiskCard({ data }: { data: RecordingsOverview }) {
  const st = data.status;
  const d = st.disk;
  const q = st.estimate?.quality ?? st.quality ?? 'best';
  const label = REC_QUALITIES.find((x) => x.id === q)?.short ?? q;
  const used = d ? Math.max(0, d.total - d.free) : 0;
  const pctOther = d ? Math.max(0, ((used - d.used) / Math.max(1, d.total)) * 100) : 0;
  const pctRec = d ? (d.used / Math.max(1, d.total)) * 100 : 0;
  const pctPlan = d && st.scheduledBytes ? Math.min(100 - pctOther - pctRec, (st.scheduledBytes / Math.max(1, d.total)) * 100) : 0;
  const hours = st.estimate?.hours ?? null;
  return (
    <article className="rm-card rm-disk" title={st.folder}>
      <div className="rm-disk__label t-label">Lagring</div>
      {d ? (
        <>
          <div className="rm-disk__big tabular">{spaceText(hours, label) ?? 'Ukjent plass'}</div>
          {st.compression && st.compression.mode !== 'off' && (
            <div className="rm-disk__line rm-disk__comp tabular">
              Komprimert ({st.compression.label}, {perHourText(st.compression.bytesPerHour)})
              {st.estimate?.uncompressedHours != null && ` · uten: ca. ${st.estimate.uncompressedHours.toLocaleString('nb-NO')} t`}
            </div>
          )}
          <div className="rm-disk__line tabular">
            {sizeText(d.free)} ledig av {sizeText(d.total)}
          </div>
          <div className="rm-disk__meter" aria-hidden>
            <span className="rm-disk__other" style={{ width: `${pctOther}%` }} />
            <span className="rm-disk__rec" style={{ width: `${pctRec}%` }} />
            <span className="rm-disk__plan" style={{ width: `${pctPlan}%` }} />
          </div>
          <ul className="rm-disk__legend tabular">
            <li>
              <i className="rm-disk__rec" /> Opptak {sizeText(d.used)}
            </li>
            {st.scheduledBytes ? (
              <li>
                <i className="rm-disk__plan" /> Planlagt ≈ {sizeText(st.scheduledBytes)}
              </li>
            ) : null}
            {used - d.used > 0 && (
              <li>
                <i className="rm-disk__other" /> Andre filer {sizeText(used - d.used)}
              </li>
            )}
          </ul>
          <div className="rm-disk__foot">
            <span>{st.maxConcurrent ? `Inntil ${st.maxConcurrent} opptak samtidig` : 'Ingen grense for samtidige opptak'}</span>
            <span>
              Standard: {label}
              {st.compression && st.compression.mode !== 'off' ? ` · ${st.compression.label}` : ''}
            </span>
          </div>
        </>
      ) : (
        <div className="rm-disk__line">{st.folderProblem ?? 'Opptaksmappen finnes ikke. Velg den under Innstillinger › Direkte-TV › Opptak.'}</div>
      )}
    </article>
  );
}

function TimelineItem({
  r,
  canChange,
  onCancel,
  onQuality,
  onCompress,
}: {
  r: Recording;
  canChange: boolean;
  onCancel: () => void;
  onQuality: (q: RecQuality | null) => void;
  onCompress: (c: RecCompress | null) => void;
}) {
  const dur = (Date.parse(r.end) - Date.parse(r.start)) / 1000;
  const items: MenuEntry[] = [
    { section: 'Kvalitet' },
    { label: 'Standard', checked: !r.qualityOverride, onSelect: () => onQuality(null) },
    ...REC_QUALITIES.map((q) => ({ label: q.label, checked: r.qualityOverride === q.id, onSelect: () => onQuality(q.id) })),
    { section: 'Komprimering' },
    { label: 'Standard', hint: r.compressOverride ? undefined : r.compressLabel, checked: !r.compressOverride, onSelect: () => onCompress(null) },
    ...REC_COMPRESS.filter((c) => c.id !== 'custom' || r.compressOverride === 'custom').map((c) => ({
      label: c.label,
      hint: c.id === 'custom' ? `${r.compressMbPerHour ?? ''} MB/t` : c.hint,
      checked: r.compressOverride === c.id,
      onSelect: () => onCompress(c.id),
    })),
    'separator',
    { label: r.kind === 'series' ? 'Ikke ta opp denne episoden' : 'Avbryt opptaket', icon: 'close', danger: true, onSelect: onCancel },
  ];
  return (
    <li className={`rm-tl__item ${r.conflict ? 'is-conflict' : ''}`}>
      <div className="rm-tl__time tabular">
        <b>{clock(r.start)}</b>
        <span>{clock(r.end)}</span>
      </div>
      <span className="rm-tl__dot" aria-hidden />
      <div className="rm-card rm-tl__card">
        <ChannelChip channel={chipOf(r)} size={30} />
        <div className="rm-tl__text">
          <div className="rm-tl__title">
            {r.title}
            {r.episodeTitle && <span className="rm-tl__ep"> · {r.episodeTitle}</span>}
          </div>
          <div className="rm-tl__meta">
            <span className="pill">{r.qualityOverride ? qualityShort(r.qualityOverride) : (r.quality ? qualityShort(r.quality) : 'Standard')}</span>
            {r.compress && r.compress !== 'off' && (
              <span className="pill pill--compress" title="Komprimeres etter opptaket">
                <Icon name="minimize" size={11} /> {r.compressLabel}
              </span>
            )}
            <span className="tabular">{durationText(dur)}</span>
            {r.estimatedBytes ? <span className="tabular">≈ {sizeText(r.estimatedBytes)}</span> : null}
            {r.kind === 'series' && (
              <span className="rm-tag">
                <Icon name="stack" size={12} /> Serie
              </span>
            )}
            {r.repeat && r.repeat !== 'once' && (
              <span className="rm-tag">
                <Icon name="refresh" size={12} /> {REPEAT_LABEL[r.repeat]}
              </span>
            )}
            {r.isRepeat && <span className="rm-tag">Reprise</span>}
            {r.conflict && <span className="pill pill--warning">Konflikt</span>}
          </div>
        </div>
        {canChange && <Menu label={`Valg for ${r.title}`} items={items} buttonClassName="icon-btn icon-btn--sm" trigger={<Icon name="moreVertical" size={16} />} />}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------- regler

function RuleCard({ rule, canChange, onEdit, onPause, onDelete }: { rule: RecordingRule; canChange: boolean; onEdit: () => void; onPause: () => void; onDelete: () => void }) {
  const manual = rule.kind === 'manual';
  const facts = manual
    ? [`${rule.repeat ? REPEAT_LABEL[rule.repeat] : 'Gjentas'} ${rule.startTime ?? ''}`, rule.durationMinutes ? durationText(rule.durationMinutes * 60) : null]
    : [rule.newOnly ? 'Bare nye episoder' : 'Alle sendinger', windowText(rule.timeFrom, rule.timeTo), rule.keepCount ? `Behold de siste ${rule.keepCount}` : null, rule.keepDays ? `Slett etter ${rule.keepDays} dager` : null];
  return (
    <li className={`rm-card rm-rule ${rule.enabled ? '' : 'is-paused'}`}>
      <div className="rm-rule__head">
        {rule.allChannels ? (
          <span className="rm-allch" aria-hidden>
            <Icon name="grid" size={16} />
          </span>
        ) : (
          <ChannelChip channel={{ name: rule.channelName ?? '', color: null, logoUrl: rule.logoUrl, logoBackground: rule.logoBackground }} size={30} />
        )}
        <div className="rm-rule__name">
          <h3>{rule.title}</h3>
          <span>
            {rule.channelName ?? 'Kanalen finnes ikke'} · {manual ? 'Gjentatt opptak' : 'Serie'}
          </span>
        </div>
        {!rule.enabled && <span className="pill pill--warning">Pause</span>}
      </div>
      <div className="rm-rule__facts">
        <span className="pill">{rule.quality ? qualityShort(rule.quality) : 'Standard'}</span>
        {facts.filter(Boolean).map((f) => (
          <span key={f!} className="rm-tag">
            {f}
          </span>
        ))}
      </div>
      <div className="rm-rule__stats">
        <div>
          <b className="tabular">{rule.recorded}</b>
          <span>{rule.recorded === 1 ? 'ligger' : 'ligger'}</span>
        </div>
        <div>
          <b className="tabular">{rule.upcoming}</b>
          <span>kommer</span>
        </div>
        <div className="rm-rule__next">
          <span>Neste</span>
          <b>{rule.nextStart ? `${dayLabel(Date.parse(rule.nextStart))} ${clock(rule.nextStart)}` : rule.enabled ? 'Ikke i guiden ennå' : '–'}</b>
        </div>
      </div>
      {canChange && (
        <div className="rm-rule__acts">
          <button className="btn btn--sm" onClick={onEdit} data-nav>
            <Icon name="pencil" size={14} /> Rediger
          </button>
          <button className="btn btn--sm" onClick={onPause} data-nav>
            <Icon name={rule.enabled ? 'pause' : 'play'} size={14} /> {rule.enabled ? 'Pause' : 'Fortsett'}
          </button>
          <button className="icon-btn icon-btn--sm rm-danger" onClick={onDelete} aria-label={`Slutt å ta opp ${rule.title}`} title="Slett regelen" data-nav>
            <Icon name="trash" size={14} />
          </button>
        </div>
      )}
    </li>
  );
}

// ---------------------------------------------------------------- ferdige

function DoneCard({
  r,
  canChange,
  onPlay,
  onKeep,
  onDelete,
  onDetect,
  onCompress,
  onStopCompress,
}: {
  r: Recording;
  canChange: boolean;
  onPlay?: () => void;
  onKeep: () => void;
  onDelete: () => void;
  onDetect?: () => void;
  onCompress: (c: RecCompress) => void;
  onStopCompress: () => void;
}) {
  const img = imageUrl(r.imageUrl, 480);
  const dur = r.durationSeconds ?? (Date.parse(r.recordTo) - Date.parse(r.recordFrom)) / 1000;
  const ads = commercialsText(r.commercials);
  const c = r.compression;
  const comp = compressText(c);
  const busy = c?.status === 'running' || c?.status === 'pending';
  // «Komprimer nå» i menyen: Liten og Middels med ventet størrelse (aldri mer enn opptaket er nå)
  const after = (mode: RecCompress) => {
    const bph = compressBytesPerHour(mode, r.compressMbPerHour);
    return bph ? Math.min(r.size ?? Infinity, (bph * dur) / 3600) : null;
  };
  const menu: MenuEntry[] = [
    { section: c?.status === 'done' ? 'Komprimer mer' : 'Komprimer nå', hidden: busy || !canChange },
    ...(['small', 'medium'] as RecCompress[]).map((m) => ({
      label: REC_COMPRESS.find((x) => x.id === m)!.label,
      hint: `${expectText(compressBytesPerHour(m, null), dur)}${r.size ? ` (nå ${sizeText(r.size)})` : ''}`,
      hidden: busy || !canChange || (after(m) ?? 0) >= (r.size ?? 0) * 0.95,
      onSelect: () => onCompress(m),
    })),
    {
      label: 'Egendefinert',
      hint: r.compressOverride === 'custom' && r.compressMbPerHour ? `${r.compressMbPerHour} MB/t` : 'Størrelsen fra innstillingene',
      hidden: busy || !canChange,
      onSelect: () => onCompress('custom'),
    },
    { label: c?.status === 'running' ? 'Stopp komprimeringen' : 'Ta ut av komprimeringskøen', icon: 'close', hidden: !busy || !canChange, onSelect: onStopCompress },
  ];
  return (
    <li className="rm-card rm-done">
      <button className="rm-done__thumb" onClick={onPlay} disabled={!onPlay} aria-label={onPlay ? `Spill av ${r.title}` : `${r.title} venter på biblioteket`} data-nav>
        {img ? <img src={img} alt="" loading="lazy" /> : <span className="rm-done__ph"><ChannelChip channel={chipOf(r)} size={34} /></span>}
        <span className="rm-done__dur tabular">{durationText(dur)}</span>
        {qLabel(r) && <span className="rm-done__q">{qLabel(r)}</span>}
        {r.keepForever && (
          <span className="rm-done__keep" title="Beholdes for alltid">
            <Icon name="lock" size={12} />
          </span>
        )}
        {onPlay && (
          <span className="rm-done__play" aria-hidden>
            <Icon name="play" size={22} />
          </span>
        )}
      </button>
      <div className="rm-done__body">
        <div className="rm-done__title">{r.title}</div>
        <div className="rm-done__sub">{r.episodeTitle ?? `${cap(longDay.format(new Date(r.start)))} · ${r.channelName}`}</div>
        {r.episodeTitle && (
          <div className="rm-done__sub">
            {cap(longDay.format(new Date(r.start)))} · {r.channelName}
          </div>
        )}
        <div className="rm-done__meta tabular">
          <span>{sizeText(r.size)}</span>
          {r.status === 'cancelled' && <span className="rm-tag">Stoppet før tiden</span>}
          {ads && <span className={`rm-ads ${r.commercials.status === 'done' && r.commercials.count ? 'is-found' : ''}`}>{ads}</span>}
          {!r.itemId && r.status === 'done' && <span className="rm-tag">Venter på biblioteket</span>}
        </div>
        {comp && (
          <div className={`rm-comp is-${c?.status}`} title={c?.error ?? (c?.encoder ? `${c.codec === 'hevc' ? 'H.265' : 'H.264'} · ${c.encoder}${c.height ? ` · ${c.height}p` : ''}` : undefined)}>
            <Icon name={c?.status === 'failed' ? 'info' : 'minimize'} size={12} />
            <span className="tabular">{comp}</span>
            {c?.status === 'done' && c.codec && <span className="rm-comp__codec">{c.codec === 'hevc' ? 'H.265' : 'H.264'}</span>}
            {c?.status === 'running' && (
              <span className="rm-comp__bar" aria-hidden>
                <span style={{ width: `${Math.round((c.progress ?? 0) * 100)}%` }} />
              </span>
            )}
          </div>
        )}
        {c?.status === 'failed' && c.error && <div className="rm-comp__err">{c.error}</div>}
        <div className="rm-done__acts">
          {onPlay && (
            <button className="btn btn--play btn--sm" onClick={onPlay} data-nav>
              <Icon name="play" size={14} /> Spill av
            </button>
          )}
          {canChange && (
            <button className={`icon-btn icon-btn--sm ${r.keepForever ? 'is-on' : ''}`} onClick={onKeep} aria-pressed={!!r.keepForever} aria-label={r.keepForever ? 'Ikke behold for alltid' : 'Behold for alltid'} title={r.keepForever ? 'Beholdes for alltid' : 'Behold for alltid'} data-nav>
              <Icon name="lock" size={14} />
            </button>
          )}
          {onDetect && (
            <button className="icon-btn icon-btn--sm" onClick={onDetect} aria-label="Finn reklame på nytt" title="Finn reklame på nytt" data-nav>
              <Icon name="scan" size={14} />
            </button>
          )}
          {canChange && (
            <button className="icon-btn icon-btn--sm rm-danger" onClick={onDelete} aria-label={`Slett ${r.title}`} title="Slett" data-nav>
              <Icon name="trash" size={14} />
            </button>
          )}
          {canChange && <Menu label={`Valg for ${r.title}`} items={menu} buttonClassName="icon-btn icon-btn--sm" trigger={<Icon name="moreVertical" size={14} />} />}
        </div>
      </div>
    </li>
  );
}

// ---------------------------------------------------------------- «Se fra start»

function WatchModal({ r, onClose }: { r: Recording; onClose: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let hls: HlsType | null = null;
    let disposed = false;
    (async () => {
      try {
        const w = await livetvApi.recordings.watch(r.id);
        const video = ref.current;
        if (disposed || !video) return;
        const src = mediaUrl(w.url);
        if (!src) throw new Error('Opptaket er ferdig – spill det fra biblioteket «Opptak».');
        if (preferNativeHls(video)) {
          video.src = src;
        } else {
          const Hls = await loadHls();
          if (disposed) return;
          hls = new Hls({ enableWebVTT: false, startPosition: 0 });
          hls.on(Hls.Events.ERROR, (_e, d) => d.fatal && setError('Klarte ikke å spille opptaket.'));
          hls.attachMedia(video);
          hls.loadSource(src);
        }
        video.currentTime = 0;
        await video.play().catch(() => undefined);
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setLoading(false);
      }
    })();
    return () => {
      disposed = true;
      hls?.destroy();
    };
  }, [r.id]);
  return (
    <Modal title={r.title} onClose={onClose} size="xl" icon="record" className="rm-watch">
      <div className="rm-watch__video">
        <video ref={ref} controls playsInline />
        {loading && (
          <span className="rm-watch__spin">
            <Spinner />
          </span>
        )}
      </div>
      {error ? (
        <p className="rec-error" role="alert">
          <Icon name="info" size={16} /> {error}
        </p>
      ) : (
        <p className="rm-watch__note">
          <span className="rm-pulse" aria-hidden /> Tar fortsatt opp – {r.channelName}, {clock(r.recordFrom)}–{clock(r.recordTo)}. Spol fritt i det som er tatt opp. {perHourText(r.estimatedBytesPerHour)}
        </p>
      )}
    </Modal>
  );
}

