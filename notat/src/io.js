import { toTitles, linkText } from './links.js';
import { parseMath, renderTex, loadKatex } from './math.js';
import katexCss from 'katex/dist/katex.min.css?url';
import { Utskrift } from './native.js';
// Import og eksport: Markdown, Obsidian-hvelv, Notion-ZIP, JSON og PDF (utskrift).
const rid = () => Math.random().toString(36).slice(2, 9);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Markdown → blokker ----------
export function mdToBlocks(md) {
  const out = [], lines = String(md).replace(/\r/g, '').split('\n'); let para = [], inCode = false, code = [];
  const flush = () => { const t = para.join(' ').trim(); if (t) out.push({ id: rid(), type: 'p', text: clean(t) }); para = []; };
  const clean = t => t.replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (_, a, b) => b || a).replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/(^|\W)\*([^*]+)\*/g, '$1$2').replace(/`([^`]+)`/g, '$1');
  for (const raw of lines) {
    const l = raw.trimEnd();
    if (/^```/.test(l)) { if (inCode) { out.push({ id: rid(), type: 'callout', icon: '⌨️', text: code.join('\n') }); code = []; } else flush(); inCode = !inCode; continue; }
    if (inCode) { code.push(raw); continue; }
    let m;
    if (!l.trim()) { flush(); continue; }
    if ((m = l.match(/^(#{1,6})\s+(.*)/))) { flush(); out.push({ id: rid(), type: 'h', text: clean(m[2]) }); continue; }
    if ((m = l.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)/))) { flush(); out.push({ id: rid(), type: 'todo', text: clean(m[2]), done: m[1] !== ' ' }); continue; }
    if ((m = l.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)/))) { flush(); out.push({ id: rid(), type: 'li', text: clean(m[1]) }); continue; }
    if ((m = l.match(/^>\s?(.*)/))) { flush(); out.push({ id: rid(), type: 'quote', text: clean(m[1]) }); continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(l.trim())) { flush(); out.push({ id: rid(), type: 'divider', text: '' }); continue; }
    if ((m = l.match(/^\$\$(.*)\$\$$/))) { flush(); out.push({ id: rid(), type: 'math', text: m[1] }); continue; }
    if ((m = l.match(/^!\[([^\]]*)\]\(([^)]+)\)/))) { flush(); if (/^(https?:|data:)/.test(m[2])) out.push({ id: rid(), type: 'image', url: m[2], text: m[1] }); continue; }
    para.push(l.trim());
  }
  flush();
  return out.length ? out : [{ id: rid(), type: 'p', text: '' }];
}

