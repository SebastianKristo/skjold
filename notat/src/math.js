// Matte: finner $…$ og $$…$$ i tekst og gjengir med KaTeX.
// KaTeX lastes først når en side faktisk har matte, så første lasting ikke blir tyngre.
import { stilHtml } from './tekststil.mjs';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Deler teksten i biter: { t: 'text', v } og { t: 'math', v, display, start, end }.
// start/end er posisjonene i den rå teksten (med dollartegnene), så en formel kan byttes ut.
// Regler for $…$ (som i Pandoc): ingen mellomrom rett innenfor dollartegnene, og ikke et tall
// rett etter det siste – så «det koster $5 og $10» blir stående som tekst. \$ er et vanlig dollartegn.
export function parseMath(s) {
  s = String(s ?? '');
  const out = []; let buf = '', i = 0;
  const flush = () => { if (buf) { out.push({ t: 'text', v: buf }); buf = ''; } };
  while (i < s.length) {
    const c = s[i];
    if (c === '\\' && s[i + 1] === '$') { buf += '$'; i += 2; continue; }
    if (c === '$' && s[i + 1] === '$') {
      const j = s.indexOf('$$', i + 2);
      if (j > i + 2 && s.slice(i + 2, j).trim()) { flush(); out.push({ t: 'math', v: s.slice(i + 2, j).trim(), display: true, start: i, end: j + 2 }); i = j + 2; continue; }
      buf += '$$'; i += 2; continue;
    }
    if (c === '$' && s[i + 1] && !/\s/.test(s[i + 1])) {
      let j = i + 1, found = -1;
      while (j < s.length && s[j] !== '\n') {
        if (s[j] === '\\') { j += 2; continue; }
        if (s[j] === '$') { if (s[j + 1] !== '$' && !/\s/.test(s[j - 1]) && !/\d/.test(s[j + 1] || '')) found = j; break; }
        j++;
      }
      if (found > i + 1) { flush(); out.push({ t: 'math', v: s.slice(i + 1, found), display: false, start: i, end: found + 1 }); i = found + 1; continue; }
    }
    buf += c; i++;
  }
  flush();
  return out;
}

export const hasMath = s => parseMath(s).some(x => x.t === 'math');

// Bytter ut formelen mellom start og end (inkludert dollartegnene) med en ny formel
export function replaceMath(text, start, end, tex, display) {
  const t = String(text ?? '');
  const mark = display ? '$$' : '$';
  return t.slice(0, start) + (tex.trim() ? mark + tex.trim() + mark : '') + t.slice(end);
}

// ---------- KaTeX, lastet ved behov ----------
let K = null, loading = null;
const waiting = new Set();
export const katexReady = () => !!K;
export function loadKatex() {
  if (K) return Promise.resolve(K);
  if (!loading) loading = Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(([m]) => { K = m.default || m; waiting.forEach(f => f()); waiting.clear(); return K; });
  return loading;
}
// Kaller f når KaTeX er lastet (brukes for å tegne på nytt)
export function whenKatex(f) { if (K) f(); else { waiting.add(f); loadKatex(); } return () => waiting.delete(f); }

const OPTS = { throwOnError: true, strict: 'ignore', trust: false, output: 'htmlAndMathml' };
// { html } eller { error } – eller null hvis KaTeX ikke er lastet ennå
export function renderTex(tex, display) {
  if (!K) return null;
  try { return { html: K.renderToString(String(tex ?? ''), { ...OPTS, displayMode: !!display }) }; }
  catch (e) { return { error: String(e.message || e).replace(/^KaTeX parse error:\s*/, '') }; }
}

// Tekst med matte og [[lenker]] som HTML. linkify tar seg av tekstbitene (og escaper dem).
// Formler som ikke kan tolkes, vises som de ble skrevet. stil: **fet**, *kursiv* og ++understreket++ (tekststil.mjs).
export function richHtml(text, linkify, stil) {
  const vanlig = s => linkify ? linkify(s) : esc(s);
  return parseMath(text).map(p => {
    if (p.t === 'text') return stil ? stilHtml(p.v, vanlig) : vanlig(p.v);
    const r = renderTex(p.v, p.display);
    const raw = (p.display ? '$$' : '$') + p.v + (p.display ? '$$' : '$');
    if (!r || r.error) return `<span class="m-raw" data-ms="${p.start}" data-me="${p.end}" data-md="${p.display ? 1 : 0}"${r?.error ? ` title="${esc(r.error)}"` : ''}>${esc(raw)}</span>`;
    return `<span class="${p.display ? 'm-display' : 'm-inline'}" contenteditable="false" data-ms="${p.start}" data-me="${p.end}" data-md="${p.display ? 1 : 0}">${r.html}</span>`;
  }).join('');
}
