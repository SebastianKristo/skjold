import React, { useEffect, useState } from 'react';
import { visibleHeight } from './native.js';
import { C } from './data.js';
import { Modal } from './PageExtras.jsx';
import { PersonAvatar } from './Avatar.jsx';
import { Icon } from './icons.jsx';

// Databaser: en database er en side med `db: true` og `schema` (egenskaper og visninger).
// Hver rad er en egen side med `rowOf: <database>` og verdiene i `vals`. Da kan radene åpnes,
// lenkes til med [[ ]] og synkes side for side som alt annet.

export const PROP_TYPES = [
  ['text', 'Tekst', 'Aa'], ['number', 'Tall', '#'], ['select', 'Velg', '◉'], ['multi', 'Flervalg', '☰'], ['date', 'Dato', '▦'],
  ['person', 'Person', '☺'], ['check', 'Avkrysning', '☑'], ['url', 'Lenke', '↗'], ['relation', 'Relasjon', '⇄'], ['rollup', 'Oppsummering', 'Σ'], ['created', 'Opprettet', '◷']
];
export const VIEW_TYPES = [['table', 'Tabell', '▤'], ['board', 'Tavle', '▥'], ['calendar', 'Kalender', '▦'], ['list', 'Liste', '☰'], ['gallery', 'Galleri', '▣'], ['timeline', 'Tidslinje', '⟿'], ['chart', 'Diagram', '▁▃▅'], ['form', 'Skjema', '✎']];
export const OPT_COLORS = ['gray', 'blue', 'green', 'yellow', 'red', 'purple'];
const COLOR_NAME = { gray: 'Grå', blue: 'Blå', green: 'Grønn', yellow: 'Gul', red: 'Rød', purple: 'Lilla' };
const ROLLUP_FN = [['count', 'Antall'], ['sum', 'Sum'], ['avg', 'Gjennomsnitt'], ['min', 'Minste'], ['max', 'Største'], ['pct', 'Andel i prosent'], ['show', 'Vis radene']];
const NUM_FMT = [['number', 'Tall'], ['pct', 'Prosent'], ['kr', 'Kroner'], ['bar', 'Fremdriftsstolpe (0–100)']];

const rid = () => Math.random().toString(36).slice(2, 9);
const isoToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const addDays = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const fmtDate = iso => iso ? new Date(iso + 'T12:00').toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: iso.slice(0, 4) === String(new Date().getFullYear()) ? undefined : 'numeric' }) : '';

// ---------- Standardoppsett ----------
export const newSchema = (type = 'table') => ({
  props: [
    { id: 'status', name: 'Status', type: 'select', options: [{ name: 'Ikke startet', color: 'gray' }, { name: 'Pågår', color: 'blue' }, { name: 'Ferdig', color: 'green' }] },
    { id: 'dato', name: 'Dato', type: 'date' }
  ],
  views: [newView(type)]
});
export const newView = (type = 'table', name) => ({ id: 'v' + rid(), name: name || VIEW_TYPES.find(v => v[0] === type)?.[1] || 'Tabell', type, filters: [], sorts: [], group: null, hidden: [] });

// ---------- Verdier ----------
export const dbRows = (pages, dbId) => Object.entries(pages).filter(([, p]) => p.rowOf === dbId && !p.trashed)
  .sort((a, b) => (a[1].order ?? a[1].created ?? 0) - (b[1].order ?? b[1].created ?? 0));
export const schemaOf = (pages, dbId) => pages[dbId]?.schema || { props: [], views: [] };
export const statusProp = schema => (schema.props || []).find(p => p.type === 'select' && /^status$/i.test(p.name)) || (schema.props || []).find(p => p.type === 'select');
export const dateProp = schema => (schema.props || []).find(p => p.type === 'date');

export function rollupOf(pages, row, prop, schema) {
  const rel = schema.props.find(x => x.id === prop.rel);
  if (!rel || rel.type !== 'relation') return { kind: 'none' };
  const ids = (row.vals?.[rel.id] || []).filter(id => pages[id] && !pages[id].trashed);
  const tprop = schemaOf(pages, rel.db).props.find(x => x.id === prop.target);
  const raw = ids.map(id => prop.target === 'title' ? pages[id].title : pages[id].vals?.[prop.target]);
  const nums = raw.map(Number).filter(n => !isNaN(n) && n !== null);
  switch (prop.fn) {
    case 'sum': return { kind: 'num', n: nums.reduce((a, b) => a + b, 0) };
    case 'avg': return { kind: 'num', n: nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length * 10) / 10 : 0 };
    case 'min': return { kind: 'num', n: nums.length ? Math.min(...nums) : 0 };
    case 'max': return { kind: 'num', n: nums.length ? Math.max(...nums) : 0 };
    case 'pct': { const ok = raw.filter(v => tprop?.type === 'check' ? !!v : prop.eq ? v === prop.eq || (Array.isArray(v) && v.includes(prop.eq)) : v != null && v !== '' && v !== false).length;
      return { kind: 'pct', n: ids.length ? Math.round(ok / ids.length * 100) : 0 }; }
    case 'show': return { kind: 'rows', ids };
    default: return { kind: 'num', n: ids.length };
  }
}
// Verdien som brukes til filter, sortering og søk
export function valueOf(pages, rowId, row, prop, schema) {
  if (prop.id === 'title') return row.title || '';
  if (prop.type === 'rollup') { const r = rollupOf(pages, row, prop, schema); return r.kind === 'rows' ? r.ids.length : r.n ?? 0; }
  if (prop.type === 'created') return row.created ? new Date(row.created).toISOString().slice(0, 10) : '';
  return row.vals?.[prop.id];
}
const textOf = (pages, v, prop) => v == null ? '' : prop.type === 'relation' ? (v || []).map(id => pages[id]?.title || '').join(' ') : Array.isArray(v) ? v.join(' ') : String(v);
const empty = v => v == null || v === '' || (Array.isArray(v) && !v.length);

export const OPS = {
  text: [['contains', 'inneholder'], ['is', 'er'], ['empty', 'er tom'], ['notempty', 'er ikke tom']],
  number: [['eq', '='], ['gt', '>'], ['lt', '<'], ['empty', 'er tom'], ['notempty', 'er ikke tom']],
  select: [['is', 'er'], ['isnot', 'er ikke'], ['empty', 'er tom'], ['notempty', 'er ikke tom']],
  multi: [['has', 'inneholder'], ['hasnot', 'inneholder ikke'], ['empty', 'er tom'], ['notempty', 'er ikke tom']],
  date: [['is', 'er'], ['before', 'før'], ['after', 'etter'], ['past', 'har passert'], ['future', 'i dag eller senere'], ['empty', 'er tom'], ['notempty', 'er ikke tom']],
  check: [['checked', 'er avkrysset'], ['unchecked', 'er ikke avkrysset']]
};
const opsFor = t => OPS[{ url: 'text', person: 'multi', relation: 'multi', rollup: 'number', created: 'date' }[t] || t] || OPS.text;
const noValue = op => ['empty', 'notempty', 'checked', 'unchecked', 'past', 'future'].includes(op);

export function passes(pages, rowId, row, f, schema) {
  const prop = f.prop === 'title' ? { id: 'title', type: 'text' } : schema.props.find(p => p.id === f.prop);
  if (!prop) return true;
  const v = valueOf(pages, rowId, row, prop, schema), x = f.val ?? '';
  switch (f.op) {
    case 'empty': return empty(v);
    case 'notempty': return !empty(v);
    case 'contains': return textOf(pages, v, prop).toLowerCase().includes(String(x).toLowerCase());
    case 'is': return prop.type === 'date' || prop.type === 'created' ? v === x : String(v ?? '').toLowerCase() === String(x).toLowerCase();
    case 'isnot': return String(v ?? '') !== String(x);
    case 'has': return (v || []).includes(x);
    case 'hasnot': return !(v || []).includes(x);
    case 'eq': return Number(v) === Number(x);
    case 'gt': return Number(v) > Number(x);
    case 'lt': return Number(v) < Number(x);
    case 'before': return !!v && v < x;
    case 'after': return !!v && v > x;
    case 'past': return !!v && v < isoToday();
    case 'future': return !!v && v >= isoToday();
    case 'checked': return !!v;
    case 'unchecked': return !v;
    default: return true;
  }
}
const sortKey = (pages, rowId, row, prop, schema) => {
  const v = valueOf(pages, rowId, row, prop, schema);
  if (prop.type === 'select') { const i = (prop.options || []).findIndex(o => o.name === v); return i < 0 ? 1e9 : i; }
  if (['number', 'rollup'].includes(prop.type)) return v == null || v === '' ? -Infinity : Number(v);
  if (prop.type === 'check') return v ? 1 : 0;
  return textOf(pages, v, prop).toLowerCase();
};
export function applyView(pages, rows, view, schema, q) {
  let out = rows.filter(([id, r]) => (view.filters || []).every(f => passes(pages, id, r, f, schema)));
  const ql = (q || '').trim().toLowerCase();
  if (ql) out = out.filter(([id, r]) => [r.title, ...schema.props.map(p => textOf(pages, valueOf(pages, id, r, p, schema), p))].join(' ').toLowerCase().includes(ql));
  for (const s of [...(view.sorts || [])].reverse()) {
    const prop = s.prop === 'title' ? { id: 'title', type: 'text' } : schema.props.find(p => p.id === s.prop); if (!prop) continue;
    out = [...out].sort((a, b) => { const x = sortKey(pages, a[0], a[1], prop, schema), y = sortKey(pages, b[0], b[1], prop, schema); return (x < y ? -1 : x > y ? 1 : 0) * (s.dir === 'desc' ? -1 : 1); });
  }
  return out;
}
// Grupper: [{ key, label, color, rows }]
export function groupRows(pages, rows, prop, people = {}) {
  if (!prop) return [{ key: '', label: '', rows }];
  if (prop.type === 'check') return [['true', 'Avkrysset'], ['', 'Ikke avkrysset']].map(([k, l]) => ({ key: k, label: l, rows: rows.filter(([, r]) => !!r.vals?.[prop.id] === !!k) }));
  const keys = prop.type === 'select' || prop.type === 'multi' ? (prop.options || []).map(o => [o.name, o.name, o.color])
    : [...new Set(rows.flatMap(([, r]) => [].concat(r.vals?.[prop.id] || [])))].map(k => [k, prop.type === 'person' ? people[k]?.name || k : prop.type === 'relation' ? pages[k]?.title || 'Uten tittel' : k, 'gray']);
  const has = (r, k) => { const v = r.vals?.[prop.id]; return Array.isArray(v) ? v.includes(k) : v === k; };
  return [{ key: '', label: `Ingen ${prop.name.toLowerCase()}`, color: 'gray', rows: rows.filter(([, r]) => empty(r.vals?.[prop.id])) },
    ...keys.map(([k, l, c]) => ({ key: k, label: l, color: c, rows: rows.filter(([, r]) => has(r, k)) }))];
}

