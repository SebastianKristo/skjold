// Skjold Glimt · Markdown til HTML, uten avhengigheter: overskrifter, lister (også oppgavelister), sitater, tabeller,
// kodeblokker med syntaksfarger og kopier-knapp, lenker og matte ($…$, $$…$$, \(…\), \[…\]).
// All tekst escapes; rå HTML fra modellen vises som tekst. Matte tegnes med KaTeX, som bare lastes når den trengs.

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ── syntaksfarger ────────────────────────────────────────────────────────────
const ORD = {
  js: 'await break case catch class const continue debugger default delete do else export extends finally for from function get if import in instanceof let new of return set static super switch this throw try typeof var void while with yield async true false null undefined NaN Infinity',
  ts: 'abstract as any boolean declare enum implements interface keyof namespace never number private protected public readonly string symbol type unknown',
  py: 'and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield self print len range',
  go: 'break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var nil true false string int error bool byte rune',
  rs: 'as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while Some None Ok Err String Vec Option Result',
  c: 'auto break case char const continue default do double else enum extern float for goto if inline int long register return short signed sizeof static struct switch typedef union unsigned void volatile while bool true false nullptr class public private protected virtual template typename namespace using new delete this throw try catch std include define',
  java: 'abstract boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long native new package private protected public return short static super switch synchronized this throw throws try void volatile while true false null var val fun when object data override suspend companion lateinit is in as String Int',
  swift: 'actor as async await break case catch class continue default defer do else enum extension false fileprivate for func guard if import in init inout internal let nil private protocol public repeat return self Self some static struct subscript super switch throw throws true try var where while View State Binding',
  sh: 'if then else elif fi for while until do done case esac function in return exit export local readonly declare echo cd source set unset shift trap sudo',
  sql: 'select from where and or not insert into values update set delete create table index view drop alter add primary key foreign references join left right inner outer full on group by order having limit offset as distinct union all case when then else end null is in like between exists count sum avg min max begin commit rollback with returning default',
  css: 'important media supports keyframes import from to and not only',
  json: 'true false null',
  yaml: 'true false null yes no on off',
  php: 'echo function class public private protected return if else elseif foreach as while new array null true false static use namespace',
  rb: 'def end class module if elsif else unless while until do return yield self nil true false require puts each begin rescue ensure',
};
const ALIAS = { javascript: 'js', jsx: 'js', mjs: 'js', cjs: 'js', typescript: 'ts', tsx: 'ts', python: 'py', python3: 'py', golang: 'go', rust: 'rs',
  cpp: 'c', 'c++': 'c', h: 'c', hpp: 'c', cs: 'java', csharp: 'java', kotlin: 'java', kt: 'java', scala: 'java', dart: 'java', bash: 'sh', shell: 'sh', zsh: 'sh',
  console: 'sh', ps1: 'sh', powershell: 'sh', dockerfile: 'sh', yml: 'yaml', toml: 'yaml', ini: 'yaml', scss: 'css', less: 'css', ruby: 'rb',
  html: 'xml', xml: 'xml', svg: 'xml', vue: 'xml', markdown: 'md', md: 'md', postgres: 'sql', postgresql: 'sql', sqlite: 'sql', mysql: 'sql', jsonc: 'js' };

