// Grafene på Status › Statistikk: sett tid over tid (stablede søyler per bruker), ukedag × time (varmekart),
// rangerte stolper (topplister, enheter) og fordeling direkte/transkoding (segmentert stolpe).
// Ren SVG/HTML i Skjold-mørkt. Fargene er validert for fargeblinde mot flaten #272727 (dataviz-skriptet):
// gull, blå, oransje, turkis, fiolett, magenta i fast rekkefølge – en bruker beholder fargen sin uansett filter.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

/** Kategorifarger i fast rekkefølge (bruker 1–6 etter total sett tid). Resten samles i «Andre». */
export const SERIES = ['#c9922f', '#338ced', '#e76624', '#00a888', '#9887ef', '#e24d8b'];
export const OTHER = '#6f6f75';
/** Avspillingsmetode: grønn / blå / gull – samme toner som pillene, trinnet ned for grafflaten. */
export const METHOD_COLOR = { direct: '#2fb36a', remux: '#5b8ff0', transcode: '#c9922f' } as const;

/* ───────────────────────────── formatering */
const nb = (n: number) => n.toLocaleString('nb-NO');

/** 18 040 s → «5 t 1 min»; 2700 → «45 min»; 0 → «0 min». */
export function fmtWatch(sec: number | null | undefined): string {
  const s = Math.max(0, Math.round(sec ?? 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h) return m ? `${nb(h)} t ${m} min` : `${nb(h)} t`;
  if (m) return `${m} min`;
  return s ? `${s} s` : '0 min';
}

/** Samme som fmtWatch, men med tallene store og enhetene små (stat-fliser). */
export function WatchValue({ sec }: { sec: number }) {
  const parts = fmtWatch(sec).split(' ');
  const out: ReactNode[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    out.push(
      <span key={i}>
        {i > 0 && ' '}
        {parts[i]}
        <small>{parts[i + 1]}</small>
      </span>,
    );
  }
  return <>{out}</>;
}

export const WEEKDAYS = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag'];
export const WD_SHORT = ['man', 'tir', 'ons', 'tor', 'fre', 'lør', 'søn'];

const parseDay = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y!, m! - 1, d!);
};
function isoWeek(d: Date) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - y0.getTime()) / 86_400_000 + 1) / 7);
}
export type Bucket = 'day' | 'week' | 'month';
/** Kort etikett til aksen. */
export function bucketTick(start: string, b: Bucket) {
  const d = parseDay(start);
  if (b === 'month') return d.toLocaleDateString('nb-NO', { month: 'short', year: '2-digit' });
  if (b === 'week') return `uke ${isoWeek(d)}`;
  return d.toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' });
}
/** Full etikett til verktøytips og tabell. */
export function bucketLabel(start: string, b: Bucket) {
  const d = parseDay(start);
  if (b === 'month') return d.toLocaleDateString('nb-NO', { month: 'long', year: 'numeric' });
  if (b === 'week') {
    const end = new Date(d);
    end.setDate(end.getDate() + 6);
    return `Uke ${isoWeek(d)} · ${d.toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' })}–${end.toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' })}`;
  }
  return d.toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' });
}

/** Pene akseverdier for sekunder: hele timer (eller minutter under en time). */
function niceAxis(maxSec: number) {
  if (maxSec <= 0) return { max: 3600, step: 1800, unit: 'min' as const };
  if (maxSec < 3600) {
    const steps = [300, 600, 900, 1200, 1800];
    const step = steps.find((s) => maxSec / s <= 4) ?? 1800;
    return { max: Math.ceil(maxSec / step) * step, step, unit: 'min' as const };
  }
  const h = maxSec / 3600;
  const steps = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
  const step = steps.find((s) => h / s <= 4) ?? 1000;
  return { max: Math.ceil(h / step) * step * 3600, step: step * 3600, unit: 't' as const };
}
const axisLabel = (sec: number, unit: 'min' | 't') => (unit === 't' ? `${nb(Math.round((sec / 3600) * 10) / 10)} t` : `${Math.round(sec / 60)} min`);

function useWidth<T extends HTMLElement>(min = 240) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(min, Math.round(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [min]);
  return [ref, w] as const;
}

function TableToggle({ table, onToggle }: { table: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="a-link st-tabletoggle" onClick={onToggle}>
      {table ? 'Vis som graf' : 'Vis som tabell'}
    </button>
  );
}

/* ───────────────────────────── sett tid over tid */
export interface ChartSeries {
  key: string;
  label: string;
  color: string;
}

/** Søyle-sti med 4 px avrundet topp og rett fot. */
function barPath(x: number, y: number, w: number, h: number, round: boolean) {
  if (h <= 0) return '';
  const r = round ? Math.min(4, w / 2, h) : 0;
  return `M${x},${y + h}V${y + r}${r ? `Q${x},${y} ${x + r},${y}` : ''}H${x + w - r}${r ? `Q${x + w},${y} ${x + w},${y + r}` : ''}V${y + h}Z`;
}

