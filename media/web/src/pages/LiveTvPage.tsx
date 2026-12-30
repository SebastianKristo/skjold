import {useStyle} from '../services';
import {MyChannels} from '../components/Personal';
// Direkte-TV (docs/DIREKTE-TV.md): «Nå» – kanalbrikker med det som går nå, fremdrift og neste program – og
// «TV-guide» – kanaler som rader, tid bortover i halvtimer med en «nå»-linje, dagvelger for i dag + 6 dager og
// programdetaljer med «Se nå» når programmet går.
import { MultiTV, Reminder } from '../player/MultiTV';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { clock, isAiring, livetvApi, progressOf, span, type LiveChannel, type LiveProgram } from '../api/livetv';
import { useAuth } from '../auth/AuthContext';
import { EmptyState, ErrorState, PageLoader } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { PageHeader } from '../components/PageHeader';
import { ChannelChip } from '../player/LivePlayer';
import { RecordActions, RecordingsView } from './Recordings';
import { useAsync, useDocumentTitle, useInterval } from '../utils/hooks';
import '../styles/livetv.css';

type View = 'mine' | 'now' | 'guide' | 'rec';
const TABS: { id: View; label: string }[] = [
  { id: 'now', label: 'Nå' },
  { id:'mine', label:'Egne kanaler' },
  { id: 'guide', label: 'TV-guide' },
  { id: 'rec', label: 'Opptak' },
];
const PATH: Record<View, string> = { mine:'/tv/egne', now: '/tv', guide: '/tv/guide', rec: '/tv/opptak' };

const DAY = 86_400_000;
function recent(id?:string):string[]{
  try{const list=JSON.parse(localStorage.getItem('media.tv.'+id)??'[]');return Array.isArray(list)?list:[]}catch{return []}
}
const ROW_H = 64;
const SIDE_W = 176;
const startOfDay = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const wdFmt = new Intl.DateTimeFormat('nb-NO', { weekday: 'short', day: 'numeric' });
const longFmt = new Intl.DateTimeFormat('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' });

export function LiveTvPage() {
  const loc = useLocation();
  const navigate = useNavigate();
  const view: View = loc.pathname === '/tv/egne' ? 'mine' : loc.pathname.startsWith('/tv/guide') ? 'guide' : loc.pathname.startsWith('/tv/opptak') ? 'rec' : 'now';
  useDocumentTitle(view === 'guide' ? 'TV-guide' : view === 'rec' ? 'Opptak' : 'Direkte-TV');
  const { user } = useAuth();
  const { system } = useAuth();
  const [selected, setSelected] = useState<LiveProgram | null>(null);
  const [selectedChannel, setSelectedChannel] = useState<LiveChannel | null>(null);
  const {liveRecent}=useStyle();
  const play = useCallback((c: Pick<LiveChannel, 'id'>) => {
    if(liveRecent&&user?.id)try{localStorage.setItem('media.tv.'+user.id,JSON.stringify([c.id,...recent(user.id).filter(x=>x!==c.id)].slice(0,12)))}catch{}
    navigate(`/tv/play/${encodeURIComponent(c.id)}`);
  }, [navigate,user?.id,liveRecent]);

  return (
    <div className="page livetv">
      <PageHeader
        title="Direkte-TV"
        subtitle={system?.name}
        tabs={user?.isKid ? TABS.filter((t) => t.id !== 'rec') : TABS}
        tab={view}
        onTab={(t) => navigate(PATH[t])}
      />
      {view !== 'rec' && <MultiTV />}
      {view === 'mine' ? <MyChannels/> : view === 'now' ? (
        <NowView onPlay={play} onProgram={(p, c) => (setSelected(p), setSelectedChannel(c))} />
      ) : view === 'rec' ? (
        <RecordingsView />
      ) : (
        <GuideView onProgram={(p, c) => (setSelected(p), setSelectedChannel(c))} />
      )}
      {selected && (
        <ProgramSheet
          program={selected}
          channel={selectedChannel}
          onClose={() => setSelected(null)}
          onPlay={() => {
            const c = selectedChannel ?? { id: selected.channelId };
            setSelected(null);
            play(c);
          }}
        />
      )}
    </div>
  );
}

