// [[Lenker]] mellom sider, som i Obsidian.
// Lagret form: «[[#<side-id>]]» eller «[[#<side-id>|visningsnavn]]». Navnet hentes fra siden når lenken
// vises, så lenken følger med når siden får nytt navn. Gamle lenker «[[Tittel]]» virker fortsatt, og
// gjøres om til id når tittelen treffer én side entydig (migrateLinks, og når du skriver).
// Fila brukes både av appen (via src/links.js) og av serveren (KI og MCP), så den skal ikke importere noe.
export const LINK_RE = /\[\[([^\]\n|]+)(?:\|([^\]\n]+))?\]\]/g;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').trim().toLowerCase();
const idOf = target => target.trim().startsWith('#') ? target.trim().slice(1) : null;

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
// Bare titler som hører til nøyaktig én side (brukes når lenker gjøres om til id)
export function uniqueIndex(pages) {
  const n = new Map();
  for (const [id, p] of Object.entries(pages)) {
    if (p.trashed || !p.title) continue;
    const k = norm(p.title); n.set(k, n.has(k) ? null : id);
  }
  return n;
}

// Side-id-ene en tekst lenker til (title-lenker slås opp i idx)
export function linkIds(text, idx) {
  const out = [];
  for (const m of String(text || '').matchAll(LINK_RE)) { const id = idOf(m[1]) ?? idx?.get(norm(m[1])); if (id) out.push(id); }
  return out;
}
export const pageLinkIds = (p, idx) => (p.blocks || []).flatMap(b => [...linkIds(b.text, idx), ...linkIds(b.body, idx)]);
// Rå lenkemål (id-er med #, ellers titler) – brukes som signatur for sidekartet
export const pageLinkTargets = p => (p.blocks || []).flatMap(b => [...String(b.text || '').matchAll(LINK_RE), ...String(b.body || '').matchAll(LINK_RE)].map(m => m[1].trim()));

// [[Tittel]] → [[#id]] der resolve(tittel) gir en id
export function toIds(text, resolve) {
  if (!text || !text.includes('[[')) return text;
  return text.replace(LINK_RE, (all, t, alias) => { if (idOf(t)) return all; const id = resolve(t.trim()); return id ? `[[#${id}${alias ? '|' + alias : ''}]]` : all; });
}
// [[#id]] → [[Tittel]] for redigering. Sider som ikke finnes, beholder id-en så teksten går tur-retur.
export function toTitles(text, pages) {
  if (!text || !text.includes('[[#')) return text;
  return text.replace(LINK_RE, (all, t, alias) => { const id = idOf(t), p = id && pages[id]; return p?.title ? `[[${p.title}${alias ? '|' + alias : ''}]]` : all; });
}
// Redigeringstekst tilbake til lagret form: titler som var id-lenker i den lagrede teksten får samme id,
// andre titler får id bare hvis de er entydige.
export function fromEdit(edited, stored, pages, uniq = uniqueIndex(pages)) {
  const known = new Map();
  for (const m of String(stored || '').matchAll(LINK_RE)) { const id = idOf(m[1]); if (id && pages[id]?.title) known.set(norm(pages[id].title), id); }
  return toIds(edited, t => known.get(norm(t)) ?? uniq.get(norm(t)) ?? null);
}
// ---------- KI ----------
// Det KI-en ser: [[#id]] → [[Tittel]] og [[#id|navn]] → [[Tittel|navn]], så den ser sidenavn og ikke id-er.
// Lenker til slettede sider blir vanlig tekst med en merknad, så KI-en ikke lenker til dem på nytt.
export function forAi(text, pages = {}) {
  if (text == null || !String(text).includes('[[#')) return text;
  return String(text).replace(LINK_RE, (all, t, alias) => {
    const id = idOf(t); if (!id) return all;
    const p = pages[id], name = String(p?.title || '').trim(), a = alias?.trim();
    if (!p || p.trashed) return `${a || name || 'Lenke'} (slettet side)`;
    if (!name) return a || 'Uten tittel';
    return `[[${name}${a && a !== name ? '|' + a : ''}]]`;
  });
}
// KI-tekst tilbake til lagret form, som når en side lastes: entydige titler blir [[#id]], tvetydige og
// ukjente blir stående. «sent» er den lagrede teksten KI-en fikk; titler som var id-lenker der, får samme id.
export const fromAi = (text, pages = {}, sent = '', uniq = uniqueIndex(pages)) => text == null ? text : fromEdit(String(text), sent, pages, uniq);
// En side som ren tekst for KI-en: tittel og blokkene, med lenker som titler
export const pageForAi = (p, pages = {}) => [p.title, ...(p.blocks || []).map(b => [b.text, b.body].filter(Boolean).join('\n'))].filter(Boolean).map(s => forAi(s, pages)).join('\n');

