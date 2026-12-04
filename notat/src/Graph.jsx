import React, { useMemo, useRef, useState } from 'react';
import { titleIndex, pageLinkTitles } from './links.js';

// Sidekart: alle sider som prikker, og strekene er [[lenker]], undersider og innebygde databaser.
// Plasseringen regnes ut én gang med en enkel kraftmodell (frastøting mellom alle, fjær langs strekene).
export function graphData(pages, { parents = true, orphans = true } = {}) {
  const idx = titleIndex(pages), edges = [], seen = new Set();
  const add = (a, b, kind) => { if (!a || !b || a === b || !pages[b] || pages[b].trashed) return; const k = a < b ? a + '|' + b : b + '|' + a; if (seen.has(k)) return; seen.add(k); edges.push({ a, b, kind }); };
  const alive = Object.entries(pages).filter(([, p]) => !p.trashed);
  for (const [id, p] of alive) {
    for (const t of pageLinkTitles(p)) add(id, idx.get(t.trim().toLowerCase()), 'link');
    for (const b of p.blocks || []) { if (b.type === 'pagelink') add(id, b.ref, 'link'); if (b.type === 'dbview') add(id, b.db, 'link'); }
    if (parents && p.parent) add(p.parent, id, 'parent');
    if (parents && p.rowOf) add(p.rowOf, id, 'parent');
  }
  const deg = {}; edges.forEach(e => { deg[e.a] = (deg[e.a] || 0) + 1; deg[e.b] = (deg[e.b] || 0) + 1; });
  // Rader i databaser tas bare med når de har lenker
  const nodes = alive.filter(([id, p]) => (deg[id] || (orphans && !p.rowOf))).map(([id]) => id);
  const keep = new Set(nodes);
  return { nodes, edges: edges.filter(e => keep.has(e.a) && keep.has(e.b)), deg };
}
export function layout(nodes, edges, iters) {
  const n = nodes.length, pos = {}, R = 40 + Math.sqrt(n) * 30;
  nodes.forEach((id, i) => { const a = i * 2.39996; const r = R * Math.sqrt((i + .5) / n); pos[id] = { x: Math.cos(a) * r, y: Math.sin(a) * r }; });
  const list = nodes.map(id => pos[id]);
  const steps = iters ?? Math.max(60, Math.min(300, Math.round(60000 / Math.max(1, n))));
  for (let s = 0; s < steps; s++) {
    const t = 1 - s / steps, f = nodes.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dx = list[i].x - list[j].x, dy = list[i].y - list[j].y, d2 = Math.max(dx * dx + dy * dy, 25), k = 900 / d2;
      f[i].x += dx * k; f[i].y += dy * k; f[j].x -= dx * k; f[j].y -= dy * k;
    }
    const ix = Object.fromEntries(nodes.map((id, i) => [id, i]));
    for (const e of edges) { const i = ix[e.a], j = ix[e.b]; const dx = list[j].x - list[i].x, dy = list[j].y - list[i].y, d = Math.sqrt(dx * dx + dy * dy) || 1, k = (d - 60) * .04;
      f[i].x += dx / d * k * 10; f[i].y += dy / d * k * 10; f[j].x -= dx / d * k * 10; f[j].y -= dy / d * k * 10; }
    for (let i = 0; i < n; i++) { f[i].x -= list[i].x * .05; f[i].y -= list[i].y * .05;
      const m = Math.sqrt(f[i].x ** 2 + f[i].y ** 2) || 1, cap = Math.min(m, 12 * t + 1); list[i].x += f[i].x / m * cap; list[i].y += f[i].y / m * cap; }
  }
  return pos;
}

