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

// Gjengivelsen trenger litt kontekst: sidenavn for [[#id]], hvilke sider som kan lenkes til (publiserte undersider),
// hvordan bilder hentes (via publiseringstokenet) og hvordan databaser tegnes. Settes av pageHtml for hver side.
const SAFE_URL = /^(https?:\/\/|\/api\/files\/[\w-]+$|data:image\/(png|jpe?g|gif|webp);base64,)/i;
const baseCtx = () => ({ titles: {}, link: () => null, linkTitle: () => null, file: u => SAFE_URL.test(String(u || '')) ? String(u) : null, db: () => '', heads: [] });
let ctx = baseCtx();

// [[Tittel]], [[#side-id]] og [[…|tekst]]: lenke når målet er publisert sammen med siden, ellers vanlig tekst
// (id-lenker får sidens navn, slik leseren ser dem i appen).
const LINK = /\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g;
function links(s) {
  let out = '', last = 0;
  for (const m of String(s ?? '').matchAll(LINK)) {
    out += esc(s.slice(last, m.index)); last = m.index + m[0].length;
    const a = m[1].trim(), id = a.startsWith('#') ? a.slice(1) : null;
    const label = m[2] ? m[2].trim() : id ? (ctx.titles[id] || 'Slettet side') : a;
    const href = id ? ctx.link(id) : ctx.linkTitle(a);
    out += href ? `<a href="${esc(href)}">${esc(label)}</a>` : esc(label);
  }
  return out + esc(String(s ?? '').slice(last));
}

// Tekst med inline- og blokkmatte. Ugyldig LaTeX vises som skrevet.
export function inline(text) {
  return parseMath(text).map(p => {
    if (p.t === 'text') return links(p.v).replace(/\n/g, '<br>');
    const h = tex(p.v, p.display);
    const raw = esc((p.display ? '$$' : '$') + p.v + (p.display ? '$$' : '$'));
    return h ? (p.display ? `<span class="mdisp">${h}</span>` : h) : raw;
  }).join('');
}

const plain = s => String(s ?? '').replace(LINK, (_, a, b) => b || a).replace(/\$+/g, '').trim();
function heading(tag, b, t) {
  const id = 'h-' + (ctx.heads.length + 1);
  ctx.heads.push({ id, level: tag === 'h2' ? 1 : tag === 'h3' ? 2 : 3, text: plain(b.text) || 'Uten tittel' });
  return `<${tag} id="${id}">${t}</${tag}>`;
}

