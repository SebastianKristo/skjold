// «Nytt opptak» i opptaksmaskinen (docs/DIREKTE-TV.md § Opptak): en enkel veiviser med tre valg – fra
// programoversikten (søk på tvers av kanalene og velg sending), serie (tittel, kanal eller alle kanaler, bare nye,
// behold / slett, tidsrom) og manuelt (kanal, dato, start og slutt, gjentakelse). Alle har kvalitet, komprimering og buffer.
// Regelredigereren bruker de samme delene.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  REC_COMPRESS,
  REC_QUALITIES,
  REPEAT_LABEL,
  compressBytesPerHour,
  clock,
  livetvApi,
  qualityShort,
  type GuideSearch,
  type RecCompress,
  type RecCompressOptions,
  type LiveChannel,
  type LiveProgram,
  type RecQuality,
  type RecQualityOption,
  type RecRepeat,
  type RecordingRule,
  type RecordingsOverview,
} from '../../api/livetv';
import { Icon, type IconName } from '../../components/Icon';
import { Modal } from '../../components/Modal';
import { Spinner } from '../../components/Feedback';
import { useToast } from '../../components/Toast';
import { ChannelChip } from '../../player/LivePlayer';
import { errorMessage } from '../../utils/hooks';
import { TIME_WINDOWS, dayLabel, expectText, inWindow, manualWindow, perHourText } from './model';

const KEEP_COUNTS = [0, 3, 5, 10, 20];
const KEEP_DAYS = [0, 7, 14, 30, 90];
const PADS = [0, 1, 2, 3, 5, 10, 15, 30];

type Kind = 'program' | 'series' | 'manual';
const KINDS: { id: Kind; icon: IconName; title: string; text: string }[] = [
  { id: 'program', icon: 'calendar', title: 'Fra programoversikten', text: 'Søk etter en tittel på alle kanalene og velg sendingen.' },
  { id: 'series', icon: 'stack', title: 'Serie', text: 'Alle episoder av et program – bare nye, på én kanal eller alle.' },
  { id: 'manual', icon: 'clock', title: 'Manuelt', text: 'Kanal, dato, start og slutt. Én gang, daglig, ukedager eller ukentlig.' },
];

const pad2 = (n: number) => String(n).padStart(2, '0');
const localDate = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};
const localHm = (t: number) => {
  const d = new Date(t);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

// ---------------------------------------------------------------- kvalitet og buffer

/** Kvalitetene med anslått størrelse per time for kanalen (typiske verdier uten kanal). */
export function useQualities(channelId: string | null) {
  const [q, setQ] = useState<{ default: RecQuality; qualities: RecQualityOption[]; compress?: RecCompressOptions } | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    livetvApi.recordings.qualities(channelId, ac.signal).then(setQ, () => undefined);
    return () => ac.abort();
  }, [channelId]);
  return q;
}

/** Komprimeringen i veiviseren og regelredigereren: valget (null = standarden) og MB per time for «Egendefinert» */
export interface CompressChoice {
  mode: RecCompress | null;
  mb: number | null;
}
export const DEFAULT_COMPRESS: CompressChoice = { mode: null, mb: null };
/** Feltene for API-et (null = standarden) */
export const compressBody = (c: CompressChoice) => ({ compress: c.mode, compressMbPerHour: c.mode === 'custom' ? c.mb : null });

/**
 * Kvalitet (null = standardkvaliteten) som kort med oppløsning og størrelse per time, og under den komprimeringen
 * (Av / Liten / Middels / Egendefinert) med størrelsen opptaket ventes å få («≈ 560 MB for 40 min»).
 */