// ---------- Små byggeklosser ----------
const menuBg = { background: 'var(--menu)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', borderRadius: 12, boxShadow: '0 14px 36px rgba(0,0,0,.45), 0 0 0 1px var(--line2)' };
export function Pop({ at, onClose, width = 250, children, align = 'left' }) {
  useEffect(() => { const f = e => e.key === 'Escape' && onClose(); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [onClose]);
  if (!at) return null;
  // H: det som er synlig over tastaturet (mobil); innerHeight tar ikke med tastaturet på iOS
  const W = Math.min(width, window.innerWidth - 16), H = Math.min(window.innerHeight, visibleHeight());
  const left = Math.max(8, Math.min(align === 'right' ? at.right - W : at.left, window.innerWidth - W - 8));
  const below = at.bottom + 340 < H || at.top < 340;
  return <><div data-pop onMouseDown={e => { e.preventDefault(); onClose(); }} style={{ position: 'fixed', inset: 0, zIndex: 70 }} />
    <div className={below ? 'anim-pop' : 'anim-pop-opp'} onClick={e => e.stopPropagation()} style={{ position: 'fixed', zIndex: 71, left, width: W, ...(below ? { top: at.bottom + 4, maxHeight: H - at.bottom - 16 } : { bottom: window.innerHeight - at.top + 4, maxHeight: at.top - 16 }), overflow: 'auto', overscrollBehavior: 'contain', padding: 6, boxSizing: 'border-box', ...menuBg,
      // Menyen vokser ut fra knappen den kom fra
      transformOrigin: `${Math.max(0, Math.min(W, (at.left + at.right) / 2 - left))}px ${below ? 'top' : 'bottom'}` }}>{children}</div></>;
}
export const Pill = ({ name, color = 'gray', onX }) => <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13, lineHeight: '20px', padding: '0 7px', borderRadius: 5, background: C[color]?.bg || C.gray.bg, color: C[color]?.fg || C.gray.fg, whiteSpace: 'nowrap', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}{onX && <span onClick={e => { e.stopPropagation(); onX(); }} style={{ cursor: 'pointer', opacity: .7 }}>×</span>}</span>;
export const Bar = ({ pct }) => <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, width: '100%', minWidth: 90 }}>
  <span style={{ fontSize: 13, color: 'var(--text3)', fontFamily: 'var(--mono)', width: 40, flex: 'none' }}>{Math.round(pct)} %</span>
  <span style={{ flex: 1, height: 5, borderRadius: 3, background: 'var(--s6)', overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: `${Math.max(0, Math.min(100, pct))}%`, background: pct >= 100 ? 'var(--green-fg)' : 'var(--accent)', borderRadius: 3 }} /></span></span>;
const Item = ({ children, onClick, active, danger, right, style }) => <div className="press" onMouseDown={e => e.preventDefault()} onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '6px 8px', borderRadius: 7, cursor: 'pointer', fontSize: 14, color: danger ? 'var(--red-fg)' : 'var(--text)', background: active ? 'var(--s4)' : 'transparent', ...style }}>{children}{right && <span style={{ marginLeft: 'auto', color: 'var(--muted)', fontSize: 12.5 }}>{right}</span>}</div>;
const Sec = ({ children }) => <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--muted)', padding: '8px 8px 3px', textTransform: 'uppercase', letterSpacing: '.04em' }}>{children}</div>;
const fld = { height: 30, borderRadius: 7, border: 0, background: 'var(--s0)', color: 'var(--text)', padding: '0 9px', font: 'inherit', fontSize: 13.5, boxSizing: 'border-box', minWidth: 0 };
const typeIcon = t => PROP_TYPES.find(x => x[0] === t)?.[2] || 'Aa';
const rect = e => e.currentTarget.getBoundingClientRect();

// Liste med valg (velg, flervalg, person, relasjon) med søk og «lag ny»
function ChoicePop({ at, onClose, items, selected = [], multi, onToggle, onCreate, placeholder = 'Søk eller lag ny …' }) {
  const [q, setQ] = useState('');
  const ql = q.trim().toLowerCase(), list = items.filter(i => !ql || i.label.toLowerCase().includes(ql));
  const exact = items.some(i => i.label.toLowerCase() === ql);
  return <Pop at={at} onClose={onClose} width={260}>
    <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={onCreate ? placeholder : 'Søk …'} style={{ ...fld, width: '100%', marginBottom: 4 }}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (list[0] && (exact || !onCreate || !ql)) { onToggle(list[0].key); if (!multi) onClose(); } else if (onCreate && ql) { onCreate(q.trim()); setQ(''); if (!multi) onClose(); } } }} />
    {multi && selected.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, padding: '4px 4px 6px' }}>{selected.map(k => { const it = items.find(i => i.key === k); return it ? <Pill key={k} name={it.label} color={it.color} onX={() => onToggle(k)} /> : null; })}</div>}
    {list.map(i => <Item key={i.key} onClick={() => { onToggle(i.key); if (!multi) onClose(); }} right={selected.includes(i.key) ? '✓' : ''}>{i.icon}{i.color ? <Pill name={i.label} color={i.color} /> : <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.label}</span>}</Item>)}
    {onCreate && ql && !exact && <Item onClick={() => { onCreate(q.trim()); setQ(''); if (!multi) onClose(); }}>Lag <Pill name={q.trim()} /></Item>}
    {!list.length && !(onCreate && ql) && <div style={{ fontSize: 13, color: 'var(--muted)', padding: 8 }}>Ingen treff</div>}
    {!multi && selected.length > 0 && <Item onClick={() => { onToggle(null); onClose(); }} style={{ color: 'var(--muted)' }}>Fjern verdien</Item>}
  </Pop>;
}