// ---------- Blokker → Markdown / HTML ----------
export function pageToMd(p, pages = {}) {
  const lines = [`# ${p.title || 'Uten tittel'}`, ''];
  for (const b of p.blocks || []) {
    const t = toTitles(b.text || '', pages);
    lines.push({ h: `## ${t}`, h2: `### ${t}`, h3: `#### ${t}`, ol: `1. ${t}`, code: '```\n' + t + '\n```', li: `- ${t}`, todo: `- [${b.done ? 'x' : ' '}] ${t}`, quote: `> ${t}`, callout: `> ${b.icon || '💡'} ${t}`, math: t.includes('\n') ? `$$\n${t}\n$$` : `$$${t}$$`, divider: '---', toggle: `<details><summary>${t}</summary>\n\n${b.body || ''}\n</details>`, image: `![${t}](${b.url || ''})` }[b.type] ?? t);
    if (!['li', 'todo', 'ol'].includes(b.type)) lines.push('');
  }
  return lines.join('\n');
}
// Tekst med $…$ og $$…$$ som ferdig KaTeX (når KaTeX er lastet; ellers som skrevet). Lenker blir navnet.
function richText(text, pages) {
  return parseMath(linkText(text, pages)).map(x => {
    if (x.t === 'text') return esc(x.v).replace(/\n/g, '<br>');
    const r = renderTex(x.v, x.display), raw = esc((x.display ? '$$' : '$') + x.v + (x.display ? '$$' : '$'));
    return r?.html ? (x.display ? `<span class="mdisp">${r.html}</span>` : r.html) : raw;
  }).join('');
}
function mathBlock(tex) {
  const r = String(tex || '').trim() ? renderTex(tex, true) : null;
  return r?.html ? `<div class="math k">${r.html}</div>` : `<div class="math">${esc(tex)}</div>`;
}
export function blocksToHtml(p, fileUrl = u => u, pages = {}) {
  let n = 0;
  return (p.blocks || []).map(b => {
    const t = richText(b.text, pages);
    n = b.type === 'ol' ? n + 1 : 0;
    switch (b.type) {
      case 'h': return `<h2>${t}</h2>`;
      case 'h2': return `<h3>${t}</h3>`;
      case 'h3': return `<h4>${t}</h4>`;
      case 'li': return `<ul><li>${t}</li></ul>`;
      case 'ol': return `<ol start="${n}"><li>${t}</li></ol>`;
      case 'todo': return `<p>${b.done ? '☑' : '☐'} ${b.done ? `<s>${t}</s>` : t}</p>`;
      case 'quote': return `<blockquote>${t}</blockquote>`;
      case 'callout': return `<div class="callout">${esc(b.icon || '💡')} ${t}</div>`;
      case 'math': return mathBlock(b.text);
      case 'code': return `<pre><code>${esc(b.text)}</code></pre>`;
      case 'toggle': return `<details open><summary>${t}</summary><p>${richText(b.body, pages)}</p></details>`;
      case 'divider': return '<hr>';
      case 'image': return b.url ? `<img src="${esc(fileUrl(b.url))}" alt="${esc(linkText(b.text, pages))}">` : '';
      case 'pagelink': case 'dbview': case 'synced': case 'button': return '';
      default: return t ? `<p>${t}</p>` : '';
    }
  }).join('\n');
}
// Utskrift/PDF. Ligninger skal ikke deles over to sider, og en overskrift skal ikke stå alene nederst.
export const PRINT_CSS = `body{font:15px/1.6 -apple-system,'IBM Plex Sans',system-ui,sans-serif;color:#2b2a27;margin:0;background:#fff}main{max-width:720px;margin:0 auto;padding:40px 24px}
h1{font-size:32px;margin:6px 0 18px}h2,h3,h4{break-after:avoid}.callout{background:#f1f1ef;border-radius:8px;padding:12px 14px;margin:8px 0}
.math{background:#f7f7f5;border-radius:8px;padding:14px;text-align:center;font:italic 19px Georgia,serif}.math.k{background:none;font:inherit;padding:6px 0}
.math,.mdisp,.katex-display,img,pre{break-inside:avoid;page-break-inside:avoid}.mdisp{display:block;text-align:center;margin:8px 0}.katex{font-size:1.08em}
pre{background:#f7f7f5;border-radius:8px;padding:12px 14px;white-space:pre-wrap;font:13px 'IBM Plex Mono',ui-monospace,monospace}
blockquote{border-left:3px solid #2b2a27;margin:8px 0;padding-left:14px}img{max-width:100%}.icon{font-size:44px}section{break-after:page}section:last-child{break-after:auto}
@page{margin:16mm 14mm}@media print{main{padding:0;max-width:none}}`;
// HTML-dokumentet for utskrift. katexHref er adressen til KaTeX-stilen (med skriftene ved siden av).
export function printHtml(pages, { fileUrl = u => u, all = {}, katexHref = '' } = {}) {
  const tex = pages.some(p => (p.blocks || []).some(b => b.type === 'math' || /\$/.test(b.text || '') || /\$/.test(b.body || '')));
  return `<!doctype html><html lang="no"><head><meta charset="utf-8"><title>${esc(pages.length === 1 ? pages[0].title || 'Uten tittel' : 'Skjold Notat')}</title>${tex && katexHref ? `<link rel="stylesheet" href="${esc(katexHref)}">` : ''}<style>${PRINT_CSS}</style></head><body>${pages.map(p =>
    `<section><main>${p.icon && !/^(doc|db|i:|u:|\{)/.test(p.icon) ? `<div class="icon">${esc(p.icon)}</div>` : ''}<h1>${esc(p.title || 'Uten tittel')}</h1>${blocksToHtml(p, fileUrl, all)}</main></section>`).join('')}</body></html>`;
}
// Venter til stilark og skrifter (KaTeX) er lastet, så matten er ferdig tegnet når utskriften starter
export async function whenPrintReady(doc, timeout = 8000) {
  const sheets = [...doc.querySelectorAll('link[rel="stylesheet"]')].map(l => l.sheet ? null : new Promise(ok => { l.onload = l.onerror = ok; }));
  const ready = (async () => {
    await Promise.all(sheets.filter(Boolean));
    void doc.body?.offsetHeight; // tvinger oppsett, så skriftene som trengs begynner å lastes
    await doc.fonts?.ready;
    await new Promise(ok => (doc.defaultView || window).requestAnimationFrame(() => ok()));
  })();
  await Promise.race([ready, new Promise(ok => setTimeout(ok, timeout))]);
}
// Utskrift og PDF. Tre veier:
// - Mac-appen: Electron tegner siden i et skjult vindu og viser utskriftsdialogen, eller lagrer PDF direkte (printToPDF).
// - iPhone, iPad og Android: siden legges inn i appvisningen (bare synlig i utskrift), og systemets utskriftsvindu
//   åpnes. Der kan den også lagres som PDF. window.print og nye vinduer virker ikke i appvisningen.
// - Nettleseren: et nytt vindu med siden og utskriftsdialogen (der kan du lagre som PDF).
// pdf: true betyr «Eksporter som PDF» (Mac-appen lagrer filen; andre steder er det samme dialog).
// Gir false bare når nettleseren blokkerte vinduet.
export function printPages(pages, fileUrl, all = {}, { pdf = false } = {}) {
  const title = pages.length === 1 ? pages[0].title || 'Uten tittel' : 'Skjold Notat';
  const build = async () => { await loadKatex().catch(() => null); return printHtml(pages, { fileUrl, all, katexHref: new URL(katexCss, location.href).href }); };
  if (window.margDesktop?.print) {
    build().then(html => window.margDesktop.print({ html, title, pdf })).catch(e => console.warn('Utskrift', e));
    return true;
  }
  if (window.Capacitor?.isNativePlatform?.()) { build().then(html => printInApp(html, title)).catch(e => console.warn('Utskrift', e)); return true; }
  const w = window.open('', '_blank'); if (!w) return false;
  w.document.write('<!doctype html><meta charset="utf-8"><title>Skjold Notat</title><p style="font:14px system-ui;color:#666;text-align:center;padding:40px">Gjør klar utskriften …</p>');
  (async () => {
    const html = await build();
    w.document.open();
    w.document.write(html);
    w.document.close();
    await whenPrintReady(w.document);
    w.focus(); w.print();
  })();
  return true;
}

// Mobilappene: siden legges i #utskrift, som bare vises i utskrift. Den blir liggende til neste utskrift,
// fordi Android og iOS tegner sidene først når forhåndsvisningen lages (og på nytt hvis papiret endres).
// KaTeX-stilen er allerede lastet i appen (loadKatex), så matten ser lik ut.
async function printInApp(html, title) {
  document.getElementById('utskrift')?.remove();
  document.getElementById('utskrift-stil')?.remove();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const box = document.createElement('div'); box.id = 'utskrift';
  box.innerHTML = doc.body.innerHTML;
  const style = document.createElement('style'); style.id = 'utskrift-stil';
  style.textContent = `#utskrift{display:none}
@media print{
html,body{height:auto!important;overflow:visible!important;background:#fff!important}
body>*:not(#utskrift){display:none!important}
#utskrift{display:block!important}
${PRINT_CSS.replace(/(^|\})\s*body\{/g, '$1#utskrift{').replace(/@media print\{(.*)\}$/s, '$1')}
}`;
  document.head.appendChild(style); document.body.appendChild(box);
  await whenPrintReady(document);
  const old = document.title; document.title = title;
  try { await Utskrift.skrivUt({ navn: title }); } finally { document.title = old; }
}

// ---------- ZIP (lagring uten komprimering, lesing med deflate) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function makeZip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  for (const [name, content] of files) {
    const n = enc.encode(name), d = typeof content === 'string' ? enc.encode(content) : content, crc = crc32(d);
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    parts.push(new Uint8Array(h.buffer), n, d);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), n); off += 30 + n.length + d.length;
  }
  const size = central.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