export default function Graph({ pages, current, onOpen, renderIcon }) {
  const [parents, setParents] = useState(true), [orphans, setOrphans] = useState(true), [hover, setHover] = useState(null), [q, setQ] = useState('');
  const sig = Object.entries(pages).map(([id, p]) => id + (p.trashed ? 'x' : '') + (p.parent || '') + (p.rowOf || '') + (p.title || '') + pageLinkTitles(p).join(',')).join(';');
  const { nodes, edges, deg, pos } = useMemo(() => { const g = graphData(pages, { parents, orphans }); return { ...g, pos: layout(g.nodes, g.edges) }; }, [sig, parents, orphans]);
  const [view, setView] = useState({ k: 1, x: 0, y: 0 }); const drag = useRef(null);
  const xs = nodes.map(id => pos[id].x), ys = nodes.map(id => pos[id].y);
  const pad = 60, minX = Math.min(0, ...xs) - pad, minY = Math.min(0, ...ys) - pad, w = Math.max(...xs, 0) - minX + pad, h = Math.max(...ys, 0) - minY + pad;
  const near = new Set(hover ? [hover, ...edges.filter(e => e.a === hover || e.b === hover).flatMap(e => [e.a, e.b])] : []);
  const ql = q.trim().toLowerCase(), hit = id => ql && (pages[id].title || '').toLowerCase().includes(ql);
  return <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
    <div style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '12px 22px', flexWrap: 'wrap', fontSize: 13.5 }}>
      <div style={{ fontSize: 24, fontWeight: 700, marginRight: 'auto' }}>Sidekart</div>
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Finn en side …" style={{ height: 30, borderRadius: 8, border: 0, background: 'var(--s3)', color: 'var(--text)', padding: '0 10px', font: 'inherit', fontSize: 13.5, width: 170 }} />
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', color: 'var(--muted)' }}><input type="checkbox" checked={parents} onChange={e => setParents(e.target.checked)} />Undersider</label>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', color: 'var(--muted)' }}><input type="checkbox" checked={orphans} onChange={e => setOrphans(e.target.checked)} />Sider uten lenker</label>
      <span style={{ color: 'var(--faint)', fontFamily: 'var(--mono)', fontSize: 12 }}>{nodes.length} sider · {edges.length} lenker</span>
    </div>
    <svg viewBox={`${minX} ${minY} ${w} ${h}`} style={{ flex: 1, minHeight: 0, width: '100%', cursor: drag.current ? 'grabbing' : 'grab', touchAction: 'none' }}
      onWheel={e => setView(v => ({ ...v, k: Math.max(.3, Math.min(4, v.k * (e.deltaY < 0 ? 1.1 : .9))) }))}
      onPointerDown={e => { if (e.target.tagName === 'svg' || e.target.dataset.bg) drag.current = { x: e.clientX, y: e.clientY, v: view }; }}
      onPointerMove={e => { const d = drag.current; if (d) setView({ ...d.v, x: d.v.x + (e.clientX - d.x) / d.v.k * (w / e.currentTarget.clientWidth), y: d.v.y + (e.clientY - d.y) / d.v.k * (h / e.currentTarget.clientHeight) }); }}
      onPointerUp={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }}>
      <rect data-bg="1" x={minX} y={minY} width={w} height={h} fill="transparent" />
      <g transform={`translate(${minX + w / 2} ${minY + h / 2}) scale(${view.k}) translate(${-(minX + w / 2) + view.x} ${-(minY + h / 2) + view.y})`}>
        {edges.map((e, i) => <line key={i} x1={pos[e.a].x} y1={pos[e.a].y} x2={pos[e.b].x} y2={pos[e.b].y} stroke={hover && (near.has(e.a) && near.has(e.b)) && (e.a === hover || e.b === hover) ? 'var(--accent)' : 'var(--s7)'} strokeWidth={e.kind === 'link' ? 1.3 : .8} strokeDasharray={e.kind === 'parent' ? '3 3' : undefined} opacity={hover && !(e.a === hover || e.b === hover) ? .25 : .9} />)}
        {nodes.map(id => { const p = pages[id], r = 4 + Math.sqrt(deg[id] || 0) * 2.2, cur = id === current, dim = hover && !near.has(id), lit = hit(id);
          return <g key={id} transform={`translate(${pos[id].x} ${pos[id].y})`} style={{ cursor: 'pointer' }} opacity={dim ? .3 : 1}
            onMouseEnter={() => setHover(id)} onMouseLeave={() => setHover(null)} onClick={() => onOpen(id)}>
            <circle r={r + (cur || lit ? 3 : 0)} fill={cur ? 'var(--accent)' : lit ? 'var(--accent-strong)' : p.db ? 'var(--blue-fg)' : p.rowOf ? 'var(--muted)' : 'var(--text3)'} stroke="var(--bg)" strokeWidth="1.5" />
            {(deg[id] > 1 || hover === id || cur || lit || nodes.length < 40) && <text y={r + 13} textAnchor="middle" fontSize={hover === id ? 12 : 10.5} fill={hover === id || cur ? 'var(--text)' : 'var(--muted)'} style={{ pointerEvents: 'none', fontFamily: 'var(--font)' }}>{(p.title || 'Uten tittel').slice(0, 32)}</text>}
          </g>; })}
      </g>
    </svg>
    {!edges.length && <div style={{ position: 'absolute', left: 0, right: 0, bottom: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 14 }}>Skriv [[ og navnet på en side for å lenke sider sammen.</div>}
  </div>;
}
