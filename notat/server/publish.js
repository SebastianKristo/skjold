// Side → HTML for publiserte sider (/p/<adresse>): kolonner, matte (KaTeX på serveren) og [[lenker]].
// Matteparseren er den samme som i appen (src/math.js); serveren bygges for seg, så den ligger her også.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import katex from 'katex';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function parseMath(s) {
  s = String(s ?? '');
  const out = []; let buf = '', i = 0;
  const flush = () => { if (buf) { out.push({ t: 'text', v: buf }); buf = ''; } };
  while (i < s.length) {
    const c = s[i];
    if (c === '\\' && s[i + 1] === '$') { buf += '$'; i += 2; continue; }
    if (c === '$' && s[i + 1] === '$') {
      const j = s.indexOf('$$', i + 2);
      if (j > i + 2 && s.slice(i + 2, j).trim()) { flush(); out.push({ t: 'math', v: s.slice(i + 2, j).trim(), display: true }); i = j + 2; continue; }
      buf += '$$'; i += 2; continue;
    }
    if (c === '$' && s[i + 1] && !/\s/.test(s[i + 1])) {
      let j = i + 1, found = -1;
      while (j < s.length && s[j] !== '\n') {
        if (s[j] === '\\') { j += 2; continue; }
        if (s[j] === '$') { if (s[j + 1] !== '$' && !/\s/.test(s[j - 1]) && !/\d/.test(s[j + 1] || '')) found = j; break; }
        j++;
      }
      if (found > i + 1) { flush(); out.push({ t: 'math', v: s.slice(i + 1, found), display: false }); i = found + 1; continue; }
    }
    buf += c; i++;
  }
  flush();
  return out;
}

export function tex(src, display) {
  try { return katex.renderToString(String(src ?? ''), { displayMode: !!display, throwOnError: true, strict: 'ignore', trust: false }); }
  catch { return null; }
}

// [[Tittel]], [[#side-id]] og [[…|tekst]] blir vanlig tekst på en publisert side (id-lenker får sidens navn)
let titles = {};
const unlink = s => String(s ?? '').replace(/\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g, (_, a, b) => { if (b) return b.trim(); a = a.trim(); return a.startsWith('#') ? (titles[a.slice(1)] || 'Slettet side') : a; });

// Tekst med inline- og blokkmatte. Ugyldig LaTeX vises som skrevet.
export function inline(text) {
  return parseMath(text).map(p => {
    if (p.t === 'text') return esc(unlink(p.v)).replace(/\n/g, '<br>');
    const h = tex(p.v, p.display);
    const raw = esc((p.display ? '$$' : '$') + p.v + (p.display ? '$$' : '$'));
    return h ? (p.display ? `<span class="mdisp">${h}</span>` : h) : raw;
  }).join('');
}

function block(b, n) {
  const t = inline(b.text);
  switch (b.type) {
    case 'h': return `<h2>${t}</h2>`;
    case 'h2': return `<h3>${t}</h3>`;
    case 'h3': return `<h4>${t}</h4>`;
    case 'li': return `<ul><li>${t}</li></ul>`;
    case 'ol': return `<ol start="${n}"><li>${t}</li></ol>`;
    case 'todo': return `<p class="todo">${b.done ? '☑' : '☐'} ${b.done ? `<s>${t}</s>` : t}</p>`;
    case 'quote': return `<blockquote>${t}</blockquote>`;
    case 'callout': return `<div class="callout">${esc(b.icon || '💡')} ${t}</div>`;
    case 'math': { const h = String(b.text || '').trim() ? tex(b.text, true) : ''; return `<div class="math${h ? ' k' : ''}">${h || esc(b.text)}</div>`; }
    case 'code': return `<pre><code>${esc(b.text)}</code></pre>`;
    case 'toggle': return `<details><summary>${t}</summary><p>${inline(b.body)}</p></details>`;
    case 'divider': return '<hr>';
    case 'image': return b.url ? `<img src="${esc(b.url)}" alt="${esc(b.text)}">` : '';
    case 'pagelink': case 'dbview': case 'synced': case 'button': return '';
    default: return t ? `<p>${t}</p>` : '';
  }
}