// ---------- Én verdi: visning og redigering ----------
export function Cell({ prop, rowId, row, ctx, compact }) {
  const { pages, people, setVals, schema, locked, addOption, open } = ctx;
  const [at, setAt] = useState(null);
  const v = row.vals?.[prop.id];
  const set = val => setVals(rowId, { [prop.id]: val });
  const ro = locked;
  const inputSt = { border: 0, background: 'transparent', color: 'var(--text)', font: 'inherit', fontSize: 14, width: '100%', outline: 'none', padding: 0, minWidth: 0 };
  switch (prop.type) {
    case 'text': return <input readOnly={ro} value={v || ''} onChange={e => set(e.target.value)} placeholder={compact ? '' : 'Tom'} style={inputSt} />;
    case 'url': return <span style={{ display: 'flex', gap: 6, alignItems: 'center', width: '100%' }}><input readOnly={ro} value={v || ''} onChange={e => set(e.target.value)} placeholder={compact ? '' : 'https://…'} style={{ ...inputSt, color: 'var(--accent-fg)' }} />
      {v && /^https?:/.test(v) && <a href={v} target="_blank" rel="noreferrer" style={{ textDecoration: 'none', fontSize: 13 }}>↗</a>}</span>;
    case 'number': return prop.fmt === 'bar' && ro ? <Bar pct={+v || 0} />
      : <span style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
        <input readOnly={ro} type="number" value={v ?? ''} onChange={e => set(e.target.value === '' ? null : +e.target.value)} placeholder={compact ? '' : 'Tom'} style={{ ...inputSt, width: prop.fmt === 'bar' ? 46 : '100%', fontFamily: 'var(--mono)', fontSize: 13.5 }} />
        {prop.fmt === 'pct' && <span style={{ color: 'var(--muted)' }}>%</span>}{prop.fmt === 'kr' && <span style={{ color: 'var(--muted)' }}>kr</span>}
        {prop.fmt === 'bar' && <span style={{ flex: 1, height: 5, borderRadius: 3, background: 'var(--s6)', overflow: 'hidden', minWidth: 40 }}><span style={{ display: 'block', height: '100%', width: `${Math.max(0, Math.min(100, +v || 0))}%`, background: 'var(--accent)' }} /></span>}</span>;
    // Norsk dato uansett språket i nettleseren: teksten er vår, og datovelgeren ligger usynlig over den.
    case 'date': return <label style={{ position: 'relative', display: 'flex', alignItems: 'center', width: '100%', minHeight: 20, fontSize: 13.5, cursor: ro ? 'default' : 'pointer' }}>
      <span style={{ color: v ? 'var(--text)' : 'var(--faint)' }}>{v ? fmtDate(v) : (compact ? '' : 'Tom')}</span>
      {!ro && <input type="date" value={v || ''} onChange={e => set(e.target.value || null)} onClick={e => { try { e.currentTarget.showPicker(); } catch { /* eldre nettlesere */ } }}
        aria-label={prop.name} style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', cursor: 'pointer', colorScheme: 'dark' }} />}</label>;
    case 'check': return <span onClick={() => !ro && set(!v)} role="checkbox" aria-checked={!!v} style={{ width: 17, height: 17, borderRadius: 4, border: `1.5px solid ${v ? 'var(--accent)' : 'var(--faint)'}`, background: v ? 'var(--accent)' : 'transparent', display: 'grid', placeItems: 'center', fontSize: 12, color: 'var(--on-accent)', cursor: ro ? 'default' : 'pointer' }}>{v ? '✓' : ''}</span>;
    case 'created': return <span style={{ fontSize: 13.5, color: 'var(--muted)' }}>{row.created ? new Date(row.created).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}</span>;
    case 'rollup': { const r = rollupOf(pages, row, prop, schema);
      if (r.kind === 'pct') return <Bar pct={r.n} />;
      if (r.kind === 'rows') return <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>{r.ids.map(id => <span key={id} style={relChip}>{pages[id].title || 'Uten tittel'}</span>)}</span>;
      if (r.kind === 'none') return <span style={{ fontSize: 12.5, color: 'var(--faint)' }}>Velg en relasjon</span>;
      return <span style={{ fontFamily: 'var(--mono)', fontSize: 13.5 }}>{r.n}</span>; }
    default: break;
  }
  // Valg-typer: klikk åpner en liste
  let items = [], selected = [], multi = false, onCreate, display;
  if (prop.type === 'select' || prop.type === 'multi') {
    multi = prop.type === 'multi';
    items = (prop.options || []).map(o => ({ key: o.name, label: o.name, color: o.color || 'gray' }));
    selected = multi ? (v || []) : v ? [v] : [];
    onCreate = name => { addOption(prop.id, name); set(multi ? [...(v || []), name] : name); };
    display = selected.map(k => <Pill key={k} name={k} color={(prop.options || []).find(o => o.name === k)?.color} />);
  } else if (prop.type === 'person') {
    multi = true;
    items = Object.values(people).map(p => ({ key: p.email.toLowerCase(), label: p.name ? `${p.name} · ${p.email}` : p.email, icon: <PersonAvatar email={p.email} size={20} bg="var(--menu)" /> }));
    selected = v || [];
    onCreate = name => /@/.test(name) && set([...(v || []), name.toLowerCase()]);
    display = selected.map(k => <span key={k} style={{ display: 'inline-flex', gap: 5, alignItems: 'center', fontSize: 13.5 }}><PersonAvatar email={k} size={20} bg="var(--bg)" />{people[k]?.name || k.split('@')[0]}</span>);
  } else if (prop.type === 'relation') {
    multi = true;
    const target = pages[prop.db];
    items = dbRows(pages, prop.db).map(([id, p]) => ({ key: id, label: p.title || 'Uten tittel' }));
    selected = (v || []).filter(id => pages[id] && !pages[id].trashed);
    onCreate = name => { const id = ctx.addRow(prop.db, {}, name); if (id) set([...(v || []), id]); };
    display = selected.map(id => <span key={id} onClick={e => { e.stopPropagation(); open(id); }} title={`Åpne (${target?.title || 'database'})`} style={{ ...relChip, cursor: 'pointer' }}>↗ {pages[id].title || 'Uten tittel'}</span>);
    if (!target) return <span style={{ fontSize: 12.5, color: 'var(--faint)' }}>Velg en database</span>;
  }
  const toggle = k => { if (k === null) return set(multi ? [] : null); if (!multi) return set(k); set(selected.includes(k) ? selected.filter(x => x !== k) : [...selected, k]); };
  return <>
    <span onClick={e => !ro && setAt(rect(e))} style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', minHeight: 22, width: '100%', cursor: ro ? 'default' : 'pointer' }}>
      {display?.length ? display : !compact && <span style={{ color: 'var(--faint)', fontSize: 13.5 }}>Tom</span>}</span>
    {at && <ChoicePop at={at} onClose={() => setAt(null)} items={items} selected={selected} multi={multi} onToggle={toggle} onCreate={onCreate} placeholder={prop.type === 'person' ? 'Søk, eller skriv en e-post' : undefined} />}
  </>;
}
const relChip = { display: 'inline-flex', gap: 4, alignItems: 'center', fontSize: 13, padding: '0 6px', lineHeight: '20px', borderRadius: 5, background: 'var(--s4)', color: 'var(--text2)', textDecoration: 'underline', textDecorationColor: 'var(--s7)', textUnderlineOffset: 3, whiteSpace: 'nowrap' };

// ---------- Egenskapsoppsett ----------
export function PropConfig({ prop, schema, pages, dbId, ops, onDone, view, setView }) {
  const upd = patch => ops.setSchema(dbId, s => ({ ...s, props: s.props.map(p => p.id === prop.id ? { ...p, ...patch } : p) }));
  const dbs = Object.entries(pages).filter(([, p]) => p.db && p.schema && !p.trashed && !p.shared);
  const rels = schema.props.filter(p => p.type === 'relation');
  const relTarget = rels.find(p => p.id === prop.rel);
  const tprops = relTarget ? [{ id: 'title', name: 'Navn', type: 'text' }, ...schemaOf(pages, relTarget.db).props] : [];
  const tprop = tprops.find(p => p.id === prop.target);
  const setType = type => {
    const patch = { type };
    if ((type === 'select' || type === 'multi') && !prop.options) patch.options = [];
    if (type === 'rollup') { patch.fn = 'count'; patch.rel = rels[0]?.id; }
    upd(patch);
  };
  const makeRelation = (target, twoWay) => {
    const pair = twoWay ? 'p' + rid() : undefined;
    ops.setSchema(dbId, s => ({ ...s, props: s.props.map(p => p.id === prop.id ? { ...p, type: 'relation', db: target, pair } : p) }));
    if (twoWay) ops.setSchema(target, s => ({ ...s, props: [...(s.props || []), { id: pair, name: pages[dbId]?.title || 'Relasjon', type: 'relation', db: dbId, pair: prop.id }] }));
  };
  return <div>
    <input autoFocus={!prop.name} value={prop.name} onChange={e => upd({ name: e.target.value })} placeholder="Navn på egenskapen" style={{ ...fld, width: '100%', marginBottom: 6 }} />
    <Sec>Type</Sec>
    <select value={prop.type} onChange={e => setType(e.target.value)} style={{ ...fld, width: '100%' }}>{PROP_TYPES.map(([k, l, ic]) => <option key={k} value={k}>{ic}  {l}</option>)}</select>
    {(prop.type === 'select' || prop.type === 'multi') && <>
      <Sec>Valg</Sec>
      {(prop.options || []).map((o, i) => <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '3px 2px' }}>
        <input value={o.name} onChange={e => upd({ options: prop.options.map((x, j) => j === i ? { ...x, name: e.target.value } : x) })} style={{ ...fld, flex: 1, height: 26 }} />
        <span style={{ display: 'flex', gap: 3 }}>{OPT_COLORS.map(c => <span key={c} title={COLOR_NAME[c]} onClick={() => upd({ options: prop.options.map((x, j) => j === i ? { ...x, color: c } : x) })} style={{ width: 14, height: 14, borderRadius: 4, background: C[c].bg, boxShadow: (o.color || 'gray') === c ? `0 0 0 1.5px ${C[c].fg}` : 'none', cursor: 'pointer' }} />)}</span>
        <span onClick={() => upd({ options: prop.options.filter((_, j) => j !== i) })} style={{ cursor: 'pointer', color: 'var(--faint)' }}>×</span></div>)}
      <Item onClick={() => upd({ options: [...(prop.options || []), { name: 'Nytt valg ' + ((prop.options || []).length + 1), color: OPT_COLORS[(prop.options || []).length % 6] }] })} style={{ color: 'var(--muted)' }}>＋ Legg til et valg</Item>
    </>}
    {prop.type === 'number' && <><Sec>Format</Sec><select value={prop.fmt || 'number'} onChange={e => upd({ fmt: e.target.value })} style={{ ...fld, width: '100%' }}>{NUM_FMT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></>}
    {prop.type === 'relation' && <>
      <Sec>Kobler til</Sec>
      {prop.db && pages[prop.db] ? <div style={{ fontSize: 13.5, padding: '2px 8px 6px' }}>{pages[prop.db].title || 'Uten tittel'}{prop.pair ? ' · vises i begge databasene' : ''}</div>
        : <RelationPick dbs={dbs} onPick={makeRelation} />}
    </>}
    {prop.type === 'rollup' && <>
      <Sec>Relasjon</Sec>
      {!rels.length ? <div style={{ fontSize: 13, color: 'var(--muted)', padding: '2px 8px' }}>Lag en relasjon først.</div>
        : <select value={prop.rel || ''} onChange={e => upd({ rel: e.target.value, target: undefined })} style={{ ...fld, width: '100%' }}>{rels.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select>}
      {relTarget && <><Sec>Egenskap</Sec><select value={prop.target || ''} onChange={e => upd({ target: e.target.value || undefined })} style={{ ...fld, width: '100%' }}><option value="">(bare radene)</option>{tprops.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></>}
      <Sec>Beregn</Sec><select value={prop.fn || 'count'} onChange={e => upd({ fn: e.target.value })} style={{ ...fld, width: '100%' }}>{ROLLUP_FN.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      {prop.fn === 'pct' && tprop?.type !== 'check' && <><Sec>Telles når verdien er</Sec>
        {tprop?.options ? <select value={prop.eq || ''} onChange={e => upd({ eq: e.target.value })} style={{ ...fld, width: '100%' }}><option value="">(ikke tom)</option>{tprop.options.map(o => <option key={o.name}>{o.name}</option>)}</select>
          : <input value={prop.eq || ''} onChange={e => upd({ eq: e.target.value })} placeholder="(ikke tom)" style={{ ...fld, width: '100%' }} />}</>}
    </>}
    <div style={{ height: 1, background: 'var(--line2)', margin: '8px 2px' }} />
    {setView && <>
      <Item onClick={() => { setView(v => ({ ...v, sorts: [{ prop: prop.id, dir: 'asc' }] })); onDone(); }}>↑ Sorter stigende</Item>
      <Item onClick={() => { setView(v => ({ ...v, sorts: [{ prop: prop.id, dir: 'desc' }] })); onDone(); }}>↓ Sorter synkende</Item>
      <Item onClick={() => { setView(v => ({ ...v, filters: [...(v.filters || []), { prop: prop.id, op: opsFor(prop.type)[0][0], val: '' }] })); onDone(); }}>⧩ Filtrer på denne</Item>
      <Item onClick={() => { setView(v => ({ ...v, hidden: [...(v.hidden || []), prop.id] })); onDone(); }}>◌ Skjul i visningen</Item>
    </>}
    <Item onClick={() => ops.setSchema(dbId, s => { const i = s.props.findIndex(p => p.id === prop.id), c = { ...prop, id: 'p' + rid(), name: prop.name + ' (kopi)', pair: undefined }; const props = [...s.props]; props.splice(i + 1, 0, c); return { ...s, props }; })}>⧉ Dupliser egenskapen</Item>
    <Item danger onClick={() => { if (!confirm(`Slette egenskapen «${prop.name}»? Verdiene forsvinner fra alle radene.`)) return;
      ops.setSchema(dbId, s => ({ ...s, props: s.props.filter(p => p.id !== prop.id), views: (s.views || []).map(v => ({ ...v, filters: (v.filters || []).filter(f => f.prop !== prop.id), sorts: (v.sorts || []).filter(f => f.prop !== prop.id), group: v.group === prop.id ? null : v.group })) }));
      if (prop.pair && prop.db) ops.setSchema(prop.db, s => ({ ...s, props: (s.props || []).map(p => p.id === prop.pair ? { ...p, pair: undefined } : p) }));
      onDone(); }}>🗑 Slett egenskapen</Item>
  </div>;
}
function RelationPick({ dbs, onPick }) {
  const [t, setT] = useState(dbs[0]?.[0] || ''), [two, setTwo] = useState(true);
  if (!dbs.length) return <div style={{ fontSize: 13, color: 'var(--muted)', padding: 8 }}>Ingen databaser å koble til.</div>;
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '0 2px' }}>
    <select value={t} onChange={e => setT(e.target.value)} style={{ ...fld, width: '100%' }}>{dbs.map(([id, p]) => <option key={id} value={id}>{p.title || 'Uten tittel'}</option>)}</select>
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}><input type="checkbox" checked={two} onChange={e => setTwo(e.target.checked)} />Vis også i den andre databasen</label>
    <button onClick={() => onPick(t, two)} style={{ ...fld, background: 'var(--text)', color: 'var(--bg)', fontWeight: 600, cursor: 'pointer' }}>Koble til</button></div>;
}

