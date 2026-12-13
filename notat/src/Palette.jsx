import { linkText } from './links.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, GlimtLogo } from './icons.jsx';

// Søkepaletten (⌘K): søk, filtre, liste over sider og forhåndsvisning til høyre.
const DAY = 864e5;
const bucket = t => { const a = Date.now() - (t || 0); return a < DAY ? 'I dag' : a < 2 * DAY ? 'I går' : a < 7 * DAY ? 'Siste 7 dager' : a < 30 * DAY ? 'Siste 30 dager' : 'Eldre'; };
const ORDER = ['Nylig besøkt', 'I dag', 'I går', 'Siste 7 dager', 'Siste 30 dager', 'Eldre'];

export default function Palette({ pages, recent = [], crumb, PageIcon, onOpen, onAsk, onNew, onClose }) {
  const [q, setQ] = useState(''), [only, setOnly] = useState('alle'), [titles, setTitles] = useState(false), [sel, setSel] = useState(0), [where, setWhere] = useState('');
  const listRef = useRef();
  const ql = q.trim().toLowerCase();
  const items = useMemo(() => {
    const ok = Object.entries(pages).filter(([id, p]) => !p.trashed && (only === 'alle' || (only === 'db' ? p.db : only === 'rader' ? p.rowOf : !p.db && !p.rowOf)) && (!where || id === where || isUnder(pages, id, where)));
    if (!ql) {
      const rec = recent.filter(id => ok.some(([k]) => k === id)).slice(0, 6);
      const rest = ok.filter(([id]) => !rec.includes(id)).sort((a, b) => (b[1].t || 0) - (a[1].t || 0)).slice(0, 60);
      return [...rec.map(id => ({ id, group: 'Nylig besøkt' })), ...rest.map(([id, p]) => ({ id, group: bucket(p.t) }))];
    }
    const out = [];
    for (const [id, p] of ok) {
      const t = (p.title || '').toLowerCase();
      if (t.includes(ql)) { out.push({ id, score: t.startsWith(ql) ? 3 : 2, group: 'Beste treff' }); continue; }
      if (titles) continue;
      const b = (p.blocks || []).find(b => linkText(b.text, pages).toLowerCase().includes(ql) || linkText(b.body, pages).toLowerCase().includes(ql));
      const v = !b && p.vals && Object.values(p.vals).find(v => String(v ?? '').toLowerCase().includes(ql));
      if (b || v) out.push({ id, score: 1, group: 'I innholdet', hit: b ? linkText(b.text || b.body, pages) : String(v) });
    }
    return out.sort((a, b) => b.score - a.score || (pages[b.id].t || 0) - (pages[a.id].t || 0)).slice(0, 60);
  }, [ql, only, titles, where, pages]);
  useEffect(() => { setSel(0); }, [ql, only, titles, where]);
  useEffect(() => { listRef.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  const total = items.length + (ql ? 1 : 0);
  const pick = (i, tab) => { if (i < items.length) onOpen(items[i].id, tab); else if (ql) onAsk(q.trim()); onClose(); };
  const key = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(total - 1, s + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(0, s - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(sel, e.metaKey || e.ctrlKey); }
    else if (e.key === 'Escape') onClose();
  };
  const cur = items[sel] && pages[items[sel].id];
  const chip = (on, label, f) => <span onClick={f} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13, padding: '4px 10px', borderRadius: 14, cursor: 'pointer', whiteSpace: 'nowrap', background: on ? 'var(--accent-bg)' : 'transparent', color: on ? 'var(--accent-fg)' : 'var(--muted)', boxShadow: on ? 'inset 0 0 0 1px var(--accent)' : 'inset 0 0 0 1px var(--s6)' }}>{label}</span>;
  const tops = Object.entries(pages).filter(([, p]) => !p.trashed && !p.parent && !p.rowOf && !p.shared);
  let lastGroup = null;
  return <div onMouseDown={e => e.target === e.currentTarget && onClose()} style={{ position: 'fixed', inset: 0, zIndex: 65, background: 'rgba(0,0,0,.5)', display: 'flex', justifyContent: 'center', alignItems: 'flex-start', paddingTop: '9vh' }}>
    <div style={{ width: 'min(960px, calc(100vw - 32px))', height: 'min(620px, 80vh)', display: 'flex', flexDirection: 'column', background: 'var(--s1)', borderRadius: 16, boxShadow: '0 30px 80px rgba(0,0,0,.5), inset 0 0 0 1px var(--line2)', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 18px 10px' }}>
        <Icon.search size={20} />
        <input autoFocus value={q} onChange={e => setQ(e.target.value)} onKeyDown={key} placeholder="Søk eller spør …" style={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent', color: 'var(--text)', font: 'inherit', fontSize: 18 }} />
        <span style={{ fontSize: 12, color: 'var(--faint)', fontFamily: 'var(--mono)' }}>esc</span>
      </div>
      <div style={{ display: 'flex', gap: 6, padding: '0 18px 12px', flexWrap: 'wrap', boxShadow: 'inset 0 -1px 0 var(--line)' }}>
        {chip(titles, 'Bare titler', () => setTitles(!titles))}
        {[['alle', 'Alt'], ['sider', 'Sider'], ['db', 'Databaser'], ['rader', 'Rader']].map(([k, l]) => <React.Fragment key={k}>{chip(only === k, l, () => setOnly(k))}</React.Fragment>)}
        <select value={where} onChange={e => setWhere(e.target.value)} style={{ height: 27, borderRadius: 14, border: 0, background: 'transparent', boxShadow: 'inset 0 0 0 1px var(--s6)', color: where ? 'var(--accent-fg)' : 'var(--muted)', font: 'inherit', fontSize: 13, padding: '0 8px' }}>
          <option value="">Søk i: hele arbeidsområdet</option>{tops.map(([id, p]) => <option key={id} value={id}>Søk i: {p.title || 'Uten tittel'}</option>)}</select>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <div ref={listRef} style={{ flex: '1 1 55%', minWidth: 0, overflow: 'auto', padding: '6px 8px' }}>
          {items.map((it, i) => { const p = pages[it.id], head = it.group !== lastGroup; lastGroup = it.group;
            return <React.Fragment key={it.id + it.group}>
              {head && <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)', padding: '10px 10px 4px' }}>{it.group}</div>}
              <div data-i={i} onMouseMove={() => sel !== i && setSel(i)} onClick={e => pick(i, e.metaKey || e.ctrlKey)} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px', borderRadius: 8, cursor: 'pointer', background: sel === i ? 'var(--s4)' : 'transparent' }}>
                <span style={{ width: 22, flex: 'none', display: 'grid', placeItems: 'center', color: 'var(--muted2)' }}><PageIcon icon={p.icon} size={16} /></span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title || 'Uten tittel'}<span style={{ fontWeight: 400, color: 'var(--faint)', fontSize: 13 }}>{crumb(it.id) ? ' — ' + crumb(it.id) : ''}</span></div>
                  {it.hit && <div style={{ fontSize: 12.5, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.hit}</div>}
                </div>
                {sel === i && <span style={{ color: 'var(--faint)', fontSize: 13 }}>↵</span>}
              </div></React.Fragment>; })}
          {ql && <div data-i={items.length} onMouseMove={() => setSel(items.length)} onClick={() => pick(items.length)} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', marginTop: 6, borderRadius: 8, cursor: 'pointer', background: sel === items.length ? 'var(--s4)' : 'transparent' }}><GlimtLogo size={22} round /> Spør KI: «{q.trim()}»</div>}
          {!items.length && !ql && <div style={{ color: 'var(--muted)', padding: 14 }}>Ingen sider ennå.</div>}
          {!items.length && ql && <div style={{ color: 'var(--muted)', padding: '10px 10px 0', fontSize: 14 }}>Ingen sider passer. <span onClick={() => { onNew(q.trim()); onClose(); }} style={{ color: 'var(--accent-fg)', cursor: 'pointer' }}>Lag siden «{q.trim()}»</span></div>}
        </div>
        <div className="palette-preview" style={{ flex: '1 1 45%', minWidth: 0, padding: 14, boxShadow: 'inset 1px 0 0 var(--line)' }}>
          {cur ? <div style={{ height: '100%', borderRadius: 12, background: 'var(--bg)', boxShadow: 'inset 0 0 0 1px var(--line2)', padding: '28px 26px', overflow: 'hidden', boxSizing: 'border-box' }}>
            <div style={{ marginBottom: 10 }}><PageIcon icon={cur.icon} size={36} /></div>
            <div style={{ fontSize: 12.5, color: 'var(--faint)', marginBottom: 4 }}>{crumb(items[sel].id) || (cur.db ? 'Database' : 'Side')}</div>
            <div style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.25, marginBottom: 12 }}>{cur.title || 'Uten tittel'}</div>
            {(cur.blocks || []).filter(b => b.text).slice(0, 9).map((b, i) => <div key={i} style={{ fontSize: b.type === 'h' ? 15 : 13.5, fontWeight: b.type === 'h' ? 600 : 400, color: b.type === 'h' ? 'var(--text2)' : 'var(--muted)', margin: '4px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.type === 'todo' ? (b.done ? '☑ ' : '☐ ') : b.type === 'li' ? '• ' : ''}{linkText(b.text, pages)}</div>)}
            {cur.db && <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>Database · {Object.values(pages).filter(p => p.rowOf === items[sel].id && !p.trashed).length} rader</div>}
            {!(cur.blocks || []).some(b => b.text) && !cur.db && [80, 64, 72, 40].map((w, i) => <div key={i} style={{ height: 9, width: w + '%', borderRadius: 5, background: 'var(--s3)', margin: '10px 0' }} />)}
            {cur.t && <div style={{ fontSize: 12, color: 'var(--faint)', marginTop: 16 }}>Redigert {new Date(cur.t).toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>}
          </div> : null}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 16, padding: '9px 18px', fontSize: 12, color: 'var(--faint)', boxShadow: 'inset 0 1px 0 var(--line)', flexWrap: 'wrap' }}>
        <span><b style={{ color: 'var(--muted)' }}>↑↓</b> velg</span><span><b style={{ color: 'var(--muted)' }}>↵</b> åpne</span><span><b style={{ color: 'var(--muted)' }}>⌘↵</b> åpne i ny fane</span><span style={{ marginLeft: 'auto' }}>{items.length} sider</span>
      </div>
    </div></div>;
}
const isUnder = (pages, id, anc) => { for (let p = pages[id]?.parent || pages[id]?.rowOf, n = 0; p && n < 50; p = pages[p]?.parent || pages[p]?.rowOf, n++) if (p === anc) return true; return false; };