function regelFor(språk) {
  const s = ALIAS[språk] || språk;
  const hash = ['py', 'sh', 'yaml', 'rb'].includes(s);
  const ord = new Set(((ORD[s] || '') + (s === 'ts' ? ' ' + ORD.js : '')).split(' ').filter(Boolean));
  const kommentar = s === 'sql' ? '--[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/' : hash ? '#[^\\n]*' : s === 'css' ? '\\/\\*[\\s\\S]*?\\*\\/' : s === 'json' ? '(?!)' : '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/';
  const streng = s === 'py' ? '"""[\\s\\S]*?"""|\'\'\'[\\s\\S]*?\'\'\'|"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\''
    : '"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'|`(?:\\\\.|[^`\\\\])*`';
  return { ord, re: new RegExp(`(${kommentar})|(${streng})|(\\b\\d[\\d_]*(?:\\.\\d+)?(?:e[+-]?\\d+)?\\b|\\b0x[\\da-f]+\\b)|([A-Za-z_$][\\w$]*)(\\s*\\()?|(@[\\w.]+)`, 'gi'), ci: s === 'sql' };
}

/** Kode med fargede deler. Gir escapet HTML. */
export function fremhev(kode, språk = '') {
  språk = String(språk || '').toLowerCase();
  const s = ALIAS[språk] || språk;
  if (s === 'xml') {
    return esc(kode).replace(/(&lt;!--[\s\S]*?--&gt;)|(&lt;\/?)([\w:-]+)|([\w:-]+)(=)(&quot;[^&]*?&quot;|&#39;[^&]*?&#39;)/g, (m, kom, åpne, tag, attr, lik, verdi) =>
      kom ? `<span class="k-c">${kom}</span>` : tag ? `${åpne}<span class="k-k">${tag}</span>` : `<span class="k-a">${attr}</span>${lik}<span class="k-s">${verdi}</span>`);
  }
  if (!ORD[s] && s !== 'ts' && s !== 'json') {
    if (s === 'md' || s === 'text' || s === 'txt' || s === 'plaintext' || !s) return esc(kode);
  }
  const { ord, re, ci } = regelFor(s || 'js');
  let ut = '', sist = 0, m;
  re.lastIndex = 0;
  while ((m = re.exec(kode))) {
    if (m.index === re.lastIndex) re.lastIndex++;
    ut += esc(kode.slice(sist, m.index));
    if (m[1]) ut += `<span class="k-c">${esc(m[1])}</span>`;
    else if (m[2]) ut += `<span class="k-s">${esc(m[2])}</span>`;
    else if (m[3]) ut += `<span class="k-n">${esc(m[3])}</span>`;
    else if (m[4]) {
      const w = m[4];
      if (ord.has(ci ? w.toLowerCase() : w)) ut += `<span class="k-k">${esc(w)}</span>`;
      else if (m[5]) ut += `<span class="k-f">${esc(w)}</span>`;
      else if (/^[A-Z][a-z]\w*$/.test(w)) ut += `<span class="k-t">${esc(w)}</span>`;
      else ut += esc(w);
      if (m[5]) ut += esc(m[5]);
    } else if (m[6]) ut += `<span class="k-a">${esc(m[6])}</span>`;
    sist = re.lastIndex = m.index + m[0].length;
  }
  return ut + esc(kode.slice(sist));
}

// ── innebygd tekst ───────────────────────────────────────────────────────────
const trygUrl = (u) => (/^(https?:|mailto:)/i.test(u) || /^[/#]/.test(u) ? u : '');

function innebygd(tekst) {
  const lager = [];
  const legg = (html) => `\u0000${lager.push(html) - 1}\u0000`;
  let s = tekst;
  // Kode først, så matte (innholdet skal ikke tolkes videre).
  s = s.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (m, f, k) => legg(`<code>${esc(k.replace(/^ (.*) $/, '$1'))}</code>`));
  s = s.replace(/\\\(([\s\S]+?)\\\)/g, (m, t) => legg(matte(t, false)));
  s = s.replace(/(^|[^\\$\w])\$(?!\s)([^$\n]+?)(?<!\s)\$(?![\w$])/g, (m, før, t) => (/^\d+([.,]\d+)?$/.test(t.trim()) ? m : før + legg(matte(t, false))));
  s = esc(s);
  // Lenker og bilder ([tekst](adresse)). Bilder vises som lenker.
  s = s.replace(/!?\[([^\]\n]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (m, t, u) => {
    const url = trygUrl(u.replace(/&amp;/g, '&'));
    return url ? legg(`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${t}</a>`) : m;
  });
  s = s.replace(/(^|[\s(])((?:https?:\/\/)[^\s<]+[^\s<.,:;"')\]!?])/g, (m, før, u) => før + legg(`<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`));
  s = s.replace(/\*\*([^*\n]+?)\*\*|__([^_\n]+?)__/g, (m, a, b) => `<strong>${a || b}</strong>`);
  s = s.replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\*)/g, (m, før, t) => `${før}<em>${t}</em>`);
  s = s.replace(/(^|[^_\w])_(?!\s)([^_\n]+?)(?<!\s)_(?![_\w])/g, (m, før, t) => `${før}<em>${t}</em>`);
  s = s.replace(/~~([^~\n]+?)~~/g, '<del>$1</del>');
  s = s.replace(/ {2,}\n|\\\n/g, '<br>');
  return s.replace(/\u0000(\d+)\u0000/g, (m, i) => lager[+i]).replace(/\u0000(\d+)\u0000/g, (m, i) => lager[+i]);
}

const matte = (t, blokk) => `<span class="matte${blokk ? ' blokk' : ''}" data-tex="${esc(t.trim())}">${esc(t.trim())}</span>`;

// ── blokker ──────────────────────────────────────────────────────────────────
let kodeTeller = 0;
function kodeblokk(kode, språk, åpen) {
  const id = 'kode-' + ++kodeTeller;
  const navn = esc(språk || 'tekst');
  return `<div class="kodeblokk${åpen ? ' skrives' : ''}"><div class="kode-topp"><span>${navn}</span><button type="button" class="kopier-kode" data-kopier="${id}" aria-label="Kopier koden"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg><span>Kopier</span></button></div><pre><code id="${id}" class="språk-${navn}">${fremhev(kode, språk)}</code></pre></div>`;
}

const erTabellSkille = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const celler = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

function blokker(linjer) {
  let ut = '', i = 0;
  const avsnitt = [];
  const tøm = () => { if (avsnitt.length) { ut += `<p>${innebygd(avsnitt.join('\n'))}</p>`; avsnitt.length = 0; } };
  while (i < linjer.length) {
    const l = linjer[i];
    // Kodeblokk (``` eller ~~~), også uferdig mens svaret skrives.
    const gjerde = /^(\s*)(`{3,}|~{3,})\s*([\w+#.-]*)[^\n]*$/.exec(l);
    if (gjerde) {
      tøm();
      const slutt = new RegExp('^\\s*' + gjerde[2][0] + '{' + gjerde[2].length + ',}\\s*$');
      const kode = []; i++;
      while (i < linjer.length && !slutt.test(linjer[i])) { kode.push(gjerde[1] ? linjer[i].replace(new RegExp('^ {0,' + gjerde[1].length + '}'), '') : linjer[i]); i++; }
      const åpen = i >= linjer.length;
      i++;
      ut += kodeblokk(kode.join('\n'), gjerde[3], åpen);
      continue;
    }
    // Matteblokk: $$ … $$ eller \[ … \]
    const mb = /^\s*(\$\$|\\\[)(.*)$/.exec(l);
    if (mb) {
      const lukk = mb[1] === '$$' ? '$$' : '\\]';
      let rest = mb[2], tex = [];
      if (rest.includes(lukk)) { tøm(); ut += `<div class="matte-blokk">${matte(rest.slice(0, rest.indexOf(lukk)), true)}</div>`; i++; continue; }
      tex.push(rest); let j = i + 1, funnet = false;
      while (j < linjer.length) { const k = linjer[j].indexOf(lukk); if (k >= 0) { tex.push(linjer[j].slice(0, k)); funnet = true; break; } tex.push(linjer[j]); j++; }
      tøm();
      ut += `<div class="matte-blokk">${matte(tex.join('\n'), true)}</div>`;
      i = funnet ? j + 1 : j;
      continue;
    }
    if (!l.trim()) { tøm(); i++; continue; }
    const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
    if (h) { tøm(); const n = Math.min(6, h[1].length + 1); ut += `<h${n}>${innebygd(h[2])}</h${n}>`; i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { tøm(); ut += '<hr>'; i++; continue; }
    if (/^\s*>/.test(l)) {
      tøm(); const sitat = [];
      while (i < linjer.length && /^\s*>/.test(linjer[i])) { sitat.push(linjer[i].replace(/^\s*> ?/, '')); i++; }
      ut += `<blockquote>${blokker(sitat)}</blockquote>`;
      continue;
    }
    // Tabell: overskrift, skillelinje, rader.
    if (l.includes('|') && i + 1 < linjer.length && erTabellSkille(linjer[i + 1])) {
      tøm();
      const hode = celler(l), just = celler(linjer[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : ''));
      const stil = (k) => (just[k] ? ` style="text-align:${just[k]}"` : '');
      let t = `<div class="tabell"><table><thead><tr>${hode.map((c, k) => `<th${stil(k)}>${innebygd(c)}</th>`).join('')}</tr></thead><tbody>`;
      i += 2;
      while (i < linjer.length && linjer[i].includes('|') && linjer[i].trim()) {
        const r = celler(linjer[i]);
        t += `<tr>${hode.map((_, k) => `<td${stil(k)}>${innebygd(r[k] || '')}</td>`).join('')}</tr>`;
        i++;
      }
      ut += t + '</tbody></table></div>';
      continue;
    }
    // Lister (nummerert og punkt), med innrykk for underlister.
    const li = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(l);
    if (li) {
      tøm();
      const r = liste(linjer, i);
      ut += r.html; i = r.i;
      continue;
    }
    avsnitt.push(l); i++;
  }
  tøm();
  return ut;
}

function liste(linjer, i) {
  const første = /^(\s*)([-*+]|\d+[.)])\s+/.exec(linjer[i]);
  const innrykk = første[1].length, nummer = /\d/.test(første[2]);
  const start = nummer ? parseInt(første[2], 10) : 1;
  const punkter = [];
  while (i < linjer.length) {
    const l = linjer[i];
    const m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(l);
    if (m && m[1].length === innrykk && /\d/.test(m[2]) === nummer) { punkter.push([m[3]]); i++; continue; }
    if (m && m[1].length < innrykk) break;
    if (!l.trim()) {
      // Tom linje: listen fortsetter bare hvis neste linje er et punkt eller innrykket.
      const n = linjer[i + 1];
      if (n !== undefined && (/^\s+\S/.test(n) && (n.match(/^\s*/)[0].length > innrykk) || new RegExp('^\\s{' + innrykk + '}([-*+]|\\d+[.)])\\s').test(n))) { punkter.length && punkter[punkter.length - 1].push(''); i++; continue; }
      break;
    }
    if (/^\s/.test(l) && l.match(/^\s*/)[0].length > innrykk && punkter.length) { punkter[punkter.length - 1].push(l.slice(Math.min(l.match(/^\s*/)[0].length, innrykk + 2))); i++; continue; }
    if (!m && punkter.length && !/^\s*(#|>|```|\|)/.test(l)) { punkter[punkter.length - 1].push(l.trim()); i++; continue; }
    break;
  }
  const tag = nummer ? 'ol' : 'ul';
  const html = punkter.map((p) => {
    let [førsteLinje, ...rest] = p;
    let boks = '';
    const oppg = /^\[([ xX])\]\s+(.*)$/.exec(førsteLinje);
    if (oppg) { boks = `<span class="avkrysning${oppg[1] !== ' ' ? ' på' : ''}" aria-hidden="true"></span>`; førsteLinje = oppg[2]; }
    const indre = rest.some((x) => x.trim()) ? blokker([førsteLinje, ...rest]) : innebygd(førsteLinje);
    return `<li${oppg ? ' class="oppgave"' : ''}>${boks}${indre.replace(/^<p>([\s\S]*?)<\/p>/, '$1')}</li>`;
  }).join('');
  return { html: `<${tag}${nummer && start !== 1 ? ` start="${start}"` : ''}>${html}</${tag}>`, i };
}