// ---------- Visningsinnstillinger ----------
function ViewSettings({ at, onClose, view, setView, schema, pages, dbId, ops, removeView, dupView, inline }) {
  const [editProp, setEditProp] = useState(null);
  const all = [{ id: 'title', name: 'Navn', type: 'text' }, ...schema.props];
  const hidden = view.hidden || [];
  const prop = schema.props.find(p => p.id === editProp);
  const groupable = schema.props.filter(p => ['select', 'multi', 'check', 'person', 'relation'].includes(p.type));
  const dates = schema.props.filter(p => p.type === 'date' || p.type === 'created');
  return <Pop at={at} onClose={onClose} width={330} align="right">
    {prop ? <><Item onClick={() => setEditProp(null)} style={{ color: 'var(--muted)' }}>‹ Tilbake</Item><PropConfig prop={prop} schema={schema} pages={pages} dbId={dbId} ops={ops} onDone={() => setEditProp(null)} /></> : <>
      <div style={{ display: 'flex', gap: 6, padding: 2, marginBottom: 4 }}><input value={view.name} onChange={e => setView(v => ({ ...v, name: e.target.value }))} placeholder="Navn på visningen" style={{ ...fld, flex: 1 }} /></div>
      <Sec>Oppsett</Sec>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 4, padding: '0 2px' }}>{VIEW_TYPES.map(([k, l, ic]) => <div key={k} onClick={() => setView(v => ({ ...v, type: k }))} style={{ padding: '7px 2px', borderRadius: 8, textAlign: 'center', cursor: 'pointer', fontSize: 11.5, background: view.type === k ? 'var(--accent-bg)' : 'var(--s3)', color: view.type === k ? 'var(--accent-fg)' : 'var(--text3)', boxShadow: view.type === k ? 'inset 0 0 0 1px var(--accent)' : 'none' }}><div style={{ fontSize: 14, marginBottom: 2 }}>{ic}</div>{l}</div>)}</div>
      {['calendar', 'timeline'].includes(view.type) && <><Sec>Datoen kommer fra</Sec>
        <select value={view.dateProp || dates[0]?.id || ''} onChange={e => setView(v => ({ ...v, dateProp: e.target.value }))} style={{ ...fld, width: '100%' }}>{dates.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        {view.type === 'timeline' && <select value={view.endProp || ''} onChange={e => setView(v => ({ ...v, endProp: e.target.value || undefined }))} style={{ ...fld, width: '100%', marginTop: 4 }}><option value="">Slutt: samme dag</option>{dates.map(p => <option key={p.id} value={p.id}>Slutt: {p.name}</option>)}</select>}
        <Sec>Skjold Kalender</Sec>
        <Item onClick={() => ops.setSchema(dbId, s => ({ ...s, skjoldKalender: s.skjoldKalender === false }))} right={schema.skjoldKalender === false ? 'av' : 'på'}>Vis datoene i Skjold Kalender</Item>
        {view.type === 'calendar' && <Item onClick={() => setView(v => ({ ...v, visSkjold: !v.visSkjold }))} right={view.visSkjold ? 'på' : 'av'}>Vis hendelser fra Skjold Kalender her</Item>}</>}
      {view.type === 'gallery' && <><Sec>Kortforside</Sec><select value={view.cover || 'icon'} onChange={e => setView(v => ({ ...v, cover: e.target.value }))} style={{ ...fld, width: '100%' }}><option value="icon">Ikon og forsidebilde</option><option value="none">Ingen</option></select></>}
      <Sec>Egenskaper som vises · {all.length - hidden.length}/{all.length}</Sec>
      {all.map(p => <Item key={p.id} onClick={() => p.id !== 'title' && setView(v => ({ ...v, hidden: hidden.includes(p.id) ? hidden.filter(x => x !== p.id) : [...hidden, p.id] }))} right={p.id === 'title' ? 'alltid' : hidden.includes(p.id) ? 'skjult' : '👁'}>
        <span style={{ width: 18, color: 'var(--muted)', fontSize: 12, textAlign: 'center' }}>{typeIcon(p.type)}</span>{p.name}</Item>)}
      <Sec>Filter</Sec>
      <FilterRows view={view} setView={setView} schema={schema} pages={pages} />
      <Sec>Sortering</Sec>
      {(view.sorts || []).map((s, i) => <div key={i} style={{ display: 'flex', gap: 4, padding: '2px' }}>
        <select value={s.prop} onChange={e => setView(v => ({ ...v, sorts: v.sorts.map((x, j) => j === i ? { ...x, prop: e.target.value } : x) }))} style={{ ...fld, flex: 1 }}>{all.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <select value={s.dir} onChange={e => setView(v => ({ ...v, sorts: v.sorts.map((x, j) => j === i ? { ...x, dir: e.target.value } : x) }))} style={fld}><option value="asc">Stigende</option><option value="desc">Synkende</option></select>
        <span onClick={() => setView(v => ({ ...v, sorts: v.sorts.filter((_, j) => j !== i) }))} style={{ cursor: 'pointer', color: 'var(--faint)', padding: '5px 4px' }}>×</span></div>)}
      <Item onClick={() => setView(v => ({ ...v, sorts: [...(v.sorts || []), { prop: 'title', dir: 'asc' }] }))} style={{ color: 'var(--muted)' }}>＋ Legg til sortering</Item>
      {['table', 'board', 'list', 'gallery', 'chart'].includes(view.type) && <><Sec>{view.type === 'chart' ? 'Tell etter' : 'Grupper etter'}</Sec>
        <select value={view.group || ''} onChange={e => setView(v => ({ ...v, group: e.target.value || null }))} style={{ ...fld, width: '100%' }}><option value="">{view.type === 'board' || view.type === 'chart' ? 'Første valg-egenskap' : 'Ingen gruppering'}</option>{groupable.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></>}
      <Item onClick={() => { navigator.clipboard?.writeText(location.href.split('#')[0] + `#page=${dbId}&view=${view.id}`); ops.toast('Lenke til visningen er kopiert'); }}>🔗 Kopier lenke til visningen</Item>
      <Item onClick={dupView}>⧉ Dupliser visningen</Item>
      <Item danger onClick={removeView}>🗑 Slett visningen</Item>
      <div style={{ height: 1, background: 'var(--line2)', margin: '6px 2px' }} />
      <Sec>Datakilde · {pages[dbId]?.title || 'Uten tittel'}</Sec>
      {schema.props.map(p => <Item key={p.id} onClick={() => setEditProp(p.id)} right="›"><span style={{ width: 18, color: 'var(--muted)', fontSize: 12, textAlign: 'center' }}>{typeIcon(p.type)}</span>{p.name}</Item>)}
      <Item onClick={() => { const id = 'p' + rid(); ops.setSchema(dbId, s => ({ ...s, props: [...s.props, { id, name: '', type: 'text' }] })); setEditProp(id); }} style={{ color: 'var(--muted)' }}>＋ Ny egenskap</Item>
      {!inline && <Item onClick={() => { onClose(); ops.automations(dbId); }}>⚡ Automatiseringer</Item>}
      {schema.props.some(p => p.ai) && <Item onClick={() => { onClose(); ops.autofill(dbId); }}>✦ Fyll ut med AI</Item>}
      <Item onClick={() => ops.lockDb(dbId)} right={pages[dbId]?.locked ? 'på' : 'av'}>🔒 Lås databasen</Item>
      {inline && <Item onClick={() => { onClose(); ops.open(dbId); }}>↗ Åpne som helside</Item>}
    </>}
  </Pop>;
}
function FilterRows({ view, setView, schema, pages }) {
  const all = [{ id: 'title', name: 'Navn', type: 'text' }, ...schema.props];
  return <>{(view.filters || []).map((f, i) => { const p = all.find(x => x.id === f.prop) || all[0], ops = opsFor(p.type);
    const set = patch => setView(v => ({ ...v, filters: v.filters.map((x, j) => j === i ? { ...x, ...patch } : x) }));
    return <div key={i} style={{ display: 'flex', gap: 4, padding: 2, flexWrap: 'wrap' }}>
      <select value={f.prop} onChange={e => { const np = all.find(x => x.id === e.target.value); set({ prop: e.target.value, op: opsFor(np.type)[0][0], val: '' }); }} style={{ ...fld, flex: '1 1 90px' }}>{all.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      <select value={f.op} onChange={e => set({ op: e.target.value })} style={{ ...fld, flex: '1 1 80px' }}>{ops.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      {!noValue(f.op) && (p.options ? <select value={f.val} onChange={e => set({ val: e.target.value })} style={{ ...fld, flex: '1 1 90px' }}><option value="">Velg …</option>{p.options.map(o => <option key={o.name}>{o.name}</option>)}</select>
        : p.type === 'relation' ? <select value={f.val} onChange={e => set({ val: e.target.value })} style={{ ...fld, flex: '1 1 90px' }}><option value="">Velg …</option>{dbRows(pages, p.db).map(([id, r]) => <option key={id} value={id}>{r.title || 'Uten tittel'}</option>)}</select>
        : <input type={p.type === 'date' || p.type === 'created' ? 'date' : ['number', 'rollup'].includes(p.type) ? 'number' : 'text'} value={f.val} onChange={e => set({ val: e.target.value })} placeholder="Verdi" style={{ ...fld, flex: '1 1 90px' }} />)}
      <span onClick={() => setView(v => ({ ...v, filters: v.filters.filter((_, j) => j !== i) }))} style={{ cursor: 'pointer', color: 'var(--faint)', padding: '5px 4px' }}>×</span></div>; })}
    <Item onClick={() => setView(v => ({ ...v, filters: [...(v.filters || []), { prop: 'title', op: 'contains', val: '' }] }))} style={{ color: 'var(--muted)' }}>＋ Legg til filter</Item></>;
}

// ---------- Selve databasen ----------
// views/setViews: visningene (databasens egne, eller en innebygd blokks egne kopier)
export default function Database({ dbId, pages, people = {}, views, setViews, viewId, setViewId, ops, wide, inline, title }) {
  const db = pages[dbId];
  const schema = db?.schema || { props: [], views: [] };
  const list = views?.length ? views : [newView('table')];
  const view = list.find(v => v.id === viewId) || list[0];
  const setView = f => setViews(vs => { const cur = vs?.length ? vs : list; return cur.map(v => v.id === view.id ? f(v) : v); });
  const [q, setQ] = useState(null), [settings, setSettings] = useState(null), [viewMenu, setViewMenu] = useState(null), [focusRow, setFocusRow] = useState(null), [nyMeny, setNyMeny] = useState(null);
  const locked = !!db?.locked;
  if (!db || db.trashed) return <div style={{ padding: 14, borderRadius: 10, background: 'var(--s2)', color: 'var(--muted)', fontSize: 14 }}>Databasen finnes ikke lenger{db?.trashed ? ' (ligger i papirkurven)' : ''}.</div>;
  const rowsAll = dbRows(pages, dbId);
  const rows = applyView(pages, rowsAll, view, schema, q);
  const ctx = { pages, people, schema, locked, setVals: ops.setVals, addOption: (pid, name) => ops.setSchema(dbId, s => ({ ...s, props: s.props.map(p => p.id === pid ? { ...p, options: [...(p.options || []), { name, color: OPT_COLORS[(p.options || []).length % 6] }] } : p) })), open: ops.open, addRow: ops.addRow };
  // Ny rad får verdiene fra enkle filtre, så den blir synlig i visningen
  const defaults = () => Object.fromEntries((view.filters || []).filter(f => f.prop !== 'title' && ['is', 'has', 'checked'].includes(f.op)).map(f => { const p = schema.props.find(x => x.id === f.prop); return p ? [p.id, f.op === 'checked' ? true : p.type === 'multi' || p.type === 'relation' ? [f.val] : f.val] : null; }).filter(Boolean));
  const add = (extra = {}, t = '') => { const id = ops.addRow(dbId, { ...defaults(), ...extra }, t); setFocusRow(id); return id; };
  const shown = schema.props.filter(p => !(view.hidden || []).includes(p.id));
  const iconBtn = (label, ic, onClick, on) => <span title={label} aria-label={label} role="button" onClick={onClick} className="press" style={{ width: 28, height: 28, display: 'grid', placeItems: 'center', borderRadius: 7, cursor: 'pointer', color: on ? 'var(--accent-fg)' : 'var(--muted)', fontSize: 14 }}>{ic}</span>;
  const props = { pages, schema, rows, rowsAll, view, setView, ctx, ops, dbId, wide, add, shown, people, focusRow, locked };
  return <div className="db" style={{ margin: inline ? '10px 0 14px' : 0 }}>
    {inline && <div onClick={() => ops.open(dbId)} style={{ display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 19, fontWeight: 700, cursor: 'pointer', marginBottom: 4 }}>{title}</div>}
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, borderBottom: '1px solid var(--line2)', marginBottom: 8, flexWrap: 'wrap', paddingBottom: 4 }}>
      <div style={{ display: 'flex', gap: 2, flex: '1 1 auto', minWidth: 0, overflowX: 'auto' }}>
        {list.map(v => <span key={v.id} onClick={e => v.id === view.id ? setViewMenu(rect(e)) : setViewId(v.id)}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 12px', borderRadius: 999, cursor: 'pointer', fontSize: 13.5, fontWeight: 500, whiteSpace: 'nowrap', color: v.id === view.id ? 'var(--text)' : 'var(--muted)', background: v.id === view.id ? 'var(--s3)' : 'transparent' }}>
          <span style={{ fontSize: 12, color: v.id === view.id ? 'var(--accent-fg)' : 'var(--faint)' }}>{VIEW_TYPES.find(x => x[0] === v.type)?.[2]}</span>{v.name}</span>)}
        {!locked && <span title="Ny visning" onClick={e => setViewMenu({ ...rect(e).toJSON(), add: true })} style={{ padding: '5px 8px', cursor: 'pointer', color: 'var(--faint)' }}>＋</span>}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        {iconBtn('Filter', <Icon.filter />, e => setSettings(rect(e)), (view.filters || []).length > 0)}
        {iconBtn('Sortering', <Icon.sort />, e => setSettings(rect(e)), (view.sorts || []).length > 0)}
        {!inline && iconBtn('Automatiseringer', <Icon.bolt />, () => ops.automations(dbId))}
        {schema.props.some(p => p.ai) && iconBtn('Fyll ut med KI', <Icon.sparkle size={16} />, () => ops.autofill(dbId))}
        {q === null ? iconBtn('Søk', <Icon.search size={16} />, () => setQ('')) : <input autoFocus value={q} onChange={e => setQ(e.target.value)} onBlur={() => !q && setQ(null)} onKeyDown={e => e.key === 'Escape' && setQ(null)} placeholder="Søk …" style={{ ...fld, width: 130, height: 28 }} />}
        {inline ? iconBtn('Åpne som helside', <Icon.expand />, () => ops.open(dbId)) : wide && ops.fokus && iconBtn('Fokusvisning (skjul sidestolpen)', <Icon.expand />, () => ops.fokus())}
        {iconBtn('Visningsinnstillinger', <Icon.sliders size={16} />, e => setSettings(rect(e)))}
        {!locked && <span className="db-ny"><button onClick={() => add()}>Ny</button><button title="Flere måter å lage en ny side" aria-label="Flere valg for ny side" onClick={e => setNyMeny(rect(e))}><Icon.chevronDown size={12} /></button></span>}
      </div>
    </div>
    {((view.filters || []).length > 0 || (view.sorts || []).length > 0) && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
      {(view.sorts || []).map((s, i) => <span key={'s' + i} onClick={e => setSettings(rect(e))} style={chipSt}>{s.dir === 'desc' ? '↓' : '↑'} {s.prop === 'title' ? 'Navn' : schema.props.find(p => p.id === s.prop)?.name}</span>)}
      {(view.filters || []).map((f, i) => { const p = f.prop === 'title' ? { name: 'Navn', type: 'text' } : schema.props.find(x => x.id === f.prop); if (!p) return null;
        const l = opsFor(p.type).find(o => o[0] === f.op)?.[1] || f.op, val = p.type === 'relation' ? pages[f.val]?.title : f.val;
        return <span key={'f' + i} style={chipSt}><span onClick={e => setSettings(rect(e))}>{p.name}: {l}{!noValue(f.op) && val ? ' ' + val : ''}</span><span onClick={() => setView(v => ({ ...v, filters: v.filters.filter((_, j) => j !== i) }))} style={{ cursor: 'pointer', color: 'var(--faint)' }}>×</span></span>; })}
    </div>}
    {view.type === 'table' && <TableView {...props} />}
    {view.type === 'board' && <BoardView {...props} />}
    {view.type === 'list' && <ListView {...props} />}
    {view.type === 'gallery' && <GalleryView {...props} />}
    {view.type === 'calendar' && <CalendarView {...props} />}
    {view.type === 'timeline' && <TimelineView {...props} />}
    {view.type === 'chart' && <ChartView {...props} />}
    {view.type === 'form' && <FormView {...props} />}
    {nyMeny && <Pop at={nyMeny} onClose={() => setNyMeny(null)} width={220}>
      <Item onClick={() => { add(); setNyMeny(null); }}>＋ Ny side i visningen</Item>
      <Item onClick={() => { const id = add(); setNyMeny(null); ops.open(id); }}>↗ Ny side, og åpne den</Item>
      {!locked && <Item onClick={() => { setNyMeny(null); setViewMenu({ ...nyMeny.toJSON(), add: true }); }}>▦ Ny visning</Item>}
    </Pop>}
    {settings && <ViewSettings at={settings} onClose={() => setSettings(null)} view={view} setView={setView} schema={schema} pages={pages} dbId={dbId} ops={ops} inline={inline}
      dupView={() => { const nv = { ...view, id: 'v' + rid(), name: view.name + ' (kopi)' }; setViews(vs => [...(vs?.length ? vs : list), nv]); setViewId(nv.id); setSettings(null); }}
      removeView={() => { if (list.length < 2) return ops.toast('En database trenger minst én visning'); setViews(vs => (vs?.length ? vs : list).filter(v => v.id !== view.id)); setViewId(null); setSettings(null); }} />}
    {viewMenu && <Pop at={viewMenu} onClose={() => setViewMenu(null)} width={220}>
      {viewMenu.add ? <><Sec>Ny visning</Sec>{VIEW_TYPES.map(([k, l, ic]) => <Item key={k} onClick={() => { const nv = newView(k); setViews(vs => [...(vs?.length ? vs : list), nv]); setViewId(nv.id); setViewMenu(null); }}><span style={{ width: 20, textAlign: 'center', color: 'var(--muted)' }}>{ic}</span>{l}</Item>)}</>
        : <><input autoFocus value={view.name} onChange={e => setView(v => ({ ...v, name: e.target.value }))} onKeyDown={e => e.key === 'Enter' && setViewMenu(null)} style={{ ...fld, width: '100%', marginBottom: 4 }} />
          <Sec>Oppsett</Sec>{VIEW_TYPES.map(([k, l, ic]) => <Item key={k} active={view.type === k} onClick={() => setView(v => ({ ...v, type: k }))}><span style={{ width: 20, textAlign: 'center', color: 'var(--muted)' }}>{ic}</span>{l}</Item>)}
          <div style={{ height: 1, background: 'var(--line2)', margin: '4px 2px' }} />
          <Item onClick={() => { setSettings(viewMenu); setViewMenu(null); }}>⚙ Flere innstillinger</Item></>}
    </Pop>}
  </div>;
}
const chipSt = { display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 12.5, padding: '3px 9px', borderRadius: 14, background: 'var(--accent-bg)', color: 'var(--accent-fg)', cursor: 'pointer' };

const RowTitle = ({ id, r, ctx, ops, autoFocus, size = 14, locked }) => <span style={{ display: 'flex', gap: 7, alignItems: 'center', minWidth: 0, flex: 1 }}>
  {r.icon && r.icon !== 'doc' && <span style={{ flex: 'none' }}>{r.icon.length < 5 ? r.icon : '📄'}</span>}
  <input readOnly={locked} autoFocus={autoFocus} value={r.title || ''} onChange={e => ops.setTitle(id, e.target.value)} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} placeholder="Uten tittel"
    style={{ border: 0, background: 'transparent', color: 'var(--text)', font: 'inherit', fontSize: size, fontWeight: 500, outline: 'none', minWidth: 0, flex: 1, padding: 0 }} />
  <span className="row-open" onClick={() => ops.open(id)} title="Åpne som side" style={{ flex: 'none', fontSize: 11.5, padding: '1px 7px', borderRadius: 5, background: 'var(--s5)', color: 'var(--text3)', cursor: 'pointer' }}>Åpne</span></span>;