export function QualityPicker({
  channelId,
  value,
  onChange,
  compress,
  onCompress,
  seconds,
}: {
  channelId: string | null;
  value: RecQuality | null;
  onChange: (q: RecQuality | null) => void;
  compress?: CompressChoice;
  onCompress?: (c: CompressChoice) => void;
  /** Varigheten med buffer (for «≈ 560 MB for 40 min»); utelatt = per time */
  seconds?: number | null;
}) {
  const q = useQualities(channelId);
  const def = q?.default ?? 'best';
  const chosen = value ?? def;
  const compressOn = compress && onCompress && q?.compress ? (compress.mode ?? q.compress.default) !== 'off' : false;
  return (
    <>
    <div className="nr-field">
      <div className="nr-label">
        Kvalitet <span className="nr-hint">Standard: {qualityShort(def)} · varianten kopieres{compressOn ? ', så komprimeres den' : ' uten omkoding'}</span>
      </div>
      <div className="nr-quality" role="radiogroup" aria-label="Kvalitet">
        {REC_QUALITIES.map((opt) => {
          const o = q?.qualities.find((x) => x.id === opt.id);
          const on = chosen === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={on}
              className={`nr-qcard ${on ? 'is-on' : ''}`}
              onClick={() => onChange(opt.id === def ? null : opt.id)}
              data-nav
            >
              <span className="nr-qcard__name" title={opt.label}>
                {opt.short}
              </span>
              <span className="nr-qcard__res tabular">{o?.resolutionLabel ?? (opt.id === 'best' ? 'høyest' : opt.id === 'low' ? 'lavest' : opt.id)}</span>
              <span className="nr-qcard__size tabular">{o ? perHourText(o.estimatedBytesPerHour) : '…'}</span>
              {opt.id === def && <span className="nr-qcard__def">Standard</span>}
            </button>
          );
        })}
      </div>
      {q && !q.qualities.some((x) => x.measured) && <p className="nr-note">Størrelsen er et typisk anslag. Den blir nøyaktig når kanalen er valgt og kan leses.</p>}
    </div>
    {compress && onCompress && q?.compress && (
      <CompressPicker
        opts={q.compress}
        value={compress}
        onChange={onCompress}
        qualityBytesPerHour={q.qualities.find((x) => x.id === chosen)?.estimatedBytesPerHour ?? null}
        seconds={seconds ?? null}
      />
    )}
    </>
  );
}

/** «Komprimer opptaket»: Av / Liten / Middels / Egendefinert, med ventet størrelse for opptaket. */
function CompressPicker({
  opts,
  value,
  onChange,
  qualityBytesPerHour,
  seconds,
}: {
  opts: RecCompressOptions;
  value: CompressChoice;
  onChange: (c: CompressChoice) => void;
  qualityBytesPerHour: number | null;
  seconds: number | null;
}) {
  const mode = value.mode ?? opts.default;
  const customDefault = opts.options.find((o) => o.id === 'custom')?.mbPerHour ?? 900;
  const mb = value.mb ?? customDefault;
  const set = (m: RecCompress) => onChange({ mode: m === opts.default && m !== 'custom' ? null : m, mb: m === 'custom' ? mb : null });
  const target = compressBytesPerHour(mode, mb);
  const bph = target && qualityBytesPerHour ? Math.min(target, qualityBytesPerHour) : (target ?? qualityBytesPerHour);
  const expect = seconds ? expectText(bph, seconds) : bph ? `${perHourText(bph)}` : '';
  return (
    <div className="nr-field">
      <div className="nr-label">
        Komprimer opptaket <span className="nr-hint">Standard: {REC_COMPRESS.find((c) => c.id === opts.default)?.label} · {opts.codecLabel === 'Automatisk' ? 'H.265 når maskinvaren kan, ellers H.264' : opts.codecLabel}</span>
      </div>
      <div className="nr-quality nr-quality--4" role="radiogroup" aria-label="Komprimer opptaket">
        {REC_COMPRESS.map((c) => {
          const on = mode === c.id;
          const per = c.id === 'custom' ? null : opts.options.find((o) => o.id === c.id)?.bytesPerHour;
          return (
            <button key={c.id} type="button" role="radio" aria-checked={on} className={`nr-qcard ${on ? 'is-on' : ''}`} onClick={() => set(c.id)} data-nav>
              <span className="nr-qcard__name">{c.label}</span>
              <span className="nr-qcard__res">{c.id === 'off' ? 'kopi' : c.id === 'custom' ? 'MB per time' : opts.codecLabel === 'Automatisk' ? 'HEVC/H.264' : opts.codecLabel}</span>
              <span className="nr-qcard__size tabular">{c.id === 'off' ? 'Som sendt' : per ? perHourText(per) : `≈ ${mb.toLocaleString('nb-NO')} MB/t`}</span>
              {c.id === opts.default && <span className="nr-qcard__def">Standard</span>}
            </button>
          );
        })}
      </div>
      {mode === 'custom' && (
        <label className="nr-pad nr-custom">
          <span>MB per time</span>
          <input
            className="input input--sm tabular"
            type="number"
            min={opts.customMin}
            max={opts.customMax}
            step={50}
            value={mb}
            onChange={(e) => onChange({ mode: 'custom', mb: Math.round(Number(e.target.value) || 0) || null })}
          />
        </label>
      )}
      {expect && (
        <p className="nr-note nr-expect">
          <Icon name="info" size={14} /> {mode === 'off' ? `Ventet størrelse: ${expect}.` : `Ventet størrelse etter komprimering: ${expect}. Komprimeres etter opptaket og reklamesøket, én om gangen.`}
        </p>
      )}
    </div>
  );
}