// Blokker i kolonner (cg/ci) tegnes side om side; resten etter hverandre
export function blocksHtml(blocks = []) {
  const out = [];
  let n = 0;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i] || {};
    n = b.type === 'ol' ? n + 1 : 0;
    if (b.cg == null) { out.push(block(b, n)); continue; }
    const cols = [];
    let j = i;
    while (j < blocks.length && blocks[j]?.cg === b.cg) { const c = blocks[j].ci || 0; (cols[c] = cols[c] || []).push(blocks[j]); j++; }
    const list = cols.filter(Boolean);
    const w = list.map(l => l.map(x => x.cw).find(x => typeof x === 'number' && x > 0) || 1 / list.length);
    out.push(`<div class="cols">${list.map((l, k) => `<div class="col" style="flex:${(+w[k]).toFixed(3)} 1 0">${l.map(x => block(x, 0)).join('\n')}</div>`).join('')}</div>`);
    i = j - 1;
  }
  return out.join('\n');
}

const hasTex = page => (page.blocks || []).some(b => b.type === 'math' || /\$/.test(b.text || '') || /\$/.test(b.body || ''));

export function pageHtml(page, { title, indexable, pages = {} }) {
  titles = Object.fromEntries(Object.entries(pages).filter(([, p]) => !p?.trashed).map(([id, p]) => [id, p.title || 'Uten tittel']));
  const icon = page.icon && !['doc', 'db'].includes(page.icon) && !/^(\{|i:|u:)/.test(String(page.icon)) ? esc(page.icon) : '';
  return `<!doctype html><html lang="no"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>${indexable ? '' : '<meta name="robots" content="noindex">'}${hasTex(page) ? '\n<link rel="stylesheet" href="/p/_katex/katex.min.css">' : ''}
<style>:root{color-scheme:light dark}body{margin:0;font:17px/1.65 Sora,-apple-system,system-ui,sans-serif;background:#fff;color:#1c1c1d}a{color:#80590f}code,pre{font-family:'IBM Plex Mono',ui-monospace,monospace}
@media(prefers-color-scheme:dark){body{background:#0b0b0c;color:#f2f2ee}a{color:#f0c46a}.callout,.math,pre{background:#141415!important}}
main{max-width:720px;margin:0 auto;padding:56px 24px}.cover{height:200px;background-size:cover;background-position:center}.icon{font-size:56px}h1{font-size:36px;margin:8px 0 24px}
.callout{background:#f1f1ef;border-radius:8px;padding:14px 16px;margin:10px 0}.math{background:#f7f7f5;border-radius:8px;padding:16px;text-align:center;font:italic 21px Georgia,serif;overflow-x:auto}.math.k{font:inherit;background:none!important}
.mdisp{display:block;text-align:center;margin:8px 0;overflow-x:auto}pre{background:#f7f7f5;border-radius:8px;padding:12px 16px;overflow-x:auto;font-size:14px}
.cols{display:flex;gap:46px;align-items:flex-start}.col{min-width:0}@media(max-width:640px){.cols{flex-direction:column;gap:0}.col{flex:none!important;width:100%}}
@media print{body{background:#fff;color:#1c1c1d}main{padding:0}.math,.mdisp,.katex-display,pre,img{break-inside:avoid;page-break-inside:avoid}h2,h3,h4{break-after:avoid}.math,pre,.callout{background:#f7f7f5!important}}
blockquote{border-left:3px solid currentColor;margin:10px 0;padding-left:14px}img{max-width:100%;border-radius:8px}footer{margin-top:48px;font-size:13px;opacity:.6}footer b{font-weight:600;letter-spacing:.2em}footer span{color:#d9a441}</style></head>
<body>${page.cover ? `<div class="cover" style="background:${esc(page.cover)};background-size:cover;background-position:center"></div>` : ''}<main>${icon ? `<div class="icon">${icon}</div>` : ''}<h1>${esc(page.title || 'Uten tittel')}</h1>
${blocksHtml(page.blocks)}<footer>Publisert med <b>SKJOLD</b> <span>Notat</span></footer></main></body></html>`;
}

// KaTeX-stilen og skriftene, servert fra serveren selv (ingen CDN)
const KATEX_DIR = path.join(path.dirname(createRequire(import.meta.url).resolve('katex/package.json')), 'dist');
const TYPES = { '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };
export function katexAsset(name) {
  if (!/^(katex\.min\.css|fonts\/KaTeX_[\w-]+\.(woff2|woff|ttf))$/.test(name)) return null;
  const file = path.join(KATEX_DIR, name);
  if (!file.startsWith(KATEX_DIR + path.sep) || !fs.existsSync(file)) return null;
  return { type: TYPES[path.extname(file)], body: fs.readFileSync(file) };
}