function TableView({ rows, schema, shown, ctx, ops, view, setView, dbId, add, pages, focusRow, locked, people }) {
  const [hdr, setHdr] = useState(null);
  const gprop = schema.props.find(p => p.id === view.group);
  const groups = gprop ? groupRows(pages, rows, gprop, people).filter(g => g.rows.length || g.key) : [{ key: '', rows }];
  const cell = { padding: '6px 9px', borderBottom: '1px solid var(--line)', borderRight: '1px solid var(--line)', fontSize: 14, verticalAlign: 'middle', height: 22 };
  const total = rows.length;
  const head = <thead><tr style={{ textAlign: 'left', color: 'var(--muted)', fontSize: 13 }}>
    <th style={{ ...cell, fontWeight: 500, minWidth: 220 }}><span style={{ fontSize: 12, marginRight: 6 }}>Aa</span>Navn</th>
    {shown.map(p => <th key={p.id} onClick={e => !locked && setHdr({ at: rect(e), id: p.id })} style={{ ...cell, fontWeight: 500, minWidth: p.type === 'check' ? 60 : 150, cursor: locked ? 'default' : 'pointer', whiteSpace: 'nowrap' }}><span style={{ fontSize: 12, marginRight: 6 }}>{typeIcon(p.type)}</span>{p.name || 'Uten navn'}</th>)}
    {!locked && <th onClick={e => { const id = 'p' + rid(); ops.setSchema(dbId, s => ({ ...s, props: [...s.props, { id, name: '', type: 'text' }] })); setHdr({ at: rect(e), id }); }} style={{ ...cell, borderRight: 0, width: 40, cursor: 'pointer', color: 'var(--faint)', fontWeight: 400 }} title="Ny egenskap">＋</th>}
  </tr></thead>;
  const body = rs => rs.map(([id, r]) => <tr key={id} className="db-row">
    <td style={cell}><RowTitle id={id} r={r} ctx={ctx} ops={ops} autoFocus={focusRow === id} locked={locked} /></td>
    {shown.map(p => <td key={p.id} style={{ ...cell, maxWidth: 300 }}><Cell prop={p} rowId={id} row={r} ctx={ctx} compact /></td>)}
    {!locked && <td style={{ ...cell, borderRight: 0, textAlign: 'center' }}><span className="row-open" onClick={() => ops.removeRow(id)} title="Flytt raden til papirkurven" style={{ cursor: 'pointer', color: 'var(--faint)' }}>×</span></td>}
  </tr>);
  const prop = hdr && schema.props.find(p => p.id === hdr.id);
  return <div style={{ overflowX: 'auto' }}>
    {groups.map(g => <div key={g.key} style={{ marginBottom: gprop ? 16 : 0 }}>
      {gprop && <div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '6px 0' }}><Pill name={g.label} color={g.color} /><span style={{ fontSize: 12.5, color: 'var(--muted)' }}>{g.rows.length}</span></div>}
      <table style={{ borderCollapse: 'collapse', width: '100%', borderTop: '1px solid var(--line)' }}>{head}<tbody>{body(g.rows)}</tbody></table>
      {!locked && <div onClick={() => add(gprop && g.key ? { [gprop.id]: gprop.type === 'multi' || gprop.type === 'person' || gprop.type === 'relation' ? [g.key] : gprop.type === 'check' ? true : g.key } : {})} className="press" style={{ padding: '7px 9px', fontSize: 13.5, color: 'var(--faint)', cursor: 'pointer', borderBottom: '1px solid var(--line)' }}>＋ Ny rad</div>}
    </div>)}
    <div style={{ fontSize: 12.5, color: 'var(--faint)', padding: '6px 9px', fontFamily: 'var(--mono)' }}>Antall {total}</div>
    {prop && <Pop at={hdr.at} onClose={() => setHdr(null)} width={280}><PropConfig prop={prop} schema={schema} pages={pages} dbId={dbId} ops={ops} onDone={() => setHdr(null)} view={view} setView={setView} /></Pop>}
  </div>;
}