// Ren visningstekst (for søk, utdrag og eksport): lenker blir navnet eller visningsnavnet
export function linkText(text, pages) {
  return String(text ?? '').replace(LINK_RE, (_, t, alias) => { if (alias) return alias.trim(); const id = idOf(t); return id ? (pages[id]?.title || 'Slettet side') : t.trim(); });
}
// Fjerner lenkene til en side og lar teksten stå igjen
export function unlinkPage(text, id, pages) {
  return String(text ?? '').replace(LINK_RE, (all, t, alias) => idOf(t) === id ? (alias || pages[id]?.title || '').trim() : all);
}

// Gjør om alle gamle [[Tittel]]-lenker i arbeidsområdet til id når tittelen er entydig. Endrer ikke p.t.
export function migrateLinks(pages) {
  const uniq = uniqueIndex(pages); let changed = false;
  const fix = s => { const n = toIds(s, t => uniq.get(norm(t)) ?? null); if (n !== s) changed = true; return n; };
  const out = {};
  for (const [id, p] of Object.entries(pages)) {
    if (!(p.blocks || []).some(b => String(b.text || '').includes('[[') || String(b.body || '').includes('[['))) { out[id] = p; continue; }
    out[id] = { ...p, blocks: p.blocks.map(b => { const text = fix(b.text), body = b.body == null ? b.body : fix(b.body); return text === b.text && body === b.body ? b : { ...b, text, ...(b.body == null ? {} : { body }) }; }) };
  }
  return changed ? out : pages;
}

// HTML for et avsnitt der [[lenker]] blir klikkbare. Lenker til sider som ikke finnes (navnelenker) er dempet,
// lenker til slettede sider (id-lenker) er døde: grå og gjennomstreket.
export function linkHtml(text, idx, pages = {}) {
  let out = '', last = 0;
  for (const m of String(text || '').matchAll(LINK_RE)) {
    out += esc(text.slice(last, m.index));
    const pid = idOf(m[1]);
    if (pid) {
      const p = pages[pid], dead = !p || p.trashed;
      out += `<a class="wikilink${dead ? ' dead' : ''}" data-link="#${esc(pid)}" href="#page=${esc(pid)}"${dead ? ' title="Siden er slettet"' : ''}>${esc((m[2] || p?.title || 'Slettet side').trim() || 'Uten tittel')}</a>`;
    } else {
      const id = idx.get(norm(m[1]));
      out += `<a class="wikilink${id ? '' : ' missing'}" data-link="${esc(m[1].trim())}" href="#page=${id || ''}">${esc((m[2] || m[1]).trim())}</a>`;
    }
    last = m.index + m[0].length;
  }
  return out + esc(String(text || '').slice(last));
}

// Sider som lenker til en side (med id eller tittel), og sider som bare nevner tittelen i teksten
export function backlinks(pages, id, idx = titleIndex(pages)) {
  const p = pages[id]; if (!p) return { linked: [], mentions: [] };
  const t = norm(p.title), linked = [], mentions = [];
  for (const [k, q] of Object.entries(pages)) {
    if (k === id || q.trashed) continue;
    if (pageLinkIds(q, idx).includes(id)) linked.push(k);
    else if (t.length > 4 && (q.blocks || []).some(b => norm(String(b.text || '').replace(LINK_RE, ' ')).includes(t))) mentions.push(k);
  }
  return { linked, mentions };
}
// Blokken i siden «from» som lenker til «id» (for utdraget under «Lenket fra»)
export const linkingBlock = (from, id, idx) => (from.blocks || []).find(b => linkIds(b.text, idx).includes(id));