/** Markdown som HTML. */
export function markdown(src) {
  return blokker(String(src || '').replace(/\r\n?/g, '\n').split('\n'));
}

// ── etter at HTML-en er satt inn: matte og kopier-knapper ────────────────────
let katex = null;
const katexHtml = new Map();
function lastKatex() {
  if (katex) return katex;
  katex = new Promise((ok, nei) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = '/vendor/katex/katex.min.css';
    document.head.append(css);
    const s = document.createElement('script');
    s.src = '/vendor/katex/katex.min.js';
    s.onload = () => ok(window.katex);
    s.onerror = () => { katex = null; nei(new Error('KaTeX')); };
    document.head.append(s);
  });
  return katex;
}

export function tegnMatte(rot) {
  const alle = rot.querySelectorAll('.matte:not([data-tegnet])');
  if (!alle.length) return;
  const tegn = (k) => {
    for (const el of alle) {
      const tex = el.dataset.tex, blokk = el.classList.contains('blokk'), nøkkel = (blokk ? 'B' : 'I') + tex;
      let html = katexHtml.get(nøkkel);
      if (html === undefined) {
        try { html = k.renderToString(tex, { displayMode: blokk, throwOnError: false, output: 'html', strict: 'ignore' }); } catch (e) { html = null; }
        katexHtml.set(nøkkel, html);
        if (katexHtml.size > 2000) katexHtml.clear();
      }
      if (html) el.innerHTML = html;
      el.dataset.tegnet = '1';
    }
  };
  if (window.katex) tegn(window.katex);
  else lastKatex().then(tegn).catch(() => {});
}