// Egenskaper på kort og i lister (de som har en verdi)
function Meta({ id, r, shown, ctx, people }) {
  const vals = shown.filter(p => p.type === 'rollup' || p.type === 'created' || !empty(r.vals?.[p.id]));
  if (!vals.length) return null;
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 8 }} onClick={e => e.stopPropagation()}>
    {vals.map(p => <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, minHeight: 20 }} title={p.name}>
      {['text', 'number', 'url', 'date', 'rollup'].includes(p.type) && <span style={{ color: 'var(--faint)', fontSize: 12, flex: 'none' }}>{p.name}</span>}
      {p.type === 'check' ? <><Cell prop={p} rowId={id} row={r} ctx={ctx} compact /><span style={{ color: 'var(--muted)' }}>{p.name}</span></>
        : p.type === 'date' ? <span style={{ color: 'var(--text3)' }}>{fmtDate(r.vals[p.id])}</span>
        : p.type === 'text' ? <span style={{ color: 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.vals[p.id]}</span>
        : <Cell prop={{ ...p, ...(p.type === 'number' ? {} : {}) }} rowId={id} row={r} ctx={{ ...ctx, locked: true }} compact />}
    </div>)}
  </div>;
}
function ListView({ rows, shown, ctx, ops, add, locked, people }) {
  return <div>{rows.map(([id, r]) => <div key={id} className="press db-row" onClick={() => ops.open(id)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 6px', borderBottom: '1px solid var(--line)', cursor: 'pointer', flexWrap: 'wrap' }}>
    <span style={{ fontSize: 15, fontWeight: 500, flex: '1 1 200px', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.icon && r.icon !== 'doc' && r.icon.length < 5 ? r.icon + ' ' : ''}{r.title || 'Uten tittel'}</span>
    <span onClick={e => e.stopPropagation()} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 13, color: 'var(--muted)' }}>
      {shown.filter(p => !empty(r.vals?.[p.id]) && !['text', 'rollup'].includes(p.type)).map(p => <span key={p.id} style={{ display: 'inline-flex', maxWidth: 220 }} title={p.name}>{p.type === 'date' ? fmtDate(r.vals[p.id]) : <Cell prop={p} rowId={id} row={r} ctx={{ ...ctx, locked: true }} compact />}</span>)}</span>
  </div>)}
    {!locked && <div onClick={() => add()} className="press" style={{ padding: '9px 6px', fontSize: 13.5, color: 'var(--faint)', cursor: 'pointer' }}>＋ Ny</div>}</div>;
}
function GalleryView({ rows, shown, ctx, ops, add, view, locked, people }) {
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 12 }}>
    {rows.map(([id, r]) => <div key={id} className="db-card" onClick={() => ops.open(id)} style={{ background: 'var(--s2)', borderRadius: 12, overflow: 'hidden', cursor: 'pointer', boxShadow: 'inset 0 0 0 1px var(--line2)' }}>
      {view.cover !== 'none' && <div style={{ height: 84, display: 'grid', placeItems: 'center', fontSize: 34, background: r.cover ? undefined : 'linear-gradient(135deg, var(--accent-bg), transparent 70%)', backgroundImage: r.cover && !r.cover.startsWith('url("/api') ? r.cover : undefined, backgroundSize: 'cover' }}>{r.icon && r.icon !== 'doc' && r.icon.length < 5 ? r.icon : ''}</div>}
      <div style={{ padding: '10px 12px 12px' }}><div style={{ fontWeight: 600, fontSize: 15, lineHeight: 1.35 }}>{r.title || 'Uten tittel'}</div><Meta id={id} r={r} shown={shown} ctx={ctx} people={people} /></div>
    </div>)}
    {!locked && <div onClick={() => add()} className="press" style={{ borderRadius: 12, boxShadow: 'inset 0 0 0 1px var(--line2)', display: 'grid', placeItems: 'center', minHeight: 90, color: 'var(--faint)', cursor: 'pointer', fontSize: 14 }}>＋ Ny side</div>}
  </div>;
}
function BoardView({ rows, schema, view, shown, ctx, ops, add, pages, locked, people }) {
  const gprop = schema.props.find(p => p.id === view.group) || schema.props.find(p => p.type === 'select');
  const [over, setOver] = useState(null);
  if (!gprop) return <div style={{ color: 'var(--muted)', fontSize: 14, padding: 10 }}>Tavla trenger en egenskap av typen «Velg». Legg til en under ⚙.</div>;
  const groups = groupRows(pages, rows, gprop, people);
  const valFor = k => gprop.type === 'check' ? !!k : ['multi', 'person', 'relation'].includes(gprop.type) ? (k ? [k] : []) : k || null;
  return <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 10 }}>
    {groups.map(g => <div key={g.key} onDragOver={e => { e.preventDefault(); setOver(g.key); }} onDragLeave={() => setOver(null)}
      onDrop={e => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData('row'); if (id && !locked) ops.setVals(id, { [gprop.id]: valFor(g.key) }); }}
      style={{ width: 260, flex: 'none', minHeight: 140, borderRadius: 12, padding: 6, background: over === g.key ? 'var(--accent-bg)' : 'transparent', transition: 'background 120ms' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '2px 4px 10px', fontSize: 14 }}><Pill name={g.label} color={g.color} /><span style={{ color: 'var(--muted)', fontSize: 13 }}>{g.rows.length}</span></div>
      {g.rows.map(([id, r]) => <div key={id} draggable={!locked} onDragStart={e => e.dataTransfer.setData('row', id)} onClick={() => ops.open(id)} className="db-card"
        style={{ background: 'var(--s2)', borderRadius: 10, padding: '10px 12px', marginBottom: 8, cursor: 'pointer', boxShadow: 'inset 0 0 0 1px var(--line2)' }}>
        <div style={{ fontSize: 14.5, fontWeight: 600 }}>{r.icon && r.icon !== 'doc' && r.icon.length < 5 ? r.icon + ' ' : ''}{r.title || 'Uten tittel'}</div>
        <Meta id={id} r={r} shown={shown.filter(p => p.id !== gprop.id)} ctx={ctx} people={people} /></div>)}
      {!locked && <div onClick={() => add(g.key ? { [gprop.id]: valFor(g.key) } : {})} className="press" style={{ padding: '7px 8px', borderRadius: 8, fontSize: 13.5, color: 'var(--faint)', cursor: 'pointer' }}>＋ Ny</div>}
    </div>)}
  </div>;
}
function CalendarView({ rows, schema, view, ctx, ops, add, wide, locked }) {
  const dp = schema.props.find(p => p.id === view.dateProp) || schema.props.find(p => p.type === 'date');
  const today = isoToday();
  const [month, setMonth] = useState(() => (rows.map(([, r]) => r.vals?.[dp?.id]).find(Boolean) || today).slice(0, 7));
  if (!dp) return <div style={{ color: 'var(--muted)', fontSize: 14, padding: 10 }}>Kalenderen trenger en dato-egenskap.</div>;
  const first = new Date(month + '-01T12:00'), startDow = (first.getDay() + 6) % 7, days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((startDow + days) / 7) * 7 }, (_, i) => i - startDow + 1);
  const shift = n => { const d = new Date(first); d.setMonth(d.getMonth() + n); setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); };
  const sp = statusProp(schema);
  return <div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
      <b style={{ fontSize: 16, textTransform: 'capitalize', flex: 1 }}>{first.toLocaleDateString('nb-NO', { month: 'long', year: 'numeric' })}</b>
      <span onClick={() => shift(-1)} style={navB}>‹</span><span onClick={() => setMonth(today.slice(0, 7))} style={{ ...navB, width: 'auto', padding: '0 10px', fontSize: 13 }}>I dag</span><span onClick={() => shift(1)} style={navB}>›</span></div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0,1fr))', border: '1px solid var(--line)', borderRadius: 10, overflow: 'hidden' }}>
      {['Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør', 'Søn'].map(d => <div key={d} style={{ fontSize: 12, color: 'var(--muted)', padding: '6px 8px', background: 'var(--s1)' }}>{d}</div>)}
      {cells.map((n, i) => { const ds = n > 0 && n <= days ? `${month}-${String(n).padStart(2, '0')}` : null;
        return <div key={i} className="cal-cell" onDragOver={e => e.preventDefault()} onDrop={e => { const id = e.dataTransfer.getData('row'); if (id && ds && !locked) ops.setVals(id, { [dp.id]: ds }); }}
          style={{ position: 'relative', minHeight: wide ? 92 : 58, padding: 4, borderTop: '1px solid var(--line)', borderLeft: i % 7 ? '1px solid var(--line)' : 0, background: ds ? 'transparent' : 'var(--s1)' }}>
          {ds && <div style={{ display: 'flex', alignItems: 'center' }}><span style={{ fontSize: 12, width: 22, height: 22, display: 'grid', placeItems: 'center', borderRadius: '50%', background: ds === today ? 'var(--accent)' : 'transparent', color: ds === today ? 'var(--on-accent)' : 'var(--muted)', fontWeight: ds === today ? 700 : 400 }}>{n}</span>
            {!locked && dp.type === 'date' && <span className="cal-add" onClick={() => add({ [dp.id]: ds })} style={{ marginLeft: 'auto', cursor: 'pointer', color: 'var(--faint)', fontSize: 13, padding: '0 4px' }}>＋</span>}</div>}
          {ds && view.visSkjold && (ops.skjoldEvents || []).filter(e => e.date === ds).map(e => <div key={'k' + e.id} title={`Skjold Kalender · ${e.title}`}
            style={{ fontSize: 12, background: 'var(--s2)', borderLeft: `3px solid ${e.color || 'var(--faint)'}`, borderRadius: 4, padding: '2px 5px', marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--text3)' }}>{e.allDay ? '' : (e.startTime || '') + ' '}{e.title}</div>)}
          {ds && rows.filter(([, r]) => valueOf(null, null, r, dp, schema) === ds).map(([id, r]) => { const c = sp && (sp.options || []).find(o => o.name === r.vals?.[sp.id])?.color;
            return <div key={id} draggable={!locked} onDragStart={e => e.dataTransfer.setData('row', id)} onClick={() => ops.open(id)} title={r.title}
              style={{ fontSize: 12, background: 'var(--s3)', borderLeft: `3px solid ${C[c || 'yellow'].fg}`, borderRadius: 4, padding: '2px 5px', marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer' }}>{r.title || 'Uten tittel'}</div>; })}
        </div>; })}
    </div></div>;
}
const navB = { width: 28, height: 28, borderRadius: 14, background: 'var(--s3)', display: 'grid', placeItems: 'center', cursor: 'pointer', fontSize: 16 };
function TimelineView({ rows, schema, view, ops, wide }) {
  const dp = schema.props.find(p => p.id === view.dateProp) || schema.props.find(p => p.type === 'date');
  const ep = schema.props.find(p => p.id === view.endProp);
  const today = isoToday(), [start, setStart] = useState(() => addDays(today, -7));
  if (!dp) return <div style={{ color: 'var(--muted)', fontSize: 14, padding: 10 }}>Tidslinjen trenger en dato-egenskap.</div>;
  const N = 28, W = wide ? 34 : 26, days = Array.from({ length: N }, (_, i) => addDays(start, i)), sp = statusProp(schema);
  return <div>
    <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}><span onClick={() => setStart(addDays(start, -7))} style={navB}>‹</span><span onClick={() => setStart(addDays(today, -7))} style={{ ...navB, width: 'auto', padding: '0 10px', fontSize: 13 }}>I dag</span><span onClick={() => setStart(addDays(start, 7))} style={navB}>›</span></div>
    <div style={{ overflowX: 'auto' }}><div style={{ minWidth: 190 + N * W }}>
      <div style={{ display: 'flex', marginLeft: 190 }}>{days.map(d => <div key={d} style={{ width: W, flex: 'none', fontSize: 11, textAlign: 'center', color: d === today ? 'var(--accent-fg)' : 'var(--muted)', paddingBottom: 6, fontWeight: d === today ? 700 : 400 }}>{+d.slice(8)}</div>)}</div>
      {rows.map(([id, r]) => { const s = valueOf(null, null, r, dp, schema); if (!s) return null; const e = (ep && r.vals?.[ep.id]) || s;
        const a = Math.max(0, Math.round((new Date(s) - new Date(start)) / 864e5)), b = Math.min(N - 1, Math.round((new Date(e < s ? s : e) - new Date(start)) / 864e5));
        const c = sp && (sp.options || []).find(o => o.name === r.vals?.[sp.id])?.color;
        return <div key={id} style={{ display: 'flex', alignItems: 'center', height: 34, borderTop: '1px solid var(--line)' }}>
          <div onClick={() => ops.open(id)} style={{ width: 190, flex: 'none', fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', paddingRight: 8, cursor: 'pointer' }}>{r.title || 'Uten tittel'}</div>
          <div style={{ position: 'relative', height: '100%', flex: 'none', width: N * W }}>
            {b >= a && <div onClick={() => ops.open(id)} style={{ position: 'absolute', top: 7, height: 20, left: a * W + 2, width: (b - a + 1) * W - 4, borderRadius: 6, background: C[c || 'yellow'].bg, color: C[c || 'yellow'].fg, padding: '0 6px', fontSize: 11.5, lineHeight: '20px', overflow: 'hidden', whiteSpace: 'nowrap', cursor: 'pointer' }}>{r.title}</div>}
            {days.includes(today) && <div style={{ position: 'absolute', top: 0, bottom: 0, left: days.indexOf(today) * W + W / 2, width: 1, background: 'var(--accent)', opacity: .6 }} />}
          </div></div>; })}
    </div></div></div>;
}
function ChartView({ rows, schema, view, pages, people }) {
  const gprop = schema.props.find(p => p.id === view.group) || schema.props.find(p => p.type === 'select');
  if (!gprop) return <div style={{ color: 'var(--muted)', fontSize: 14, padding: 10 }}>Diagrammet teller rader per valg. Legg til en «Velg»-egenskap.</div>;
  const groups = groupRows(pages, rows, gprop, people).filter(g => g.rows.length), max = Math.max(1, ...groups.map(g => g.rows.length));
  return <div style={{ padding: '6px 0' }}>{groups.map(g => <div key={g.key} style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '7px 0' }}>
    <span style={{ width: 130, flex: 'none', fontSize: 13.5, textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.label}</span>
    <span style={{ flex: 1, height: 22, borderRadius: 5, background: 'var(--s2)' }}><span style={{ display: 'block', height: '100%', width: `${g.rows.length / max * 100}%`, borderRadius: 5, background: C[g.color || 'yellow'].fg, opacity: .85 }} /></span>
    <span style={{ width: 30, fontFamily: 'var(--mono)', fontSize: 13 }}>{g.rows.length}</span></div>)}
    <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 8 }}>Antall rader etter {gprop.name.toLowerCase()}</div></div>;
}
function FormView({ schema, ctx, ops, dbId, pages, locked }) {
  const [title, setTitle] = useState(''), [vals, setVals] = useState({});
  const fake = { vals };
  const fctx = { ...ctx, setVals: (_, patch) => setVals(v => ({ ...v, ...patch })), addRow: ctx.addRow };
  const fields = schema.props.filter(p => !['rollup', 'created'].includes(p.type));
  if (locked) return <div style={{ color: 'var(--muted)', fontSize: 14 }}>Databasen er låst.</div>;
  return <div style={{ maxWidth: 480, background: 'var(--s1)', borderRadius: 14, padding: 20, boxShadow: 'inset 0 0 0 1px var(--line2)' }}>
    <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>{pages[dbId]?.title || 'Skjema'}</div>
    <div style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 16 }}>Svaret blir en ny rad i databasen.</div>
    <label style={{ display: 'block', marginBottom: 12 }}><div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 4 }}>Navn</div><input value={title} onChange={e => setTitle(e.target.value)} style={{ ...fld, width: '100%', height: 36, background: 'var(--s3)' }} /></label>
    {fields.map(p => <div key={p.id} style={{ marginBottom: 12 }}><div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 4 }}>{p.name}</div>
      <div style={{ minHeight: 36, borderRadius: 8, background: 'var(--s3)', padding: '7px 11px', boxSizing: 'border-box', display: 'flex', alignItems: 'center' }}><Cell prop={p} rowId="ny" row={fake} ctx={fctx} /></div></div>)}
    <button disabled={!title.trim()} onClick={() => { ops.addRow(dbId, vals, title.trim()); setTitle(''); setVals({}); ops.toast('Sendt inn'); }}
      style={{ height: 38, padding: '0 18px', borderRadius: 9, border: 0, background: 'var(--accent)', color: 'var(--on-accent)', font: 'inherit', fontWeight: 600, cursor: 'pointer', opacity: title.trim() ? 1 : .4 }}>Send inn</button>
  </div>;
}