export function WatchChart({ buckets, bucket, series, valueOf }: { buckets: { start: string; watchSec: number; plays: number }[]; bucket: Bucket; series: ChartSeries[]; valueOf: (bucketIndex: number, key: string) => number }) {
  const [wrap, W] = useWidth<HTMLDivElement>();
  const [table, setTable] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const H = 220;
  const padL = 46;
  const padR = 4;
  const padT = 8;
  const padB = 24;
  const n = buckets.length;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const max = Math.max(0, ...buckets.map((b) => b.watchSec));
  const axis = niceAxis(max);
  const y = (v: number) => padT + plotH - (v / axis.max) * plotH;
  const slot = plotW / Math.max(1, n);
  const bw = Math.max(1.5, Math.min(24, slot - Math.max(2, slot * 0.28)));
  const xOf = (i: number) => padL + i * slot + (slot - bw) / 2;
  const ticks: number[] = [];
  for (let v = 0; v <= axis.max + 1; v += axis.step) ticks.push(v);
  // Høyst ~6 etiketter langs x-aksen, jevnt fordelt, alltid første og siste
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 84))));
  const xt = buckets.map((_, i) => i).filter((i) => i % every === 0 && n - 1 - i >= every);
  if (n > 1) xt.push(n - 1);

  const onMove = (e: React.PointerEvent) => {
    const r = wrap.current!.getBoundingClientRect();
    const rel = ((e.clientX - r.left) / r.width) * W - padL;
    setActive(Math.max(0, Math.min(n - 1, Math.floor(rel / slot))));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      setActive((a) => Math.max(0, Math.min(n - 1, (a ?? (e.key === 'ArrowRight' ? -1 : n)) + (e.key === 'ArrowRight' ? 1 : -1))));
    } else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(n - 1);
    else if (e.key === 'Escape') setActive(null);
  };
  const peak = buckets.reduce((best, b, i) => (b.watchSec > (buckets[best]?.watchSec ?? -1) ? i : best), 0);
  const unitWord = bucket === 'day' ? 'dag' : bucket === 'week' ? 'uke' : 'måned';
  const ab = active !== null ? buckets[active] : null;

  return (
    <div className="st-chart">
      {series.length > 1 && (
        <ul className="st-legend" aria-label="Brukere">
          {series.map((s) => (
            <li key={s.key}>
              <span className="st-legend__sw" style={{ background: s.color }} aria-hidden />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      {table ? (
        <div className="atable-wrap st-tablebox">
          <table className="atable">
            <thead>
              <tr>
                <th>{unitWord[0]!.toUpperCase() + unitWord.slice(1)}</th>
                <th className="num">Totalt</th>
                {series.length > 1 && series.map((s) => <th key={s.key} className="num">{s.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {buckets.map((b, i) =>
                b.watchSec > 0 ? (
                  <tr key={b.start}>
                    <td>{bucketLabel(b.start, bucket)}</td>
                    <td className="num">{fmtWatch(b.watchSec)}</td>
                    {series.length > 1 && series.map((s) => <td key={s.key} className="num">{fmtWatch(valueOf(i, s.key))}</td>)}
                  </tr>
                ) : null,
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          ref={wrap}
          className="st-chart__plot"
          tabIndex={0}
          role="img"
          aria-label={`Sett tid per ${unitWord}. Mest ${bucketLabel(buckets[peak]?.start ?? '', bucket)}: ${fmtWatch(buckets[peak]?.watchSec ?? 0)}. Bruk piltastene for verdiene.`}
          onPointerMove={onMove}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
        >
          <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden>
            {ticks.map((t) => (
              <g key={t}>
                <line className={t === 0 ? 'st-axis-base' : 'a-chart__grid'} x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} />
                <text className="a-chart__axis" x={padL - 8} y={y(t) + 3} textAnchor="end">
                  {axisLabel(t, axis.unit)}
                </text>
              </g>
            ))}
            {xt.map((i) => (
              <text key={i} className="a-chart__axis" x={Math.min(W - padR, Math.max(padL, xOf(i) + bw / 2))} y={H - 6} textAnchor={i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle'}>
                {bucketTick(buckets[i]!.start, bucket)}
              </text>
            ))}
            {buckets.map((b, i) => {
              let acc = 0;
              const segs = series.map((s) => ({ s, v: valueOf(i, s.key) })).filter((x) => x.v > 0);
              return (
                <g key={b.start} opacity={active === null || active === i ? 1 : 0.5}>
                  {segs.map(({ s, v }, k) => {
                    const y0 = y(acc);
                    acc += v;
                    const y1 = y(acc);
                    // 2 px flategap mellom segmentene (ikke under det nederste)
                    const gap = k > 0 && y0 - y1 > 3 ? 2 : 0;
                    return <path key={s.key} d={barPath(xOf(i), y1, bw, Math.max(0.8, y0 - y1 - gap), k === segs.length - 1)} fill={s.color} />;
                  })}
                </g>
              );
            })}
            {ab && active !== null && <rect x={padL + active * slot} y={padT} width={slot} height={plotH} className="st-chart__hover" />}
          </svg>
          {ab && active !== null && (
            <div className="st-tip" style={{ left: `${((xOf(active) + bw / 2) / W) * 100}%`, top: `${(Math.min(y(ab.watchSec), padT + plotH - 30) / H) * 100}%` }} data-flip={(xOf(active) + bw / 2) / W > 0.7 ? 'left' : (xOf(active) + bw / 2) / W < 0.3 ? 'right' : undefined}>
              <div className="st-tip__head">{bucketLabel(ab.start, bucket)}</div>
              <div className="st-tip__total">
                <b>{fmtWatch(ab.watchSec)}</b> <span>· {nb(ab.plays)} {ab.plays === 1 ? 'avspilling' : 'avspillinger'}</span>
              </div>
              {series.length > 1 &&
                series
                  .map((s) => ({ s, v: valueOf(active, s.key) }))
                  .filter((x) => x.v > 0)
                  .reverse()
                  .map(({ s, v }) => (
                    <div key={s.key} className="st-tip__row">
                      <span className="st-tip__key" style={{ background: s.color }} aria-hidden />
                      <b>{fmtWatch(v)}</b>
                      <span>{s.label}</span>
                    </div>
                  ))}
            </div>
          )}
        </div>
      )}
      <TableToggle table={table} onToggle={() => setTable((t) => !t)} />
    </div>
  );
}

/* ───────────────────────────── ukedag × time */
export function Heatmap({ cells, plays }: { cells: number[][]; plays: number[][] }) {
  const [wrap, W] = useWidth<HTMLDivElement>(260);
  const [table, setTable] = useState(false);
  const [hover, setHover] = useState<{ d: number; h: number } | null>(null);
  const max = Math.max(0, ...cells.flat());
  const labelW = 34;
  const cw = (W - labelW) / 24;
  const ch = Math.max(14, Math.min(26, cw * 1.15));
  const H = ch * 7 + 20;
  const fill = (v: number) => (v <= 0 ? 'rgba(255,255,255,0.045)' : `rgba(217,164,65,${(0.16 + 0.84 * Math.pow(v / max, 0.75)).toFixed(3)})`);
  const hv = hover ? cells[hover.d]![hover.h]! : 0;
  return (
    <div className="st-chart">
      {table ? (
        <div className="atable-wrap st-tablebox">
          <table className="atable st-heattable">
            <thead>
              <tr>
                <th>Dag</th>
                {Array.from({ length: 24 }, (_, h) => (
                  <th key={h} className="num">
                    {String(h).padStart(2, '0')}
                  </th>
                ))}
                <th className="num">Sum</th>
              </tr>
            </thead>
            <tbody>
              {cells.map((row, d) => (
                <tr key={d}>
                  <td>{WEEKDAYS[d]}</td>
                  {row.map((v, h) => (
                    <td key={h} className="num">
                      {v ? Math.round(v / 60) : ''}
                    </td>
                  ))}
                  <td className="num">{fmtWatch(row.reduce((a, b) => a + b, 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="st-note">Minutter sett per time (lokal tid på serveren).</p>
        </div>
      ) : (
        <div ref={wrap} className="st-heat" onPointerLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label="Sett tid per ukedag og time. Se tabellen for tallene.">
            {WD_SHORT.map((d, i) => (
              <text key={d} className="a-chart__axis" x={0} y={i * ch + ch / 2 + 3}>
                {d}
              </text>
            ))}
            {[0, 6, 12, 18].map((h) => (
              <text key={h} className="a-chart__axis" x={labelW + h * cw} y={H - 4}>
                {String(h).padStart(2, '0')}
              </text>
            ))}
            {cells.map((row, d) =>
              row.map((v, h) => (
                <rect
                  key={`${d}-${h}`}
                  x={labelW + h * cw + 1}
                  y={d * ch + 1}
                  width={Math.max(1, cw - 2)}
                  height={ch - 2}
                  rx={3}
                  fill={fill(v)}
                  className={hover && hover.d === d && hover.h === h ? 'st-heat__on' : undefined}
                  onPointerEnter={() => setHover({ d, h })}
                />
              )),
            )}
          </svg>
          {hover && (
            <div className="st-tip" style={{ left: `${((labelW + hover.h * cw + cw / 2) / W) * 100}%`, top: `${((hover.d * ch) / H) * 100}%` }} data-flip={hover.h > 17 ? 'left' : hover.h < 5 ? 'right' : undefined}>
              <div className="st-tip__head">
                {WEEKDAYS[hover.d]} {String(hover.h).padStart(2, '0')}–{String((hover.h + 1) % 24).padStart(2, '0')}
              </div>
              <div className="st-tip__total">
                <b>{fmtWatch(hv)}</b> <span>· {nb(plays[hover.d]![hover.h]!)} {plays[hover.d]![hover.h] === 1 ? 'avspilling' : 'avspillinger'}</span>
              </div>
            </div>
          )}
          <div className="st-scale" aria-hidden>
            <span>Mindre</span>
            {[0, 0.25, 0.5, 0.75, 1].map((t) => (
              <i key={t} style={{ background: t === 0 ? fill(0) : fill(t * (max || 1)) }} />
            ))}
            <span>Mer</span>
          </div>
        </div>
      )}
      <TableToggle table={table} onToggle={() => setTable((t) => !t)} />
    </div>
  );
}

/* ───────────────────────────── rangerte stolper (topplister, enheter) */
export interface RankRow {
  key: string;
  label: ReactNode;
  sub?: ReactNode;
  value: number;
  thumb?: ReactNode;
  href?: string;
  onClick?: () => void;
}
export function RankList({ rows, format = fmtWatch, empty, linkAs }: { rows: RankRow[]; format?: (v: number) => string; empty: string; linkAs?: (r: RankRow, body: ReactNode, className: string) => ReactNode }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <div className="st-empty">{empty}</div>;
  return (
    <ol className="st-rank">
      {rows.map((r, i) => {
        const body = (
          <>
            <span className="st-rank__n num">{i + 1}</span>
            {r.thumb}
            <span className="st-rank__main">
              <span className="st-rank__top">
                <span className="st-rank__label">{r.label}</span>
                <span className="st-rank__val num">{format(r.value)}</span>
              </span>
              <span className="st-rank__bar" aria-hidden>
                <span style={{ width: `${Math.max(1.5, (r.value / max) * 100)}%` }} />
              </span>
              {r.sub && <span className="st-rank__sub">{r.sub}</span>}
            </span>
          </>
        );
        const cls = r.thumb ? 'st-rank__row st-rank__row--thumb' : 'st-rank__row';
        return <li key={r.key}>{linkAs ? linkAs(r, body, cls) : <div className={cls}>{body}</div>}</li>;
      })}
    </ol>
  );
}

/* ───────────────────────────── segmentert stolpe (én helhet i deler) */
export function SegmentBar({ parts, label }: { parts: { key: string; label: string; value: number; color: string; detail: string }[]; label: string }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  const [ref, W] = useWidth<HTMLDivElement>(200);
  const shown = parts.filter((p) => p.value > 0);
  const pct = (v: number) => (total ? Math.round((v / total) * 100) : 0);
  return (
    <div className="st-segbar">
      <div ref={ref} className="st-segbar__bar" role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${pct(p.value)} %`).join(', ')}`}>
        {total === 0 ? (
          <span className="st-segbar__empty" />
        ) : (
          shown.map((p) => {
            const w = (p.value / total) * W;
            return (
              <span key={p.key} style={{ flexGrow: p.value, background: p.color }} title={`${p.label}: ${pct(p.value)} % · ${p.detail}`}>
                {w > 44 && <b>{pct(p.value)} %</b>}
              </span>
            );
          })
        )}
      </div>
      <ul className="st-segbar__legend">
        {parts.map((p) => (
          <li key={p.key}>
            <span className="st-legend__sw" style={{ background: p.color }} aria-hidden />
            <span>{p.label}</span>
            <span className="num a-muted">
              {pct(p.value)} % · {p.detail}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Liten hjelper: summer per ukedag og time ut av varmekartet. */
export function useHeatSummary(cells: number[][] | undefined) {
  return useMemo(() => {
    if (!cells) return null;
    const days = cells.map((r) => r.reduce((a, b) => a + b, 0));
    const hours = Array.from({ length: 24 }, (_, h) => cells.reduce((a, r) => a + (r[h] ?? 0), 0));
    const total = days.reduce((a, b) => a + b, 0);
    if (!total) return null;
    const bestDay = days.indexOf(Math.max(...days));
    const bestHour = hours.indexOf(Math.max(...hours));
    let bestCell = { d: 0, h: 0, v: -1 };
    cells.forEach((r, d) => r.forEach((v, h) => v > bestCell.v && (bestCell = { d, h, v })));
    return { days, hours, bestDay, bestHour, bestCell };
  }, [cells]);
}