export async function readZip(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer()), dv = new DataView(buf.buffer), out = [];
  let e = buf.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Ikke en ZIP-fil');
  let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true), dec = new TextDecoder();
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    if (name.endsWith('/')) continue;
    const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), raw = buf.subarray(start, start + csize);
    out.push({ name, read: async () => method === 0 ? raw : new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) });
  }
  return out;
}
// Lagrer en fil. I nettleseren og Mac-appen som en nedlasting (Mac-appen spør hvor den skal lagres).
// Mobilappene kan ikke laste ned: der lagres filen midlertidig og deles med delingsarket («Arkiver i Filer», Drive …).
export const download = (blob, name) => {
  if (window.Capacitor?.isNativePlatform?.()) return shareFile(blob, name).catch(e => console.warn('Deling', e));
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
async function shareFile(blob, name) {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
  const data = await new Promise((ok, err) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = err; r.readAsDataURL(blob); });
  const { uri } = await Filesystem.writeFile({ path: name.replace(/[\\/:*?"<>|]+/g, '-'), data, directory: Directory.Cache });
  await Share.share({ title: name, files: [uri] }).catch(e => { if (!/cancel/i.test(e?.message || '')) throw e; });
}

// ---------- Import ----------
// files: [{ path: 'Mappe/Under/Side.md', text }]. Mapper blir sider med undersider.
export function importMarkdownFiles(files, { stripNotionIds = false } = {}) {
  const pages = {}, folderPage = {}, roots = [];
  const title = s => { let t = s.replace(/\.md$/i, ''); if (stripNotionIds) t = t.replace(/\s+[0-9a-f]{32}$/i, ''); return t; };
  const ensureFolder = parts => {
    if (!parts.length) return null;
    const key = parts.join('/'); if (folderPage[key] !== undefined) return folderPage[key];
    const parent = ensureFolder(parts.slice(0, -1));
    // Notion: «Side abc.md» og mappen «Side abc/» hører sammen
    const existing = Object.entries(pages).find(([, p]) => p._path === key);
    if (existing) return (folderPage[key] = existing[0]);
    const id = 'p' + rid(); pages[id] = { icon: 'i:mappe:grå', title: title(parts[parts.length - 1]), props: [], blocks: [{ id: rid(), type: 'p', text: '' }], parent, t: Date.now(), _path: key };
    if (!parent) roots.push(id);
    return (folderPage[key] = id);
  };
  for (const f of files.sort((a, b) => a.path.split('/').length - b.path.split('/').length || a.path.localeCompare(b.path))) {
    const parts = f.path.split('/').filter(Boolean), file = parts.pop();
    if (/^\./.test(file) || parts.some(p => p.startsWith('.'))) continue;
    const parent = ensureFolder(parts), blocks = mdToBlocks(f.text);
    let t = title(file);
    if (blocks[0]?.type === 'h' && blocks[0].text === t) blocks.shift();
    const key = [...parts, file.replace(/\.md$/i, '')].join('/');
    const id = 'p' + rid(); pages[id] = { icon: 'doc', title: t, props: [], blocks: blocks.length ? blocks : [{ id: rid(), type: 'p', text: '' }], parent, t: Date.now(), _path: key };
    if (!parent) roots.push(id);
  }
  for (const p of Object.values(pages)) delete p._path;
  return { pages, roots };
}
export async function filesFromZip(blob) {
  const entries = await readZip(blob), files = [], dec = new TextDecoder();
  for (const e of entries) if (/\.md$/i.test(e.name)) files.push({ path: e.name, text: dec.decode(await e.read()) });
  return files;
}