// Egenskapene øverst på en rad-side
export function RowProps({ rowId, row, pages, people, ops, locked }) {
  const dbId = row.rowOf, schema = schemaOf(pages, dbId);
  const [cfg, setCfg] = useState(null);
  const ctx = { pages, people, schema, locked: locked || pages[dbId]?.locked, setVals: ops.setVals, addOption: (pid, name) => ops.setSchema(dbId, s => ({ ...s, props: s.props.map(p => p.id === pid ? { ...p, options: [...(p.options || []), { name, color: OPT_COLORS[(p.options || []).length % 6] }] } : p) })), open: ops.open, addRow: ops.addRow };
  const prop = cfg && schema.props.find(p => p.id === cfg.id);
  return <div style={{ margin: '4px 0 6px' }}>
    {schema.props.map(p => <div key={p.id} style={{ display: 'flex', alignItems: 'flex-start', minHeight: 34, gap: 8 }}>
      <span onClick={e => !ctx.locked && setCfg({ at: rect(e), id: p.id })} className="press" style={{ width: 150, flex: 'none', display: 'flex', gap: 8, alignItems: 'center', color: 'var(--muted)', fontSize: 14, padding: '6px 6px', borderRadius: 6, cursor: 'pointer' }}>
        <span style={{ width: 16, textAlign: 'center', fontSize: 12 }}>{typeIcon(p.type)}</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name || 'Uten navn'}</span></span>
      <span style={{ flex: 1, minWidth: 0, padding: '6px 6px', display: 'flex', alignItems: 'center', minHeight: 22 }}><Cell prop={p} rowId={rowId} row={row} ctx={ctx} /></span>
    </div>)}
    {!ctx.locked && <span onClick={e => { const id = 'p' + rid(), at = rect(e); ops.setSchema(dbId, s => ({ ...s, props: [...s.props, { id, name: '', type: 'text' }] })); setCfg({ at, id }); }} className="press" style={{ display: 'inline-block', fontSize: 13.5, color: 'var(--faint)', padding: '5px 6px', borderRadius: 6, cursor: 'pointer' }}>＋ Legg til en egenskap</span>}
    {prop && <Pop at={cfg.at} onClose={() => setCfg(null)} width={280}><PropConfig prop={prop} schema={schema} pages={pages} dbId={dbId} ops={ops} onDone={() => setCfg(null)} /></Pop>}
  </div>;
}