function NoChannels() {
  const { user } = useAuth();
  return (
    <EmptyState
      icon="tv"
      title="Ingen kanaler ennå"
      action={
        user?.isAdmin ? (
          <Link to="/settings/server/direkte-tv" className="btn btn--primary" data-nav>
            Legg til kanaler
          </Link>
        ) : undefined
      }
    >
      {user?.isAdmin ? 'Velg lovlige gratiskanaler (NRK, SVT, DR og internasjonale nyhetskanaler) eller legg til en egen kilde.' : 'Administratoren av serveren har ikke lagt til TV-kanaler.'}
    </EmptyState>
  );
}

// ---------------------------------------------------------------- Nå

function NowView({ onPlay, onProgram }: { onPlay: (c: LiveChannel) => void; onProgram: (p: LiveProgram, c: LiveChannel) => void }) {
  const { user, updatePreferences } = useAuth();
  const favorites = user?.preferences.favoriteChannels ?? [];
  const [query,search]=useState('');
  const {liveRecent}=useStyle();
  const previous=liveRecent?recent(user?.id):[];
  const [group, chooseGroup] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  async function toggle(id: string) {
    setSaving(true);
    setSaveError('');
    try {
      await updatePreferences({ favoriteChannels: favorites.includes(id) ? favorites.filter(x => x !== id) : [...favorites, id] });
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Kunne ikke lagre kanalen');
    } finally { setSaving(false); }
  }
  const [tick, setTick] = useState(0);
  const { data, error, loading, reload } = useAsync((signal) => livetvApi.channels(signal), [tick]);
  const [now, setNow] = useState(Date.now());
  useInterval(() => setNow(Date.now()), 15_000);
  // Nytt program begynner: hent nå/neste på nytt
  useInterval(() => setTick((t) => t + 1), 60_000);
  if (loading && !data) return <PageLoader />;
  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  if (!data?.length) return <NoChannels />;
  const labels = (c: LiveChannel) => [...(c.geoLabel ? [c.geoLabel] : []), ...(c.now?.genres ?? [])];
  const groups = [...new Set(data.flatMap(labels))].sort();
  const visible=data.filter(c=>(!group || (group==='recent'?previous.includes(c.id):group==='fav'?favorites.includes(c.id):labels(c).includes(group.slice(6)))) &&
    [c.number,c.name,c.now?.title,c.next?.title,...labels(c)].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  if(group==='recent')visible.sort((a,b)=>previous.indexOf(a.id)-previous.indexOf(b.id));
  return (
    <>
    <input className="media-field" type="search" placeholder="Kanal, nummer eller program" aria-label="Søk i kanaler og programmer" value={query} onChange={e=>search(e.target.value)}/> <label>Vis kanaler <select className="select" value={group} onChange={e => chooseGroup(e.target.value)}>
      <option value="">Alle</option>
      <option value="fav">Favoritter</option>{previous.length>0&&<option value="recent">Sist sett</option>}
      {groups.map(g => <option key={g} value={'group:'+g}>{g}</option>)}
    </select></label>
    {saveError && <p role="alert">{saveError}</p>}
    {!visible.length && <p>Ingen kanaler i denne gruppen nå.</p>}
    <ul className="tvnow" aria-label="Kanaler">
      {visible.map((c) => {
        const pct = progressOf(c.now, now) * 100;
        return (
          <li key={c.id} className="tvnow__tile">
            <button className="tvnow__main" onClick={() => onPlay(c)} aria-label={`Se ${c.name}${c.now ? `: ${c.now.title}` : ''}`} data-nav>
              <div className="tvnow__head">
                <ChannelChip channel={c} size={36} />
                <span className="tvnow__num tabular">{c.number ?? ''}</span>
                <span className="tvnow__name">{c.name}</span>
                {c.geoLabel && <span className="live-pill">{c.geoLabel}</span>}
                {c.now?.recording && <span className={`rec-dot ${c.now.recordingNow ? 'is-live' : ''}`} title={c.now.recordingNow ? 'Tas opp nå' : 'Tas opp'} aria-label={c.now.recordingNow ? 'Tas opp nå' : 'Tas opp'} />}
                <span className="tvnow__play" aria-hidden>
                  <Icon name="play" size={16} />
                </span>
              </div>
              <div className="tvnow__title">{c.now?.title ?? 'Ingen programinformasjon'}</div>
              {c.now && (
                <>
                  <div className="tvnow__time tabular">
                    {span(c.now)}
                    {c.now.episodeTitle ? ` · ${c.now.episodeTitle}` : ''}
                  </div>
                  <div className="tvnow__bar" aria-hidden>
                    <span style={{ width: `${pct}%` }} />
                  </div>
                </>
              )}
            </button>
            {c.next && (
              <button className="tvnow__next" onClick={() => onProgram(c.next!, c)} data-nav>
                <span className="tabular">Neste {clock(c.next.start)}</span> {c.next.title}
              </button>
            )}
            <button className="tvnow__next" data-nav disabled={saving} aria-pressed={favorites.includes(c.id)}
              onClick={() => toggle(c.id)}>{favorites.includes(c.id) ? '★ Favoritt' : '☆ Legg til som favoritt'}</button>
          </li>
        );
      })}
    </ul>
    </>
  );
}

// ---------------------------------------------------------------- TV-guide

function GuideView({ onProgram }: { onProgram: (p: LiveProgram, c: LiveChannel) => void }) {
  const PX_PER_MIN=480/(useStyle().guideMinutes||120);
  const today = startOfDay(Date.now());
  const [day, setDay] = useState(0);
  const dayStart = today + day * DAY;
  // Dagen fra 00:00 til 03:00 neste natt (sene programmer)
  const from = new Date(dayStart).toISOString();
  const to = new Date(dayStart + DAY + 3 * 3600_000).toISOString();
  const { data, error, loading, reload } = useAsync((signal) => livetvApi.guide({ from, to }, signal), [from, to]);
  const [now, setNow] = useState(Date.now());
  useInterval(() => setNow(Date.now()), 30_000);
  const scroller = useRef<HTMLDivElement>(null);
  const width = ((DAY + 3 * 3600_000) / 60_000) * PX_PER_MIN;

  const byChannel = useMemo(() => {
    const m = new Map<string, LiveProgram[]>();
    for (const p of data?.programs ?? []) m.set(p.channelId, [...(m.get(p.channelId) ?? []), p]);
    return m;
  }, [data]);

  const x = (t: number) => ((t - dayStart) / 60_000) * PX_PER_MIN;
  const jumpTo = useCallback(
    (t: number, smooth = true) => {
      const el = scroller.current;
      if (!el) return;
      el.scrollTo({ left: Math.max(0, x(t) - 30 * PX_PER_MIN), behavior: smooth ? 'smooth' : 'auto' });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayStart,PX_PER_MIN],
  );
  // Ny dag / første visning: i dag → nå, ellers kl. 18
  useLayoutEffect(() => {
    if (!data) return;
    jumpTo(day === 0 ? Date.now() : dayStart + 18 * 3600_000, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, day]);

  const slots = useMemo(() => Array.from({ length: (24 + 3) * 2 }, (_v, i) => dayStart + i * 1800_000), [dayStart]);
  const days = Array.from({ length: 7 }, (_v, i) => today + i * DAY);
  const nowX = now >= dayStart && now < dayStart + DAY + 3 * 3600_000 ? x(now) : null;

  return (
    <section className="tvg-wrap" aria-label="TV-guide">
      <div className="tvg-tools">
        <div className="tvg-days" role="tablist" aria-label="Dag">
          {days.map((d, i) => (
            <button key={d} role="tab" aria-selected={i === day} className={`tvg-day ${i === day ? 'is-on' : ''}`} onClick={() => setDay(i)} title={cap(longFmt.format(d))} data-nav>
              {i === 0 ? 'I dag' : i === 1 ? 'I morgen' : cap(wdFmt.format(d))}
            </button>
          ))}
        </div>
        <button
          className="tvg-nowbtn"
          onClick={() => {
            if (day !== 0) setDay(0);
            else jumpTo(Date.now());
          }}
          data-nav
        >
          <Icon name="clock" size={16} /> Nå
        </button>
      </div>

      {loading && !data ? (
        <PageLoader />
      ) : error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !data?.channels.length ? (
        <NoChannels />
      ) : (
        <div className="tvg" ref={scroller} style={{ ['--side-w' as string]: `${SIDE_W}px`, ['--row-h' as string]: `${ROW_H}px` }}>
          <div className="tvg__inner" style={{ width: `calc(var(--side-w) + ${width}px)` }}>
            <div className="tvg__times">
              <div className="tvg__corner">{cap(longFmt.format(dayStart))}</div>
              {slots.map((t) => (
                <div key={t} className={`tvg__slot ${new Date(t).getMinutes() === 0 ? 'is-hour' : ''}`} style={{ left: `calc(var(--side-w) + ${x(t)}px)`, width: 30 * PX_PER_MIN }}>
                  {clock(t)}
                </div>
              ))}
              {nowX != null && <div className="tvg__now-tag" style={{ left: `calc(var(--side-w) + ${nowX}px)` }}>{clock(now)}</div>}
            </div>
            {data.channels.map((c) => (
              <div className="tvg__row" key={c.id}>
                <div className="tvg__chan">
                  <span className="tvg__num tabular">{c.number ?? ''}</span>
                  <ChannelChip channel={c} size={30} />
                  <span className="tvg__chname">{c.name}</span>
                </div>
                <div className="tvg__lane" style={{ width }}>
                  {(byChannel.get(c.id) ?? []).map((p) => {
                    const s = Math.max(Date.parse(p.start), dayStart);
                    const e = Math.min(Date.parse(p.end), dayStart + DAY + 3 * 3600_000);
                    if (e <= s) return null;
                    const airing = isAiring(p, now);
                    const past = Date.parse(p.end) <= now;
                    return (
                      <button
                        key={p.id}
                        className={`tvg__prog ${airing ? 'is-live' : ''} ${past ? 'is-past' : ''} ${p.placeholder ? 'is-placeholder' : ''} ${p.recording ? 'is-rec' : ''} ${p.recordingNow ? 'is-recnow' : ''}`}
                        style={{ left: x(s), width: Math.max(4, x(e) - x(s) - 2) }}
                        onClick={() => onProgram(p, c)}
                        title={`${p.title} · ${span(p)}`}
                        data-nav
                      >
                        {/* Tittelen blir stående synlig når programmet startet før det synlige utsnittet */}
                        <span className="tvg__pin">
                          <span className="tvg__ptitle">
                            {p.recording && <span className={`rec-dot ${p.recordingNow ? 'is-live' : ''}`} title={p.recordingNow ? 'Tas opp nå' : p.recording === 'series' ? 'Serien tas opp' : 'Planlagt opptak'} />}
                            {p.title}
                          </span>
                          <span className="tvg__ptime tabular">{span(p)}</span>
                        </span>
                        {airing && (
                          <span className="tvg__pbar" aria-hidden>
                            <span style={{ width: `${progressOf(p, now) * 100}%` }} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            {nowX != null && <div className="tvg__nowline" style={{ left: `calc(var(--side-w) + ${nowX}px)` }} aria-hidden />}
          </div>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- programdetaljer

function ProgramSheet({ program, channel, onClose, onPlay }: { program: LiveProgram; channel: LiveChannel | null; onClose: () => void; onPlay: () => void }) {
  const [p, setP] = useState(program);
  useEffect(() => {
    // Detaljer (beskrivelse kan mangle i listene)
    if (program.placeholder) return;
    livetvApi.program(program.id).then(setP, () => undefined);
  }, [program]);
  const airing = isAiring(p);
  const tags = [p.isNews && 'Nyheter', p.isKids && 'Barn', p.isSports && 'Sport', p.isMovie && 'Film', p.isLive && 'Direkte', p.isPremiere && 'Premiere', p.isRepeat && 'Reprise', ...p.genres].filter(Boolean) as string[];
  return (
    <Modal title={p.title} onClose={onClose} size="sm" icon="tv">
      <div className="tvp">
        {channel && (
          <div className="tvp__chan">
            <ChannelChip channel={channel} size={28} />
            <span>
              {channel.number ?? ''} {channel.name}
            </span>
            {channel.geoLabel && <span className="live-pill">{channel.geoLabel}</span>}
          </div>
        )}
        <div className="tvp__time tabular">
          {cap(longFmt.format(new Date(p.start)))} · {span(p)}
          {airing && (
            <span className="live-badge live-badge--sm">
              <span className="live-badge__dot" aria-hidden />
              NÅ
            </span>
          )}
        </div>
        {airing && (
          <div className="tvnow__bar" aria-hidden>
            <span style={{ width: `${progressOf(p) * 100}%` }} />
          </div>
        )}
        {p.episodeTitle && <div className="tvp__ep">{p.episodeTitle}</div>}
        {p.overview && <p className="tvp__desc">{p.overview}</p>}
        {tags.length > 0 && (
          <div className="tvp__tags">
            {[...new Set(tags)].map((t) => (
              <span key={t} className="live-pill">
                {t}
              </span>
            ))}
          </div>
        )}
        <Reminder program={p} />
        <RecordActions program={p} onChanged={setP} />
        <div className="btn-row">
          {airing && (
            <button className="btn btn--play" onClick={onPlay} autoFocus>
              <Icon name="play" size={16} /> Se nå
            </button>
          )}
          <button className="btn btn--secondary" onClick={onClose}>
            Lukk
          </button>
        </div>
      </div>
    </Modal>
  );
}
