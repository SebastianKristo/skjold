// [[Lenker]] mellom sider, som i Obsidian. Teksten lagres som «[[Tittel]]» eller «[[Tittel|visningsnavn]]».
export const LINK_RE = /\[\[([^\]\n|]+)(?:\|([^\]\n]+))?\]\]/g;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').trim().toLowerCase();

// Tittel (små bokstaver) → side-id. Vanlige sider går foran rader i databaser med samme navn.
export function titleIndex(pages) {
  const m = new Map();
  for (const [id, p] of Object.entries(pages)) {
    if (p.trashed || !p.title) continue;
    const k = norm(p.title), cur = m.get(k);
    if (!cur || (pages[cur].rowOf && !p.rowOf)) m.set(k, id);
  }
  return m;
}
export const linkTargets = text => [...String(text || '').matchAll(LINK_RE)].map(m => m[1].trim());
export const pageLinkTitles = p => (p.blocks || []).flatMap(b => [...linkTargets(b.text), ...linkTargets(b.body)]);

// HTML for et avsnitt der [[lenker]] blir klikkbare. Lenker til sider som ikke finnes, vises dempet.
export function linkHtml(text, idx) {
  let out = '', last = 0;
  for (const m of String(text || '').matchAll(LINK_RE)) {
    out += esc(text.slice(last, m.index));
    const id = idx.get(norm(m[1]));
    out += `<a class="wikilink${id ? '' : ' missing'}" data-link="${esc(m[1].trim())}" href="#page=${id || ''}">${esc((m[2] || m[1]).trim())}</a>`;
    last = m.index + m[0].length;
  }
  return out + esc(String(text || '').slice(last));
}

// Sider som lenker til en tittel med [[ ]], og sider som bare nevner den i teksten
export function backlinks(pages, id) {
  const p = pages[id]; if (!p?.title) return { linked: [], mentions: [] };
  const t = norm(p.title), linked = [], mentions = [];
  for (const [k, q] of Object.entries(pages)) {
    if (k === id || q.trashed) continue;
    if (pageLinkTitles(q).some(x => norm(x) === t)) linked.push(k);
    else if (t.length > 4 && (q.blocks || []).some(b => norm(b.text).includes(t))) mentions.push(k);
  }
  return { linked, mentions };
}