function block(b, n) {
  const t = inline(b.text);
  switch (b.type) {
    case 'h': return heading('h2', b, t);
    case 'h2': return heading('h3', b, t);
    case 'h3': return heading('h4', b, t);
    case 'li': return `<ul><li>${t}</li></ul>`;
    case 'ol': return `<ol start="${n}"><li>${t}</li></ol>`;
    case 'todo': return `<p class="todo"><span class="box${b.done ? ' on' : ''}" aria-hidden="true"></span>${b.done ? `<s>${t}</s>` : t}</p>`;
    case 'quote': return `<blockquote>${t}</blockquote>`;
    case 'callout': return `<div class="callout"><span>${esc(String(b.icon || '💡').slice(0, 8))}</span><div>${t}</div></div>`;
    case 'math': { const h = String(b.text || '').trim() ? tex(b.text, true) : ''; return `<div class="math${h ? ' k' : ''}">${h || esc(b.text)}</div>`; }
    case 'code': return `<pre><code>${esc(b.text)}</code></pre>`;
    case 'toggle': return `<details><summary>${t}</summary><p>${inline(b.body)}</p></details>`;
    case 'divider': return '<hr>';
    case 'image': { const src = ctx.file(b.url); return src ? `<figure><img src="${esc(src)}" alt="${esc(b.text)}" loading="lazy">${b.text ? `<figcaption>${esc(b.text)}</figcaption>` : ''}</figure>` : ''; }
    case 'pagelink': { const href = ctx.link(b.ref); return href ? `<a class="sub" href="${esc(href)}">${iconHtml(ctx.pageOf?.(b.ref)?.icon) || '📄'}<span>${esc(ctx.titles[b.ref] || 'Uten tittel')}</span></a>` : ''; }
    case 'dbview': return ctx.db(b) || '';
    case 'synced': case 'button': return '';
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

// Ikon: emoji, eller et opplastet bilde (u:/api/files/…) via fil-adressen. Innebygde ikoner (doc/db/{…}) vises ikke.
function iconHtml(icon) {
  const s = String(icon || '');
  if (!s || ['doc', 'db'].includes(s) || s.startsWith('{') || s.startsWith('i:')) return '';
  if (s.startsWith('u:')) { const src = ctx.file(s.slice(2)); return src ? `<img class="ic" src="${esc(src)}" alt="">` : ''; }
  return esc(s.slice(0, 16));
}
// Forsidebilde: fargeoverganger og farger som de er, opplastede bilder via fil-adressen. Alt annet droppes (ingen CSS-injeksjon).
export function coverStyle(cover) {
  const c = String(cover || '').trim();
  const m = c.match(/^url\("?(\/api\/files\/[\w-]+)"?\)$/);
  if (m) { const src = ctx.file(m[1]); return src && /^[\w/%.:-]+$/.test(src) ? `background-image:url('${src}')` : ''; }
  if (/^(linear-gradient|radial-gradient)\([#\w\s,.%()-]+\)$/.test(c) || /^#[0-9a-f]{3,8}$/i.test(c)) return `background:${c}`;
  return '';
}

const nbDate = ms => new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Oslo' }).format(new Date(ms));

// Stilen for publiserte sider: Skjold-merkevaren (Sora, IBM Plex Mono, Skjold-gull), lys og mørk, responsiv.
const CSS = `:root{color-scheme:light dark;--bg:#fbfaf7;--fg:#1c1c1d;--muted:#6b6a66;--line:#e7e4dc;--s1:#f3f1ea;--accent:#80590f;--gold:#d9a441}
@media(prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#0b0b0c;--fg:#f2f2ee;--muted:#9a9890;--line:#232325;--s1:#141415;--accent:#f0c46a}}
:root[data-theme=dark]{--bg:#0b0b0c;--fg:#f2f2ee;--muted:#9a9890;--line:#232325;--s1:#141415;--accent:#f0c46a}
*{box-sizing:border-box}body{margin:0;font:17px/1.7 Sora,-apple-system,system-ui,sans-serif;background:var(--bg);color:var(--fg);-webkit-font-smoothing:antialiased}
a{color:var(--accent);text-underline-offset:3px}code,pre,.mono{font-family:'IBM Plex Mono',ui-monospace,monospace}
.top{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:12px;padding:10px 16px;background:color-mix(in srgb,var(--bg) 88%,transparent);backdrop-filter:blur(12px);border-bottom:1px solid var(--line);font-size:14px}
.top .crumbs{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--muted)}.top .crumbs a{color:inherit;text-decoration:none}.top .crumbs a:hover{color:var(--fg)}
.theme{border:0;background:var(--s1);color:var(--fg);width:34px;height:34px;border-radius:50%;cursor:pointer;font:inherit;font-size:15px}
.wrap{display:flex;justify-content:center;gap:48px;padding:0 16px}main{width:100%;max-width:720px;padding:48px 0 64px;min-width:0}
.cover{height:220px;background-size:cover;background-position:center}.icon{font-size:56px;line-height:1.1}.icon .ic,.sub .ic{width:1em;height:1em;object-fit:cover;border-radius:6px;vertical-align:-.12em}
h1{font-size:clamp(30px,5vw,40px);line-height:1.2;margin:8px 0 10px;letter-spacing:-.01em}h2,h3,h4{line-height:1.3;scroll-margin-top:70px}h2{font-size:26px;margin:36px 0 8px}h3{font-size:21px;margin:28px 0 6px}h4{font-size:18px;margin:22px 0 4px}
.meta{color:var(--muted);font-size:13.5px;margin-bottom:28px;font-family:'IBM Plex Mono',ui-monospace,monospace}.meta span+span:before{content:' · '}
.callout{display:flex;gap:12px;background:var(--s1);border-radius:10px;padding:14px 16px;margin:12px 0}.math{background:var(--s1);border-radius:10px;padding:16px;text-align:center;font:italic 21px Georgia,serif;overflow-x:auto}.math.k{font:inherit;background:none}
.mdisp{display:block;text-align:center;margin:8px 0;overflow-x:auto}pre{background:var(--s1);border-radius:10px;padding:12px 16px;overflow-x:auto;font-size:14px}
.todo{display:flex;gap:10px;align-items:baseline}.box{flex:none;width:15px;height:15px;border:1.5px solid var(--muted);border-radius:4px;transform:translateY(2px)}.box.on{background:var(--gold);border-color:var(--gold)}
.cols{display:flex;gap:46px;align-items:flex-start}.col{min-width:0}
blockquote{border-left:3px solid var(--gold);margin:12px 0;padding-left:14px}figure{margin:16px 0}img{max-width:100%;border-radius:10px}figcaption{color:var(--muted);font-size:14px;margin-top:6px}
hr{border:0;border-top:1px solid var(--line);margin:24px 0}details{margin:8px 0}summary{cursor:pointer}
.sub{display:flex;gap:10px;align-items:center;padding:8px 10px;margin:4px -10px;border-radius:8px;color:var(--fg);text-decoration:none}.sub:hover{background:var(--s1)}.sub span{text-decoration:underline;text-decoration-color:var(--line);text-underline-offset:4px}
.db{margin:18px 0;overflow-x:auto}.db .dbt{font-weight:600;margin-bottom:6px}.db table{border-collapse:collapse;width:100%;font-size:14.5px}.db th,.db td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line);vertical-align:top}.db th{color:var(--muted);font-weight:500;white-space:nowrap}
.pill{display:inline-block;padding:0 7px;border-radius:5px;background:var(--s1);font-size:13px;margin:1px 4px 1px 0}.db .none{color:var(--muted)}
.toc{position:sticky;top:72px;align-self:flex-start;width:230px;flex:none;padding-top:120px;font-size:13.5px;max-height:calc(100vh - 80px);overflow:auto}.toc b{display:block;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin-bottom:8px;font-family:'IBM Plex Mono',ui-monospace,monospace}
.toc a{display:block;color:var(--muted);text-decoration:none;padding:3px 0;line-height:1.4}.toc a:hover{color:var(--fg)}.toc .l2{padding-left:12px}.toc .l3{padding-left:24px}
.toc-m{display:none;background:var(--s1);border-radius:10px;padding:10px 14px;margin-bottom:24px;font-size:14.5px}.toc-m a{display:block;padding:3px 0;text-decoration:none}.toc-m .l2{padding-left:12px}.toc-m .l3{padding-left:24px}
@media(max-width:1100px){.toc{display:none}.toc-m{display:block}}
@media(max-width:640px){.cols{flex-direction:column;gap:0}.col{flex:none!important;width:100%}main{padding-top:28px}.cover{height:150px}}
footer{margin-top:56px;padding-top:16px;border-top:1px solid var(--line);font-size:13px;color:var(--muted)}footer b{font-weight:600;letter-spacing:.2em;color:var(--fg)}footer span{color:var(--gold)}
@media print{:root{--bg:#fff;--fg:#1c1c1d}.top,.toc,.toc-m{display:none}main{padding:0}.math,.mdisp,.katex-display,pre,img{break-inside:avoid;page-break-inside:avoid}h2,h3,h4{break-after:avoid}.math,pre,.callout{background:#f7f7f5!important}}`;

// Hele siden. opts: title, indexable, pages (for sidenavn), og for publiserte nettsteder også
// link(id), linkTitle(tittel), file(url), db(blokk), crumbs [{title, href}], author, updated (ms), nonce.
export function pageHtml(page, opts = {}) {
  const { title, indexable, pages = {} } = opts;
  ctx = { ...baseCtx(), titles: opts.titles || Object.fromEntries(Object.entries(pages).filter(([, p]) => !p?.trashed).map(([id, p]) => [id, p.title || 'Uten tittel'])),
    pageOf: id => pages[id], ...(opts.link ? { link: opts.link } : {}), ...(opts.linkTitle ? { linkTitle: opts.linkTitle } : {}), ...(opts.file ? { file: opts.file } : {}), ...(opts.db ? { db: opts.db } : {}) };
  const body = blocksHtml(page.blocks);
  const heads = ctx.heads, icon = iconHtml(page.icon), cover = page.cover ? coverStyle(page.cover) : '';
  const toc = heads.length >= 3 ? heads.map(h => `<a class="l${h.level}" href="#${h.id}">${esc(h.text)}</a>`).join('') : '';
  const meta = [opts.author ? `<span>${esc(opts.author)}</span>` : '', opts.updated ? `<span>Sist endret ${esc(nbDate(opts.updated))}</span>` : ''].join('');
  const crumbs = (opts.crumbs || []).map(c => c.href ? `<a href="${esc(c.href)}">${esc(c.title)}</a>` : esc(c.title)).join(' / ');
  const nonce = opts.nonce ? ` nonce="${esc(opts.nonce)}"` : '';
  ctx = baseCtx();
  return `<!doctype html><html lang="no"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>${indexable ? '' : '<meta name="robots" content="noindex">'}<meta name="referrer" content="no-referrer">${hasTex(page) ? '\n<link rel="stylesheet" href="/p/_katex/katex.min.css">' : ''}
<style${nonce}>${CSS}</style></head>
<body><div class="top"><div class="crumbs">${crumbs}</div><button class="theme" id="tema" type="button" title="Lys eller mørk" aria-label="Lys eller mørk">◐</button></div>
${cover ? `<div class="cover" style="${esc(cover)}"></div>` : ''}<div class="wrap"><main>${icon ? `<div class="icon">${icon}</div>` : ''}<h1>${esc(page.title || 'Uten tittel')}</h1>
${meta ? `<div class="meta">${meta}</div>` : ''}${toc ? `<nav class="toc-m" aria-label="Innhold"><details><summary>Innhold</summary>${toc}</details></nav>` : ''}
${body}<footer>Publisert med <b>SKJOLD</b> <span>Notat</span></footer></main>${toc ? `<nav class="toc" aria-label="Innhold"><b>Innhold</b>${toc}</nav>` : ''}</div>
<script${nonce}>(()=>{const r=document.documentElement,k='skjold-tema';try{const t=localStorage.getItem(k);if(t)r.dataset.theme=t}catch{}document.getElementById('tema').onclick=()=>{const d=r.dataset.theme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');r.dataset.theme=d==='dark'?'light':'dark';try{localStorage.setItem(k,r.dataset.theme)}catch{}}})()</script></body></html>`;
}

// Enkle sider (passord, innlogging, ikke funnet) i samme stil.
export function notePage(title, inner, { nonce } = {}) {
  return `<!doctype html><html lang="no"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><title>${esc(title)}</title>
<style${nonce ? ` nonce="${esc(nonce)}"` : ''}>:root{color-scheme:dark}body{font:16px/1.5 Sora,-apple-system,system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;padding:16px;box-sizing:border-box;background:#0b0b0c;color:#f2f2ee}
.card{width:100%;max-width:340px;display:flex;flex-direction:column;gap:12px}.mark{font-weight:600;letter-spacing:.2em;font-size:13px}.mark span{color:#d9a441;letter-spacing:0;font-weight:500;margin-left:6px}h1{font-size:24px;margin:8px 0 0}p{margin:0;color:#a9a79f}
input,button,.btn{height:44px;border-radius:22px;border:0;padding:0 16px;font:inherit;box-sizing:border-box}input{background:#1a1a1c;color:#f2f2ee;border-radius:12px}input.err{box-shadow:0 0 0 1.5px #ec6c6c}.e{color:#ec8c8c;font-size:14px}
button,.btn{background:#f2f2ee;color:#0b0b0c;font-weight:600;cursor:pointer;display:grid;place-items:center;text-decoration:none}</style></head>
<body><div class="card"><div class="mark">SKJOLD<span>Notat</span></div>${inner}</div></body></html>`;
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