// ---------- Automatiseringer ----------
export function AutomationsModal({ list, dbs, dbId, pages, onChange, onClose }) {
  const sp = statusProp(schemaOf(pages, dbId)), opts = (sp?.options || []).map(o => o.name);
  const [when, setWhen] = useState(opts[opts.length - 1] || ''), [action, setAction] = useState('notify');
  const ACTIONS = { notify: 'varsle i innboksen', today: 'sett dato til i dag', week: 'flytt dato én uke frem', top: 'flytt raden øverst' };
  const mine = list.filter(a => !a.db || a.db === dbId);
  const fi = { height: 32, borderRadius: 8, border: 0, background: 'var(--s3)', color: 'var(--text)', padding: '0 10px', font: 'inherit', fontSize: 14 };
  return <Modal title={`Automatiseringer · ${pages[dbId]?.title || 'Database'}`} onClose={onClose}>
    <div style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 12 }}>Når en rad får en ny {sp ? `«${sp.name}»` : 'status'}, skjer handlingen av seg selv.</div>
    {!sp && <div style={{ fontSize: 14, color: 'var(--muted)' }}>Databasen trenger en «Velg»-egenskap som heter Status.</div>}
    {mine.map(a => <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
      <span style={{ flex: 1, fontSize: 14.5 }}>{a.label}</span>
      <span onClick={() => onChange(list.map(x => x.id === a.id ? { ...x, on: !x.on } : x))} style={{ position: 'relative', width: 34, height: 20, borderRadius: 10, background: a.on ? 'var(--accent)' : 'var(--s7)', cursor: 'pointer', transition: 'background 150ms' }}><span style={{ position: 'absolute', top: 2, left: 2, transform: a.on ? 'translateX(14px)' : 'none', width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'transform 260ms var(--fjær)' }} /></span>
      <span onClick={() => onChange(list.filter(x => x.id !== a.id))} style={{ cursor: 'pointer', color: 'var(--faint)' }}>×</span></div>)}
    {sp && <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 14, flexWrap: 'wrap', fontSize: 14 }}>
      Når {sp.name} blir <select value={when} onChange={e => setWhen(e.target.value)} style={fi}>{opts.map(x => <option key={x}>{x}</option>)}</select>
      → <select value={action} onChange={e => setAction(e.target.value)} style={fi}>{Object.entries(ACTIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <button onClick={() => when && onChange([...list, { id: 'a' + Date.now(), on: true, db: dbId, when, action, label: `Når ${sp.name} blir ${when} → ${ACTIONS[action]}` }])} style={{ ...fi, background: 'var(--accent)', color: 'var(--on-accent)', fontWeight: 600, cursor: 'pointer' }}>Legg til</button>
    </div>}
  </Modal>;
}

// Velg en database (for «Lenket database»)
export function PickDb({ pages, onPick, onClose }) {
  const dbs = Object.entries(pages).filter(([, p]) => p.db && p.schema && !p.trashed && !p.shared);
  return <Modal title="Lenket visning av en database" onClose={onClose}>
    <div style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 10 }}>Visningen får egne filtre og egen sortering. Radene er de samme som i databasen.</div>
    {!dbs.length && <div style={{ color: 'var(--muted)' }}>Du har ingen databaser ennå.</div>}
    {dbs.map(([id, p]) => <div key={id} className="press" onClick={() => onPick(id)} style={{ padding: '9px 8px', borderRadius: 8, cursor: 'pointer', borderTop: '1px solid var(--line)', display: 'flex', gap: 10 }}><span>▤</span>{p.title || 'Uten tittel'}<span style={{ marginLeft: 'auto', color: 'var(--muted)', fontSize: 13 }}>{dbRows(pages, id).length} rader</span></div>)}
  </Modal>;
}

// ---------- Migrering fra den gamle, faste databasen (data.rows) ----------
// Radene får faste id-er (r-<db>-<gammel id>), så flere enheter som migrerer samtidig lager de samme sidene.
export const LEGACY_SCHEMA = () => ({
  props: [
    { id: 'status', name: 'Status', type: 'select', options: [{ name: 'Ikke startet', color: 'gray' }, { name: 'Pågår', color: 'blue' }, { name: 'Ferdig', color: 'green' }] },
    { id: 'emne', name: 'Emne', type: 'select', options: [{ name: 'DATA1200', color: 'purple' }, { name: 'ELEK1100', color: 'yellow' }, { name: 'MATA1100', color: 'red' }] },
    { id: 'dato', name: 'Dato', type: 'date' },
    { id: 'sum', name: 'Sammendrag', type: 'text', ai: true }
  ],
  views: [{ id: 'vtabell', name: 'Tabell', type: 'table', filters: [], sorts: [], group: null, hidden: [] }, { id: 'vtavle', name: 'Tavle', type: 'board', filters: [], sorts: [], group: 'status', hidden: [] }, { id: 'vkal', name: 'Kalender', type: 'calendar', filters: [], sorts: [], group: null, hidden: [] }]
});
const LEGACY_VIEW = { list: 'list', table: 'table', board: 'board', calendar: 'calendar', timeline: 'timeline', chart: 'chart', gallery: 'gallery', form: 'form' };
export function migrateDatabases(d) {
  if (d.dbv2) return d;
  const pages = { ...d.pages };
  const dbIds = Object.keys(pages).filter(k => pages[k].db && !pages[k].schema);
  for (const id of dbIds) { const sc = LEGACY_SCHEMA(); if (pages[id].view && LEGACY_VIEW[pages[id].view] && pages[id].view !== 'table') sc.views.unshift({ ...newView(pages[id].view), id: 'vgammel' }); pages[id] = { ...pages[id], schema: sc }; }
  const target = pages.eksamen?.db ? 'eksamen' : dbIds[0];
  if (target) for (const r of d.rows || []) {
    const id = `r-${target}-${r.id}`; if (pages[id]) continue;
    const opts = pages[target].schema.props.find(p => p.id === 'emne');
    if (r.emne && opts && !opts.options.some(o => o.name === r.emne)) opts.options.push({ name: r.emne, color: 'gray' });
    pages[id] = { icon: r.icon || '', title: r.n || '', rowOf: target, vals: { status: r.st, emne: r.emne, dato: r.d || null, sum: r.sum }, blocks: [{ id: rid(), type: 'p', text: '' }], created: (typeof r.id === 'number' && r.id > 1e9 ? r.id : 1e12 + (+r.id || 0)), t: Date.now() };
  }
  return { ...d, pages, dbv2: 1 };
}