export function PadPicker({ pre, post, onChange }: { pre: number; post: number; onChange: (pre: number, post: number) => void }) {
  const sel = (v: number, set: (n: number) => void, label: string) => (
    <label className="nr-pad">
      <span>{label}</span>
      <select className="input input--sm" value={v} onChange={(e) => set(Number(e.target.value))}>
        {[...new Set([...PADS, v])].sort((a, b) => a - b).map((n) => (
          <option key={n} value={n}>
            {n} min
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="nr-field">
      <div className="nr-label">
        Buffer <span className="nr-hint">Starter litt før og slutter litt etter, i tilfelle sendingen flytter seg</span>
      </div>
      <div className="nr-row">
        {sel(pre, (n) => onChange(n, post), 'Før')}
        {sel(post, (n) => onChange(pre, n), 'Etter')}
      </div>
    </div>
  );
}

function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <div className="nr-toggle">
      <div>
        <div className="nr-toggle__label">{label}</div>
        {hint && <div className="nr-hint">{hint}</div>}
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? 'is-on' : ''}`} onClick={() => onChange(!on)} data-nav>
        <span className="switch__knob" />
      </button>
    </div>
  );
}

/** Behold de siste N / slett etter X dager / tidsrom / bare nye – felles for veiviseren og regelredigereren. */
function SeriesOptions(p: {
  newOnly: boolean;
  setNewOnly: (v: boolean) => void;
  keepCount: number;
  setKeepCount: (v: number) => void;
  keepDays: number;
  setKeepDays: (v: number) => void;
  from: string | null;
  to: string | null;
  setWindow: (from: string | null, to: string | null) => void;
}) {
  const known = TIME_WINDOWS.find((w) => w.from === p.from && w.to === p.to);
  const [custom, setCustom] = useState(!known);
  return (
    <>
      <Toggle on={p.newOnly} onChange={p.setNewOnly} label="Bare nye episoder" hint="Ikke reprise, og ikke en episode som allerede er tatt opp" />
      <div className="nr-row">
        <label className="nr-pad">
          <span>Behold</span>
          <select className="input input--sm" value={p.keepCount} onChange={(e) => p.setKeepCount(Number(e.target.value))}>
            {KEEP_COUNTS.map((n) => (
              <option key={n} value={n}>
                {n ? `de siste ${n}` : 'alle'}
              </option>
            ))}
          </select>
        </label>
        <label className="nr-pad">
          <span>Slett etter</span>
          <select className="input input--sm" value={p.keepDays} onChange={(e) => p.setKeepDays(Number(e.target.value))}>
            {KEEP_DAYS.map((n) => (
              <option key={n} value={n}>
                {n ? `${n} dager` : 'aldri'}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="nr-field">
        <div className="nr-label">
          Tidsrom <span className="nr-hint">Bare sendinger som starter i tidsrommet</span>
        </div>
        <div className="chips chips--wrap">
          {TIME_WINDOWS.map((w) => (
            <button key={w.id} type="button" className={`chip chip--sm ${!custom && w.from === p.from && w.to === p.to ? 'is-active' : ''}`} onClick={() => (setCustom(false), p.setWindow(w.from, w.to))} data-nav>
              {w.label}
              {w.from && <span className="chip__count tabular">{w.from}–{w.to}</span>}
            </button>
          ))}
          <button type="button" className={`chip chip--sm ${custom ? 'is-active' : ''}`} onClick={() => (setCustom(true), p.setWindow(p.from ?? '20:00', p.to ?? '23:00'))} data-nav>
            Egendefinert
          </button>
        </div>
        {custom && (
          <div className="nr-row">
            <label className="nr-pad">
              <span>Fra</span>
              <input className="input input--sm" type="time" value={p.from ?? ''} onChange={(e) => p.setWindow(e.target.value || null, p.to)} />
            </label>
            <label className="nr-pad">
              <span>Til</span>
              <input className="input input--sm" type="time" value={p.to ?? ''} onChange={(e) => p.setWindow(p.from, e.target.value || null)} />
            </label>
          </div>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- søket i programoversikten

function useGuideSearch(text: string) {
  const [res, setRes] = useState<GuideSearch | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const q = text.trim();
    if (q.length < 2) {
      setRes(null);
      return;
    }
    const ac = new AbortController();
    setBusy(true);
    const t = window.setTimeout(() => {
      livetvApi
        .searchGuide(q, ac.signal)
        .then(setRes, () => undefined)
        .finally(() => setBusy(false));
    }, 250);
    return () => {
      window.clearTimeout(t);
      ac.abort();
    };
  }, [text]);
  return { res, busy };
}

function SearchBox({ value, onChange, placeholder, busy }: { value: string; onChange: (v: string) => void; placeholder: string; busy: boolean }) {
  return (
    <label className="searchfield nr-search">
      <Icon name="search" size={18} />
      <input autoFocus value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      {busy && <Spinner size={16} />}
    </label>
  );
}

// ---------------------------------------------------------------- veiviseren

export function NewRecordingModal({
  channels,
  defaults,
  onClose,
  onSaved,
}: {
  channels: LiveChannel[];
  defaults: { prePad: number; postPad: number };
  onClose: () => void;
  onSaved: (o: RecordingsOverview) => void;
}) {
  const notify = useToast();
  const [kind, setKind] = useState<Kind | null>(null);
  const [quality, setQuality] = useState<RecQuality | null>(null);
  const [compress, setCompress] = useState<CompressChoice>(DEFAULT_COMPRESS);
  const [pre, setPre] = useState(defaults.prePad);
  const [post, setPost] = useState(defaults.postPad);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // fra programoversikten og serie
  const [text, setText] = useState('');
  const { res, busy: searching } = useGuideSearch(kind === 'manual' ? '' : text);
  const [program, setProgram] = useState<LiveProgram | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [seriesChannel, setSeriesChannel] = useState<string>('*');
  const [newOnly, setNewOnly] = useState(true);
  const [keepCount, setKeepCount] = useState(0);
  const [keepDays, setKeepDays] = useState(0);
  const [win, setWin] = useState<{ from: string | null; to: string | null }>({ from: null, to: null });
  // manuelt
  const start0 = Math.ceil(Date.now() / 300_000) * 300_000;
  const [mChannel, setMChannel] = useState(channels[0]?.id ?? '');
  const [mDate, setMDate] = useState(localDate(start0));
  const [mFrom, setMFrom] = useState(localHm(start0));
  const [mTo, setMTo] = useState(localHm(start0 + 3600_000));
  const [mName, setMName] = useState('');
  const [repeat, setRepeat] = useState<RecRepeat>('once');

  const byId = useMemo(() => new Map(channels.map((c) => [c.id, c])), [channels]);
  const pick = (k: Kind) => {
    setKind(k);
    setError(null);
    if (k === 'manual') {
      setPre(0);
      setPost(0);
    } else {
      setPre(defaults.prePad);
      setPost(defaults.postPad);
    }
  };

  // Sendingene for tittelen som er valgt (serie): forhåndsvisning
  const titleHits = useMemo(() => (title && res ? res.programs.filter((p) => p.title.toLowerCase() === title.toLowerCase()) : []), [title, res]);
  const titleChannels = useMemo(() => [...new Set(titleHits.map((p) => p.channelId))], [titleHits]);
  const preview = titleHits.filter((p) => (seriesChannel === '*' || p.channelId === seriesChannel) && (!newOnly || !p.isRepeat) && inWindow(p.start, win.from, win.to));

  const qualityChannel = kind === 'program' ? (program?.channelId ?? null) : kind === 'manual' ? mChannel || null : seriesChannel !== '*' ? seriesChannel : null;
  // Varigheten med buffer (for «≈ 560 MB for 40 min»): sendingen, første sending i serien eller det manuelle vinduet
  const span = (a: string, b: string) => Math.max(0, (Date.parse(b) - Date.parse(a)) / 1000) + (pre + post) * 60;
  const seconds = (() => {
    if (kind === 'program' && program) return span(program.start, program.end);
    if (kind === 'series' && preview[0]) return span(preview[0].start, preview[0].end);
    if (kind === 'manual' && mDate && mFrom && mTo) {
      const w = manualWindow(mDate, mFrom, mTo);
      return span(w.start, w.end);
    }
    return null;
  })();
  const ready = kind === 'program' ? !!program : kind === 'series' ? !!title : kind === 'manual' ? !!mChannel && !!mDate && !!mFrom && !!mTo : false;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      let r: { overview: RecordingsOverview };
      if (kind === 'program' && program) {
        r = await livetvApi.recordings.create({ programId: program.id, quality, ...compressBody(compress), prePad: pre, postPad: post });
        notify(`«${program.title}» tas opp`, 'success');
      } else if (kind === 'series' && title) {
        r = await livetvApi.recordings.create({
          series: true, title, channelId: seriesChannel, newOnly, keepCount: keepCount || null, keepDays: keepDays || null,
          timeFrom: win.from, timeTo: win.to, quality, ...compressBody(compress), prePad: pre, postPad: post,
        });
        notify(`«${title}» tas opp som serie`, 'success');
      } else {
        const w = manualWindow(mDate, mFrom, mTo);
        r = await livetvApi.recordings.create({ channelId: mChannel, start: w.start, end: w.end, title: mName.trim() || undefined, repeat, quality, ...compressBody(compress), prePad: pre, postPad: post });
        notify(repeat === 'once' ? 'Opptaket er planlagt' : `Opptaket gjentas ${REPEAT_LABEL[repeat].toLowerCase()}`, 'success');
      }
      onSaved(r.overview);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const footer = kind ? (
    <div className="nr-foot">
      <button className="btn btn--ghost" onClick={() => (setKind(null), setError(null))} data-nav>
        <Icon name="chevronLeft" size={16} /> Tilbake
      </button>
      <button className="btn btn--primary" onClick={() => void save()} disabled={!ready || busy} data-nav>
        <span className="rm-recdot" aria-hidden /> {busy ? 'Lagrer …' : kind === 'series' ? 'Ta opp serien' : 'Planlegg opptak'}
      </button>
    </div>
  ) : undefined;

  return (
    <Modal title={kind ? KINDS.find((k) => k.id === kind)!.title : 'Nytt opptak'} onClose={onClose} size="lg" icon="record" footer={footer} className="nr">
      {!kind && (
        <div className="nr-kinds">
          {KINDS.map((k) => (
            <button key={k.id} className="nr-kind" onClick={() => pick(k.id)} data-nav>
              <span className="nr-kind__icon">
                <Icon name={k.icon} size={22} />
              </span>
              <span className="nr-kind__title">{k.title}</span>
              <span className="nr-kind__text">{k.text}</span>
              <Icon name="chevronRight" size={18} className="nr-kind__go" />
            </button>
          ))}
        </div>
      )}

      {kind === 'program' && (
        <div className="nr-body">
          <SearchBox value={text} onChange={setText} placeholder="Søk etter tittel, f.eks. Dagsrevyen" busy={searching} />
          <Results empty={text.trim().length >= 2 && res && !res.programs.length ? `Fant ingen sendinger som heter «${text.trim()}» de neste 8 dagene.` : null}>
            {res?.programs.slice(0, 40).map((p) => {
              const ch = byId.get(p.channelId);
              const on = program?.id === p.id;
              return (
                <button key={p.id} className={`nr-hit ${on ? 'is-on' : ''}`} onClick={() => setProgram(p)} aria-pressed={on} disabled={!!p.recording && !on} data-nav>
                  <span className="nr-hit__when tabular">
                    <b>{clock(p.start)}</b>
                    <span>{dayLabel(Date.parse(p.start))}</span>
                  </span>
                  {ch && <ChannelChip channel={ch} size={26} />}
                  <span className="nr-hit__text">
                    <span className="nr-hit__title">{p.title}</span>
                    {p.episodeTitle && <span className="nr-hit__ep">{p.episodeTitle}</span>}
                  </span>
                  {p.isRepeat && <span className="pill">Reprise</span>}
                  {p.recording ? <span className="pill pill--danger">Tas opp</span> : on ? <Icon name="checkCircle" size={20} className="nr-hit__check" /> : null}
                </button>
              );
            })}
          </Results>
          {program && (
            <>
              <QualityPicker channelId={qualityChannel} value={quality} onChange={setQuality} compress={compress} onCompress={setCompress} seconds={seconds} />
              <PadPicker pre={pre} post={post} onChange={(a, b) => (setPre(a), setPost(b))} />
            </>
          )}
        </div>
      )}

      {kind === 'series' && (
        <div className="nr-body">
          <SearchBox value={text} onChange={(v) => (setText(v), setTitle(null))} placeholder="Søk etter serien, f.eks. Debatten" busy={searching} />
          {!title ? (
            <Results empty={text.trim().length >= 2 && res && !res.titles.length ? `Fant ingen titler med «${text.trim()}» de neste 8 dagene.` : null}>
              {res?.titles.map((t) => (
                <button key={t.title} className="nr-hit" onClick={() => (setTitle(t.title), setSeriesChannel(t.channelIds.length === 1 ? t.channelIds[0]! : '*'))} data-nav>
                  <span className="nr-hit__icon">
                    <Icon name="stack" size={18} />
                  </span>
                  <span className="nr-hit__text">
                    <span className="nr-hit__title">{t.title}</span>
                    <span className="nr-hit__ep">
                      {t.count} {t.count === 1 ? 'sending' : 'sendinger'} · {t.channelIds.map((id) => byId.get(id)?.name ?? '').filter(Boolean).join(', ')} · neste {dayLabel(Date.parse(t.nextStart)).toLowerCase()} {clock(t.nextStart)}
                    </span>
                  </span>
                  <Icon name="chevronRight" size={18} />
                </button>
              ))}
            </Results>
          ) : (
            <>
              <div className="nr-picked">
                <Icon name="stack" size={18} />
                <b>{title}</b>
                <button className="btn btn--ghost btn--sm" onClick={() => setTitle(null)} data-nav>
                  Bytt
                </button>
              </div>
              <div className="nr-field">
                <div className="nr-label">Kanal</div>
                <div className="chips chips--wrap">
                  <button type="button" className={`chip chip--sm ${seriesChannel === '*' ? 'is-active' : ''}`} onClick={() => setSeriesChannel('*')} data-nav>
                    Alle kanaler
                  </button>
                  {[...titleChannels, ...channels.map((c) => c.id).filter((id) => !titleChannels.includes(id))].slice(0, Math.max(6, titleChannels.length)).map((id) => (
                    <button key={id} type="button" className={`chip chip--sm ${seriesChannel === id ? 'is-active' : ''}`} onClick={() => setSeriesChannel(id)} data-nav>
                      {byId.get(id)?.name ?? id}
                      {titleChannels.includes(id) && <span className="chip__count tabular">{titleHits.filter((p) => p.channelId === id).length}</span>}
                    </button>
                  ))}
                </div>
              </div>
              <SeriesOptions
                newOnly={newOnly}
                setNewOnly={setNewOnly}
                keepCount={keepCount}
                setKeepCount={setKeepCount}
                keepDays={keepDays}
                setKeepDays={setKeepDays}
                from={win.from}
                to={win.to}
                setWindow={(from, to) => setWin({ from, to })}
              />
              <QualityPicker channelId={qualityChannel} value={quality} onChange={setQuality} compress={compress} onCompress={setCompress} seconds={seconds} />
              <PadPicker pre={pre} post={post} onChange={(a, b) => (setPre(a), setPost(b))} />
              <p className="nr-note">
                <Icon name="info" size={14} /> {preview.length ? `${preview.length} ${preview.length === 1 ? 'sending' : 'sendinger'} de neste 8 dagene.` : 'Ingen sendinger de neste 8 dagene ennå – regelen tar dem når de kommer.'} Nye sendinger planlegges av seg selv.
              </p>
            </>
          )}
        </div>
      )}

      {kind === 'manual' && (
        <div className="nr-body">
          <div className="nr-grid">
            <label className="nr-pad nr-pad--wide">
              <span>Kanal</span>
              <select className="input" value={mChannel} onChange={(e) => setMChannel(e.target.value)}>
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.number ?? ''} {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="nr-pad">
              <span>Dato</span>
              <input className="input" type="date" value={mDate} onChange={(e) => setMDate(e.target.value)} />
            </label>
            <label className="nr-pad">
              <span>Start</span>
              <input className="input" type="time" value={mFrom} onChange={(e) => setMFrom(e.target.value)} />
            </label>
            <label className="nr-pad">
              <span>Slutt</span>
              <input className="input" type="time" value={mTo} onChange={(e) => setMTo(e.target.value)} />
            </label>
            <label className="nr-pad nr-pad--wide">
              <span>Navn (valgfritt)</span>
              <input className="input" type="text" value={mName} placeholder="F.eks. Fotballkamp" onChange={(e) => setMName(e.target.value)} maxLength={120} />
            </label>
          </div>
          <div className="nr-field">
            <div className="nr-label">Gjentakelse</div>
            <div className="segmented nr-seg" role="radiogroup" aria-label="Gjentakelse">
              {(Object.keys(REPEAT_LABEL) as RecRepeat[]).map((k) => (
                <button key={k} type="button" role="radio" aria-checked={repeat === k} className={repeat === k ? 'is-active' : ''} onClick={() => setRepeat(k)} data-nav>
                  {REPEAT_LABEL[k]}
                </button>
              ))}
            </div>
          </div>
          <QualityPicker channelId={qualityChannel} value={quality} onChange={setQuality} compress={compress} onCompress={setCompress} seconds={seconds} />
          <PadPicker pre={pre} post={post} onChange={(a, b) => (setPre(a), setPost(b))} />
        </div>
      )}

      {error && (
        <p className="rec-error nr-error" role="alert">
          <Icon name="info" size={16} /> {error}
        </p>
      )}
    </Modal>
  );
}

function Results({ children, empty }: { children: ReactNode; empty: string | null }) {
  if (empty) return <p className="nr-empty">{empty}</p>;
  return <div className="nr-results">{children}</div>;
}

// ---------------------------------------------------------------- redigere en regel

export function RuleEditModal({ rule, onClose, onSaved }: { rule: RecordingRule; onClose: () => void; onSaved: (o: RecordingsOverview) => void }) {
  const notify = useToast();
  const [quality, setQuality] = useState<RecQuality | null>(rule.qualityOverride ?? null);
  const [compress, setCompress] = useState<CompressChoice>({ mode: rule.compressOverride ?? null, mb: rule.compressOverride === 'custom' ? (rule.compressMbPerHour ?? null) : null });
  const [pre, setPre] = useState(rule.prePad);
  const [post, setPost] = useState(rule.postPad);
  const [newOnly, setNewOnly] = useState(rule.newOnly);
  const [keepCount, setKeepCount] = useState(rule.keepCount ?? 0);
  const [keepDays, setKeepDays] = useState(rule.keepDays ?? 0);
  const [win, setWin] = useState<{ from: string | null; to: string | null }>({ from: rule.timeFrom ?? null, to: rule.timeTo ?? null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const series = rule.kind !== 'manual';
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const o = await livetvApi.recordings.patchRule(rule.id, {
        quality, ...compressBody(compress), prePad: pre, postPad: post,
        ...(series ? { newOnly, keepCount: keepCount || null, keepDays: keepDays || null, timeFrom: win.from, timeTo: win.to } : {}),
      });
      notify('Lagret', 'success');
      onSaved(o);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={rule.title}
      onClose={onClose}
      size="lg"
      icon={series ? 'stack' : 'clock'}
      className="nr"
      footer={
        <div className="nr-foot">
          <button className="btn btn--ghost" onClick={onClose} data-nav>
            Avbryt
          </button>
          <button className="btn btn--primary" onClick={() => void save()} disabled={busy} data-nav>
            {busy ? 'Lagrer …' : 'Lagre'}
          </button>
        </div>
      }
    >
      <div className="nr-body">
        <p className="nr-note">
          {series ? `Serie på ${rule.channelName ?? 'kanalen'}.` : `${rule.repeat ? REPEAT_LABEL[rule.repeat] : 'Gjentas'} kl. ${rule.startTime} på ${rule.channelName}.`} Endringene gjelder også det som er planlagt.
        </p>
        {series && (
          <SeriesOptions
            newOnly={newOnly}
            setNewOnly={setNewOnly}
            keepCount={keepCount}
            setKeepCount={setKeepCount}
            keepDays={keepDays}
            setKeepDays={setKeepDays}
            from={win.from}
            to={win.to}
            setWindow={(from, to) => setWin({ from, to })}
          />
        )}
        <QualityPicker
          channelId={rule.allChannels ? null : rule.channelId}
          value={quality}
          onChange={setQuality}
          compress={compress}
          onCompress={setCompress}
          seconds={rule.durationMinutes ? rule.durationMinutes * 60 + (pre + post) * 60 : null}
        />
        <PadPicker pre={pre} post={post} onChange={(a, b) => (setPre(a), setPost(b))} />
        {error && (
          <p className="rec-error" role="alert">
            <Icon name="info" size={16} /> {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
