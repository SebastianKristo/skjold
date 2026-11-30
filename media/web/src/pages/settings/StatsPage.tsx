// Status › Statistikk: hva folk har sett, hvor lenge og hva de ser akkurat nå.
// Tallene kommer fra GET /api/admin/stats (summert på serveren), «Ser nå» fra /api/admin/sessions (hvert 5. sekund).
import { useCallback, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { imageUrl } from '../../api/client';
import { admin, type LiveSession, type Stats, type StatsUser } from '../../api/admin';
import { UserAvatar } from '../../components/UserAvatar';
import { useMediaQuery } from '../../utils/hooks';
import { formatDateTime, useWebPrefs } from '../../utils/webPrefs';
import { AIcon, APill, Button, ButtonLink, Empty, ErrorBox, fmtAgo, fmtClock, Loading, METHOD_LABEL, METHOD_TONE, Page, Section, Seg, Select, usePoll } from './ui';
import { fmtWatch, Heatmap, METHOD_COLOR, OTHER, RankList, SegmentBar, SERIES, useHeatSummary, WatchChart, WatchValue, WEEKDAYS, type ChartSeries } from './statsCharts';

type PeriodId = '7d' | '30d' | '90d' | 'year' | 'all';
const PERIODS: { value: PeriodId; label: string }[] = [
  { value: '7d', label: '7 dager' },
  { value: '30d', label: '30 dager' },
  { value: '90d', label: '90 dager' },
  { value: 'year', label: 'I år' },
  { value: 'all', label: 'Alt' },
];
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function periodFrom(p: PeriodId): string | undefined {
  const d = new Date();
  if (p === 'all') return undefined;
  if (p === 'year') return `${d.getFullYear()}-01-01`;
  d.setDate(d.getDate() - (p === '7d' ? 6 : p === '30d' ? 29 : 89));
  return ymd(d);
}

/** «Serien – S1E3 Navn» → «Serien» + «S1 · E3 · Navn». */
export function splitTitle(title: string | null | undefined): { main: string; sub: string | null } {
  if (!title) return { main: 'Ukjent tittel', sub: null };
  const m = /^(.+?) – S(\d+)E(\d+)(?: (.*))?$/.exec(title);
  if (!m) return { main: title, sub: null };
  return { main: m[1]!, sub: [`S${m[2]}`, `E${m[3]}`, m[4]].filter(Boolean).join(' · ') };
}

const name = (u: Pick<StatsUser, 'displayName' | 'username'>) => u.displayName || u.username;
const plural = (n: number, one: string, many: string) => `${n.toLocaleString('nb-NO')} ${n === 1 ? one : many}`;

export function StatsPage() {
  useWebPrefs();
  const [params, setParams] = useSearchParams();
  const period = (PERIODS.some((p) => p.value === params.get('periode')) ? params.get('periode') : '30d') as PeriodId;
  const userId = params.get('bruker') ?? '';
  const setFilter = useCallback(
    (next: { periode?: PeriodId; bruker?: string }) => {
      const q = new URLSearchParams(params);
      if (next.periode) q.set('periode', next.periode);
      if (next.bruker !== undefined) (next.bruker ? q.set('bruker', next.bruker) : q.delete('bruker'));
      setParams(q, { replace: true });
    },
    [params, setParams],
  );

  // Ny periode/bruker: behold forrige visning dempet til de nye tallene er klare (ingen hopp)
  const key = `${period}|${userId}`;
  const st = usePoll(() => admin.stats({ from: periodFrom(period), userId: userId || undefined }).then((d) => ({ key, d })), 60_000, [key]);
  const live = usePoll(() => admin.sessions(), 5000);
  const data = st.data?.d ?? null;
  const stale = !!st.data && st.data.key !== key;

  const people = useMemo(() => new Map((data?.allUsers ?? []).map((u) => [u.id, u])), [data]);
  const sessions = (live.data ?? []).filter((s) => !userId || s.userId === userId);

  return (
    <Page
      title="Statistikk"
      description="Hva som er sett, hvor lenge, og hva som spilles akkurat nå."
      actions={
        <>
          <Button icon="refresh" onClick={() => (void st.reload(), void live.reload())}>
            Oppdater
          </Button>
          <ButtonLink to={`/settings/status/historikk${userId ? `?bruker=${encodeURIComponent(userId)}` : ''}`} icon="calendar">
            Historikk
          </ButtonLink>
        </>
      }
    >
      <div className="a-filters st-filters">
        <Seg label="Periode" value={period} onChange={(p) => setFilter({ periode: p })} options={PERIODS} />
        <Select
          label="Bruker"
          value={userId}
          onChange={(v) => setFilter({ bruker: v })}
          options={[{ value: '', label: 'Alle brukere' }, ...(data?.allUsers ?? []).map((u) => ({ value: u.id, label: name(u) }))]}
        />
        {data && <span className="st-range a-muted">{rangeText(data)}</span>}
      </div>

      {st.error && !data ? (
        <ErrorBox error={st.error} onRetry={st.reload} />
      ) : !data ? (
        <Loading />
      ) : (
        <div className={`st-body ${stale ? 'is-stale' : ''}`} aria-busy={stale}>
          <Kpis s={data} />
          <NowPlaying sessions={sessions} people={people} error={live.error && !live.data ? live.error : null} loading={!live.data && !live.error} />
          <Section title="Sett tid" description={data.range.bucket === 'day' ? 'Timer per dag' : data.range.bucket === 'week' ? 'Timer per uke' : 'Timer per måned'} plain>
            <div className="a-card">
              <TimeChart s={data} />
            </div>
          </Section>
          <UsersSection s={data} onPick={(id) => setFilter({ bruker: id })} />
          <Section title="Mest sett" plain>
            <div className="a-grid2">
              <div className="a-card">
                <div className="a-card__head">
                  <h3>Filmer</h3>
                  <span className="a-card__value">{plural(data.totals.movies, 'film', 'filmer')}</span>
                </div>
                <RankList
                  empty="Ingen filmer sett i perioden"
                  rows={data.topMovies.map((m) => ({
                    key: m.itemId,
                    label: m.title ?? 'Ukjent film',
                    sub: `${plural(m.plays, 'avspilling', 'avspillinger')} · ${plural(m.users, 'bruker', 'brukere')}`,
                    value: m.watchSec,
                    thumb: <Poster id={m.itemId} />,
                    href: `/item/${m.itemId}`,
                  }))}
                  linkAs={(r, body, cls) => (
                    <Link className={cls} to={r.href!}>
                      {body}
                    </Link>
                  )}
                />
              </div>
              <div className="a-card">
                <div className="a-card__head">
                  <h3>Serier</h3>
                  <span className="a-card__value">{plural(data.totals.episodes, 'episode', 'episoder')}</span>
                </div>
                <RankList
                  empty="Ingen serier sett i perioden"
                  rows={data.topShows.map((x) => ({
                    key: x.title,
                    label: x.title,
                    sub: `${plural(x.episodes, 'episode', 'episoder')} · ${plural(x.users, 'bruker', 'brukere')}`,
                    value: x.watchSec,
                    thumb: <Poster id={x.showId} />,
                    href: x.showId ? `/item/${x.showId}` : undefined,
                  }))}
                  linkAs={(r, body, cls) =>
                    r.href ? (
                      <Link className={cls} to={r.href}>
                        {body}
                      </Link>
                    ) : (
                      <div className={cls}>{body}</div>
                    )
                  }
                />
              </div>
            </div>
          </Section>
          <WhenSection s={data} />
          <Section title="Enheter og avspilling" plain>
            <div className="a-grid2">
              <div className="a-card">
                <div className="a-card__head">
                  <h3>Enheter</h3>
                  <span className="a-card__value">etter sett tid</span>
                </div>
                <RankList
                  empty="Ingen avspillinger i perioden"
                  rows={data.devices.map((d) => ({ key: d.device, label: d.device, sub: `${plural(d.plays, 'avspilling', 'avspillinger')} · ${plural(d.users, 'bruker', 'brukere')}`, value: d.watchSec }))}
                />
              </div>
              <div className="a-card">
                <div className="a-card__head">
                  <h3>Direkte eller transkodet</h3>
                  <span className="a-card__value">andel av sett tid</span>
                </div>
                <SegmentBar
                  label="Andel av sett tid"
                  parts={(['direct', 'remux', 'transcode'] as const).map((m) => ({
                    key: m,
                    label: m === 'direct' ? 'Direkte' : m === 'remux' ? 'Remuks' : 'Transkodet',
                    value: data.methods[m].watchSec,
                    color: METHOD_COLOR[m],
                    detail: `${fmtWatch(data.methods[m].watchSec)} · ${plural(data.methods[m].plays, 'avspilling', 'avspillinger')}`,
                  }))}
                />
                {data.totals.remotePlays > 0 && <p className="st-note">{plural(data.totals.remotePlays, 'avspilling', 'avspillinger')} utenfra hjemmenettet.</p>}
              </div>
            </div>
          </Section>
          <RecentSection s={data} userId={userId} people={people} />
        </div>
      )}
    </Page>
  );
}

function rangeText(s: Stats) {
  const f = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${f(s.range.fromDay)} – ${f(s.range.toDay)}`;
}

function Poster({ id }: { id: string | null }) {
  const [bad, setBad] = useState(false);
  if (!id || bad) return <span className="st-poster st-poster--none" aria-hidden />;
  return <img className="st-poster" src={imageUrl(`/api/images/items/${id}/poster`, 80) ?? undefined} alt="" loading="lazy" onError={() => setBad(true)} />;
}

/* ───────────────────────────── nøkkeltall */
function Kpis({ s }: { s: Stats }) {
  const t = s.totals;
  return (
    <div className="a-stats st-kpis">
      <div className="a-stat st-kpi--hero">
        <div className="a-stat__label">Sett tid</div>
        <div className="a-stat__value">
          <WatchValue sec={t.watchSec} />
        </div>
        <div className="a-stat__sub">{s.range.days === 1 ? 'i dag' : `over ${plural(s.range.days, 'dag', 'dager')}`}</div>
      </div>
      <Tile label="Avspillinger" value={t.plays.toLocaleString('nb-NO')} sub={`${t.completed.toLocaleString('nb-NO')} sett ferdig`} />
      <Tile label="Unike titler" value={t.titles.toLocaleString('nb-NO')} sub={`${plural(t.movies, 'film', 'filmer')} · ${plural(t.episodes, 'episode', 'episoder')}`} />
      <Tile label="Aktive brukere" value={t.users.toLocaleString('nb-NO')} unit={s.userId ? undefined : `/ ${s.allUsers.length}`} sub="har sett noe" />
      <div className="a-stat">
        <div className="a-stat__label">Snitt per dag</div>
        <div className="a-stat__value">
          <WatchValue sec={t.avgPerDaySec} />
        </div>
        <div className="a-stat__sub">sett tid</div>
      </div>
    </div>
  );
}
function Tile({ label, value, unit, sub }: { label: string; value: string; unit?: string; sub?: string }) {
  return (
    <div className="a-stat">
      <div className="a-stat__label">{label}</div>
      <div className="a-stat__value">
        {value}
        {unit && <small>{unit}</small>}
      </div>
      {sub && <div className="a-stat__sub">{sub}</div>}
    </div>
  );
}

/* ───────────────────────────── ser nå */
function NowPlaying({ sessions, people, error, loading }: { sessions: LiveSession[]; people: Map<string, Stats['allUsers'][number]>; error: unknown; loading: boolean }) {
  return (
    <Section
      title="Ser nå"
      aside={
        <span className="st-live">
          <span className={`st-live__dot ${sessions.length ? 'is-on' : ''}`} aria-hidden />
          {sessions.length ? plural(sessions.length, 'strøm', 'strømmer') : 'ingen'}
        </span>
      }
    >
      {error ? (
        <Empty title="Kunne ikke hente øktene" />
      ) : loading ? (
        <Loading />
      ) : sessions.length === 0 ? (
        <Empty title="Ingen ser noe akkurat nå" />
      ) : (
        sessions.map((s) => {
          const u = people.get(s.userId);
          const t = splitTitle(s.title);
          return (
            <div key={s.id} className="st-now">
              <img className="a-session__thumb" src={imageUrl(`/api/images/items/${s.itemId}/poster`, 120) ?? undefined} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
              <div className="st-now__body">
                <div className="st-now__who">
                  <UserAvatar user={u ?? { username: s.user }} small />
                  <b>{u ? name(u) : s.user}</b>
                  <span className="a-muted">· {s.device}</span>
                </div>
                <div className="st-now__title">
                  {t.main}
                  {t.sub && <span className="a-muted"> · {t.sub}</span>}
                </div>
                <div className="a-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s.progress * 100)} aria-label="Framdrift">
                  <span style={{ width: `${Math.round(s.progress * 100)}%` }} />
                </div>
                <div className="a-session__meta">
                  <span className="num">
                    {fmtClock(s.position)} / {fmtClock(s.duration)}
                  </span>
                  <APill tone={METHOD_TONE[s.method]}>{s.method === 'transcode' ? 'Transkoderer' : METHOD_LABEL[s.method]}</APill>
                  {s.quality && s.quality !== 'original' && <APill mono>{s.quality}</APill>}
                  {s.remote && <APill tone="blue">Utenfra</APill>}
                  {s.paused && <APill>Pause</APill>}
                </div>
              </div>
            </div>
          );
        })
      )}
    </Section>
  );
}

/* ───────────────────────────── sett tid over tid */
function TimeChart({ s }: { s: Stats }) {
  // Farge per bruker følger rekkefølgen i allUsers (mest sett totalt) – endres ikke når filteret endres
  const colorOf = useMemo(() => {
    const m = new Map<string, string>();
    s.allUsers.forEach((u, i) => i < SERIES.length && m.set(u.id, SERIES[i]!));
    return m;
  }, [s.allUsers]);
  const present = new Set(s.series.flatMap((b) => Object.keys(b.users)));
  const series: ChartSeries[] = [];
  if (s.userId) {
    const u = s.allUsers.find((x) => x.id === s.userId);
    series.push({ key: s.userId, label: u ? name(u) : 'Bruker', color: colorOf.get(s.userId) ?? SERIES[0]! });
  } else {
    for (const u of s.allUsers) if (colorOf.has(u.id) && present.has(u.id)) series.push({ key: u.id, label: name(u), color: colorOf.get(u.id)! });
    if ([...present].some((id) => !colorOf.has(id))) series.push({ key: '__andre', label: 'Andre', color: OTHER });
  }
  const valueOf = (i: number, key: string) => {
    const b = s.series[i]!;
    if (s.userId) return b.watchSec;
    if (key === '__andre') return Object.entries(b.users).reduce((a, [id, v]) => (colorOf.has(id) ? a : a + v), 0);
    return b.users[key] ?? 0;
  };
  if (!s.series.some((b) => b.watchSec > 0)) return <Empty title="Ingenting sett i perioden" />;
  return <WatchChart buckets={s.series} bucket={s.range.bucket} series={series} valueOf={valueOf} />;
}

/* ───────────────────────────── per bruker */
type SortKey = 'name' | 'watch' | 'plays' | 'last';
function UsersSection({ s, onPick }: { s: Stats; onPick: (id: string) => void }) {
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: 'watch', dir: -1 });
  const mobile = useMediaQuery('(max-width: 700px)');
  const rows = useMemo(() => {
    const v = (u: Stats['users'][number]) => (sort.k === 'name' ? name(u).toLowerCase() : sort.k === 'watch' ? u.watchSec : sort.k === 'plays' ? u.plays : u.lastAt);
    return [...s.users].sort((a, b) => (v(a) < v(b) ? -1 : v(a) > v(b) ? 1 : 0) * sort.dir);
  }, [s.users, sort]);
  const th = (k: SortKey, label: string, num?: boolean) => (
    <th className={num ? 'num' : undefined} aria-sort={sort.k === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className={`st-sort ${sort.k === k ? 'is-on' : ''}`} onClick={() => setSort((p) => ({ k, dir: p.k === k ? (p.dir === 1 ? -1 : 1) : k === 'name' ? 1 : -1 }))}>
        {label}
        <AIcon name="chevronDown" size={12} className={sort.k === k && sort.dir === 1 ? 'st-sort__up' : undefined} />
      </button>
    </th>
  );
  const pick = (id: string) => (s.userId === id ? undefined : onPick(id));
  return (
    <Section title="Per bruker" description={s.userId ? undefined : 'Trykk på en bruker for å se bare den.'} plain>
      {rows.length === 0 ? (
        <div className="agroup">
          <Empty title="Ingen har sett noe i perioden" />
        </div>
      ) : mobile ? (
        <div className="agroup">
          {rows.map((u) => (
            <button key={u.id} type="button" className="st-ucard" onClick={() => pick(u.id)}>
              <UserAvatar user={u} small />
              <span className="st-ucard__body">
                <span className="st-ucard__top">
                  <b>{name(u)}</b>
                  <span className="num">{fmtWatch(u.watchSec)}</span>
                </span>
                <span className="a-muted">
                  {plural(u.plays, 'avspilling', 'avspillinger')}
                  {u.topShow && ` · mest ${u.topShow.title}`}
                </span>
                {u.last && (
                  <span className="a-faint">
                    Sist: {splitTitle(u.last.title).main} · {fmtAgo(u.last.at)}
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="atable-wrap">
          <table className="atable st-utable">
            <thead>
              <tr>
                {th('name', 'Bruker')}
                {th('watch', 'Sett tid', true)}
                {th('plays', 'Avspillinger', true)}
                {th('last', 'Sist sett')}
                <th>Mest sett serie</th>
                <th>Enheter</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => {
                const last = u.last ? splitTitle(u.last.title) : null;
                return (
                  <tr key={u.id} className={s.userId === u.id ? undefined : 'st-click'} onClick={() => pick(u.id)}>
                    <td>
                      <button type="button" className="st-user" onClick={(e) => (e.stopPropagation(), pick(u.id))} aria-label={`Vis bare ${name(u)}`} disabled={s.userId === u.id}>
                        <UserAvatar user={u} small />
                        <span>{name(u)}</span>
                        {u.deleted && <APill>Slettet</APill>}
                      </button>
                    </td>
                    <td className="num">{fmtWatch(u.watchSec)}</td>
                    <td className="num">{u.plays.toLocaleString('nb-NO')}</td>
                    <td className="st-utable__last">
                      {last ? (
                        <>
                          <div className="st-ellipsis">
                            {last.main}
                            {last.sub && <span className="a-muted"> · {last.sub.split(' · ').slice(0, 2).join(' · ')}</span>}
                          </div>
                          <div className="a-faint st-small">{fmtAgo(u.last!.at)}</div>
                        </>
                      ) : (
                        '–'
                      )}
                    </td>
                    <td className="st-utable__show">
                      {u.topShow ? (
                        <>
                          <div className="st-ellipsis">{u.topShow.title}</div>
                          <div className="a-faint st-small">{fmtWatch(u.topShow.watchSec)}</div>
                        </>
                      ) : (
                        <span className="a-faint">–</span>
                      )}
                    </td>
                    <td>
                      <div className="st-devs">
                        {u.devices.slice(0, 3).map((d) => (
                          <APill key={d.device}>{d.device}</APill>
                        ))}
                        {u.devices.length > 3 && <span className="a-faint st-small">+{u.devices.length - 3}</span>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

/* ───────────────────────────── når */
function WhenSection({ s }: { s: Stats }) {
  const sum = useHeatSummary(s.heatmap);
  const hh = (h: number) => `${pad(h)}–${pad((h + 1) % 24)}`;
  return (
    <Section title="Når det ses" description={`Ukedag og klokkeslett (${s.range.timeZone.replace('_', ' ')})`} plain>
      <div className="a-card">
        {sum ? (
          <>
            <div className="st-when">
              <div>
                <span className="st-when__label">Travleste dag</span>
                <b>{WEEKDAYS[sum.bestDay]}</b>
                <span className="a-muted num">{fmtWatch(sum.days[sum.bestDay])}</span>
              </div>
              <div>
                <span className="st-when__label">Travleste time</span>
                <b>kl. {hh(sum.bestHour)}</b>
                <span className="a-muted num">{fmtWatch(sum.hours[sum.bestHour])}</span>
              </div>
              <div>
                <span className="st-when__label">Toppen</span>
                <b>
                  {WEEKDAYS[sum.bestCell.d]} {hh(sum.bestCell.h)}
                </b>
                <span className="a-muted num">{fmtWatch(sum.bestCell.v)}</span>
              </div>
            </div>
            <Heatmap cells={s.heatmap} plays={s.heatPlays} />
          </>
        ) : (
          <Empty title="Ingenting sett i perioden" />
        )}
      </div>
    </Section>
  );
}

/* ───────────────────────────── siste avspillinger */
function RecentSection({ s, userId, people }: { s: Stats; userId: string; people: Map<string, Stats['allUsers'][number]> }) {
  const histHref = `/settings/status/historikk${userId ? `?bruker=${encodeURIComponent(userId)}` : ''}`;
  return (
    <Section
      title="Siste avspillinger"
      aside={
        <Link className="a-link" to={histHref}>
          Hele historikken →
        </Link>
      }
    >
      {s.recent.length === 0 ? (
        <Empty title="Ingen avspillinger i perioden" />
      ) : (
        s.recent.map((r) => {
          const u = people.get(r.userId);
          const t = splitTitle(r.title);
          const frac = r.duration > 0 ? Math.min(1, r.watchSec / r.duration) : 0;
          return (
            <div key={r.id} className="st-recent">
              <UserAvatar user={u ?? { username: r.username }} small />
              <div className="st-recent__body">
                <Link className="st-recent__title" to={`/settings/status/historikk?item=${encodeURIComponent(r.itemId)}&title=${encodeURIComponent(r.title ?? '')}`}>
                  {t.main}
                  {t.sub && <span className="a-muted"> · {t.sub}</span>}
                </Link>
                <div className="st-recent__meta">
                  <span>{u ? name(u) : r.username}</span>
                  <span>·</span>
                  <span>{r.device ?? 'ukjent'}</span>
                  <span>·</span>
                  <span title={formatDateTime(r.startedAt)}>{fmtAgo(r.endedAt)}</span>
                </div>
              </div>
              <div className="st-recent__watch">
                <span className="num">
                  {fmtWatch(r.watchSec)}
                  {r.duration > 0 && <span className="a-faint"> av {fmtWatch(r.duration)}</span>}
                </span>
                <span className="st-recent__bar" aria-hidden>
                  <span style={{ width: `${Math.round(frac * 100)}%` }} />
                </span>
                <span className="st-recent__pills">
                  {r.status === 'completed' && <APill tone="green">Ferdig</APill>}
                  <APill tone={METHOD_TONE[r.method]}>{METHOD_LABEL[r.method]}</APill>
                </span>
              </div>
            </div>
          );
        })
      )}
    </Section>
  );
}
