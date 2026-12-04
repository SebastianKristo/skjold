// Kolonner på en side. Blokkene ligger fortsatt i én flat liste (så alt som bruker
// blokknummer virker som før). En blokk i en kolonne har:
//   cg – id-en til kolonnegruppen, ci – kolonnenummeret (0, 1, …), cw – kolonnens bredde (andel, valgfri)
// Blokkene i en gruppe ligger etter hverandre, kolonne for kolonne. Eksport og eldre klienter
// ser derfor innholdet etter hverandre.

export const MAX_COLS = 5;
const inGroup = b => b && b.cg != null;
const strip = b => { const { cg, ci, cw, ...r } = b; return r; };

// Rekkefølgen å tegne i: enkeltblokker og kolonnegrupper
export function segments(blocks) {
  const out = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (!inGroup(b)) { out.push({ kind: 'block', i }); continue; }
    const g = b.cg, cols = [];
    let j = i;
    while (j < blocks.length && blocks[j]?.cg === g) { const c = blocks[j].ci || 0; (cols[c] = cols[c] || []).push(j); j++; }
    const list = cols.filter(Boolean);
    out.push({ kind: 'cols', g, cols: list, widths: widthsOf(blocks, list) });
    i = j - 1;
  }
  return out;
}

// Breddene (andeler som summerer til 1). En kolonne får bredden fra den første blokken med cw.
export function widthsOf(blocks, cols) {
  const raw = cols.map(ix => { const w = ix.map(k => blocks[k].cw).find(x => typeof x === 'number' && x > 0); return w || 1 / cols.length; });
  const sum = raw.reduce((a, b) => a + b, 0) || 1;
  return raw.map(w => w / sum);
}

// Rydder: samler hver gruppe, nummererer kolonnene 0..n-1, fjerner tomme kolonner og
// løser opp grupper med bare én kolonne. Endrer ikke blokker som ikke er i en gruppe.
export function normalize(blocks) {
  const order = [], groups = new Map();
  for (const b of blocks) {
    if (!inGroup(b)) { order.push(b); continue; }
    if (!groups.has(b.cg)) { groups.set(b.cg, []); order.push({ __g: b.cg }); }
    groups.get(b.cg).push(b);
  }
  const out = [];
  for (const x of order) {
    if (!x.__g) { out.push(x); continue; }
    const list = groups.get(x.__g);
    const keys = [...new Set(list.map(b => b.ci || 0))].sort((a, b) => a - b);
    if (keys.length < 2) { list.forEach(b => out.push(strip(b))); continue; }
    const capped = keys.slice(0, MAX_COLS), last = capped[capped.length - 1];
    for (const k of capped) for (const b of list) {
      const kk = keys.indexOf(b.ci || 0) >= MAX_COLS ? last : (b.ci || 0);
      if (kk === k) out.push({ ...b, ci: capped.indexOf(k) });
    }
  }
  return out;
}

// Flytter blokk «from» til «target»:
//   { i, where: 'above' | 'below' } – over/under blokk i (blir med i samme kolonne)
//   { i, where: 'left' | 'right' }  – lager en ny kolonne ved siden av blokk i
//   { end: true }                     – nederst på siden, utenfor kolonner
// newGroup() gir id til en ny kolonnegruppe.
export function moveBlock(blocks, from, target, newGroup = () => 'g' + Math.random().toString(36).slice(2, 9)) {
  if (from == null || !blocks[from]) return blocks;
  if (target.end) { const rest = blocks.filter((_, k) => k !== from); return normalize([...rest, strip(blocks[from])]); }
  const t = target.i;
  if (t === from || !blocks[t]) return blocks;
  const moved = strip(blocks[from]), tb = blocks[t];
  let bl = blocks.map((b, k) => k === from ? null : b);
  if (target.where === 'left' || target.where === 'right') {
    let g = tb.cg, ci;
    if (!inGroup(tb)) {
      g = newGroup();
      bl[t] = { ...strip(tb), cg: g, ci: target.where === 'left' ? 1 : 0 };
      ci = target.where === 'left' ? 0 : 1;
      bl.splice(target.where === 'left' ? t : t + 1, 0, { ...moved, cg: g, ci });
    } else {
      const n = new Set(blocks.filter((b, k) => b.cg === g && k !== from).map(b => b.ci || 0)).size;
      if (n >= MAX_COLS) return moveBlock(blocks, from, { i: t, where: 'below' }, newGroup);
      const at = (tb.ci || 0) + (target.where === 'right' ? 1 : 0);
      // Skyv kolonnene til høyre og del breddene på nytt
      bl = bl.map(b => b && b.cg === g ? { ...b, ci: (b.ci || 0) >= at ? (b.ci || 0) + 1 : (b.ci || 0), cw: undefined } : b);
      // Sett inn etter siste blokk i kolonnen til venstre for den nye
      let pos = -1;
      bl.forEach((b, k) => { if (b && b.cg === g && (b.ci || 0) < at) pos = k; });
      if (pos < 0) pos = bl.findIndex(b => b && b.cg === g) - 1;
      bl.splice(pos + 1, 0, { ...moved, cg: g, ci: at });
    }
  } else {
    const keep = inGroup(tb) ? { cg: tb.cg, ci: tb.ci || 0 } : {};
    bl.splice(target.where === 'below' ? t + 1 : t, 0, { ...moved, ...keep });
  }
  return normalize(bl.filter(Boolean).map(b => b.cw === undefined && 'cw' in b ? (({ cw, ...r }) => r)(b) : b));
}

// Ny bredde for to naboer (kolonne c og c+1) når skillet mellom dem dras. dx er andelen som flyttes.
export function resize(blocks, g, c, dx, min = 0.08) {
  const seg = segments(blocks).find(s => s.kind === 'cols' && s.g === g); if (!seg) return blocks;
  const w = [...seg.widths], tot = w[c] + w[c + 1];
  w[c] = Math.max(min, Math.min(tot - min, w[c] + dx)); w[c + 1] = tot - w[c];
  return setWidths(blocks, g, w);
}
export function setWidths(blocks, g, widths) {
  const first = new Set();
  return blocks.map(b => {
    if (b.cg !== g) return b;
    const c = b.ci || 0;
    if (first.has(c)) { const { cw, ...r } = b; return r; }
    first.add(c); return { ...b, cw: Math.round(widths[c] * 1000) / 1000 };
  });
}

// n tomme kolonner (en tom tekstblokk i hver)
export function emptyColumns(n, id, g) {
  n = Math.max(2, Math.min(MAX_COLS, n));
  return Array.from({ length: n }, (_, c) => ({ id: id(), type: 'p', text: '', cg: g, ci: c }));
}
