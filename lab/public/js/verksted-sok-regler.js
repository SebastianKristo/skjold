// Søkeskjermen for Verksted (/verksted/sok): rene hjelpere uten DOM, så de kan testes i Node (test/verksted-sok.test.js).
// Skjermen er laget for en Raspberry Pi med tastatur, mus og skjerm ved hylla: skriv, pil opp/ned, Enter lyser opp skuffen.
// Flere deler: «esp32 + rød led + motor» gir én linje per del, og Enter tenner alle skuffene i hver sin farge.
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** Hvor lenge skjermen står urørt før søket tømmes (ms). */
export const IDLE_MS = 5 * 60_000;
/** Ventetid etter siste tastetrykk før søket sendes (ms). Pi 3 er treg, så ikke for kort. */
export const DEBOUNCE_MS = 140;
/** Antall treff som hentes. */
export const LIMIT = 40;

/** Tall med norsk mellomrom som tusenskille: 1 234. Desimaler med komma. */
export function nbNum(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '';
  const [i, d] = (Number.isInteger(n) ? String(Math.abs(n)) : Math.abs(n).toFixed(2).replace(/0+$/, '').replace(/\.$/, '')).split('.');
  return `${n < 0 ? '−' : ''}${i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${d ? `,${d}` : ''}`;
}

/** «12 stk», «3,5 m». Lavt lager får varsel. */
export const qtyText = (p) => (p?.qty == null ? '' : `${nbNum(p.qty)} ${p.unit || 'stk'}`);

/** Kort plassering i lista: «Rad 4 · Skuff 2» uten skapnavnet (skapet står over), eller «Uten plass». */
export function placeText(p) {
  const l = p?.location;
  if (!l || !l.row || !l.col) return 'Uten plass';
  return String(l.text ?? '').replace(/^.*? · (Rad )/, '$1') || `Rad ${l.row} · Skuff ${l.col}`;
}

/** Spesifikasjonene som én linje: «10 kΩ · 0,25 W · 1 %». Maks 4 verdier. */
export function specsText(p) {
  const s = p?.specs && typeof p.specs === 'object' ? p.specs : {};
  return Object.values(s).filter((v) => v != null && String(v).trim() !== '').slice(0, 4).map((v) => String(v).trim()).join(' · ');
}

const fold = (s) => String(s ?? '').toLowerCase().replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'a');

/** Navnet med søkeordene merket (<mark>). Søket er uten store/små bokstaver og æøå-ufølsomt, som på serveren. */
export function markHtml(text, q) {
  const t = String(text ?? ''), words = fold(q).split(/\s+/).filter((w) => w.length >= 1).slice(0, 6);
  if (!words.length) return esc(t);
  const ft = fold(t);
  if (ft.length !== t.length) return esc(t); // sikkerhet: posisjonene må stemme
  const hit = new Array(t.length).fill(false);
  for (const w of words) { let i = ft.indexOf(w); while (i >= 0) { for (let k = i; k < i + w.length; k++) hit[k] = true; i = ft.indexOf(w, i + w.length); } }
  let out = '', on = false;
  for (let i = 0; i < t.length; i++) {
    if (hit[i] !== on) { out += hit[i] ? '<mark>' : '</mark>'; on = hit[i]; }
    out += esc(t[i]);
  }
  return on ? `${out}</mark>` : out;
}

/** Ny valgt rad etter piltast (går ikke rundt). n = antall treff. */
export function moveSel(i, n, dir) {
  if (!n) return -1;
  if (i < 0) return dir > 0 ? 0 : n - 1;
  return Math.max(0, Math.min(n - 1, i + dir));
}

/** Modusene: Finn (bare lys), Ta ut (trekker fra lageret) og Legg tilbake (legger til). Tab bytter, F1–F3 velger. */
export const MODES = [
  { id: 'finn', name: 'Finn', key: 'F1' },
  { id: 'ut', name: 'Ta ut', key: 'F2' },
  { id: 'inn', name: 'Legg tilbake', key: 'F3' },
];
export const nextMode = (m, dir = 1) => MODES[(MODES.findIndex((x) => x.id === m) + dir + MODES.length) % MODES.length].id;
/** Maks linjer i ett søk med «+» (serveren tenner maks 20 skuffer om gangen). */
export const MAX_LINES = 20;
/** Treff per linje (PgUp/PgDn bytter mellom dem). */
export const LINE_LIMIT = 8;

/**
 * «2x esp32 + rød led + motor x3» → [{text:'esp32', qty:2}, {text:'rød led', qty:1}, {text:'motor', qty:3}].
 * Antall bare med x/×/stk («2x», «2 stk», «x3»), så «220 ohm» fortsatt er et søk på 220 ohm.
 */
export function parseTerms(q) {
  return String(q ?? '').split('+').map((t) => t.trim().replace(/\s+/g, ' ')).filter(Boolean).slice(0, MAX_LINES).map((t) => {
    let m = /^(\d{1,4})\s*(?:x|×|stk\.?)\s+(.+)$/i.exec(t);
    if (m) return { text: m[2].trim(), qty: Math.max(1, +m[1]) };
    m = /^(.+?)\s+(?:x|×)\s*(\d{1,4})$/i.exec(t);
    if (m) return { text: m[1].trim(), qty: Math.max(1, +m[2]) };
    return { text: t, qty: 1 };
  }).filter((t) => t.text);
}
/** Listevisning (én linje per del) når søket har «+», eller i Ta ut og Legg tilbake. */
export const isMulti = (q, mode) => String(q ?? '').trim() !== '' && (mode !== 'finn' || parseTerms(q).length > 1);

/** Linjene → {items:[{partId, qty}]} til serveren. Samme del på flere linjer slås sammen. */
export function itemsOf(lines) {
  const by = new Map();
  for (const l of lines) { const p = l.hits?.[l.pick ?? 0]; if (p) by.set(p.id, (by.get(p.id) ?? 0) + (l.qty || 1)); }
  return [...by].map(([partId, qty]) => ({ partId, qty }));
}

/** Tastene på søkeskjermen → handling. Bokstaver (også «+») går alltid til søkefeltet. */
export function keyAction(e) {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'z' || e.key === 'Z')) return 'undo';
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  switch (e.key) {
    case 'ArrowDown': return 'next';
    case 'ArrowUp': return 'prev';
    case 'PageDown': return 'next5';
    case 'PageUp': return 'prev5';
    case 'Enter': return 'light';
    case 'Escape': return 'clear';
    case 'Tab': return e.shiftKey ? 'modePrev' : 'mode';
    case 'F1': return 'mode:finn';
    case 'F2': return 'mode:ut';
    case 'F3': return 'mode:inn';
    default: return null;
  }
}

/** Én rad i trefflista. */
export function rowHtml(p, i, sel, q) {
  const low = p.low ? ' low' : '';
  return `<li role="option" id="vs-r${i}" class="vs-row${i === sel ? ' on' : ''}" aria-selected="${i === sel}" data-i="${i}">
    ${p.thumbUrl ? `<img class="vs-th" src="${esc(p.thumbUrl)}" alt="" loading="lazy" decoding="async">` : '<span class="vs-th none" aria-hidden="true"></span>'}
    <span class="vs-main"><b class="vs-name">${markHtml(p.name, q)}</b><small class="vs-spec">${esc([p.category, specsText(p)].filter(Boolean).join(' · '))}</small></span>
    <span class="vs-where"><b>${esc(placeText(p))}</b><small class="vs-qty${low}">${esc(qtyText(p))}${p.low ? ' · lavt' : ''}</small></span>
  </li>`;
}

/** Tekst under søkefeltet. */
export function statusText({ q, total, loading, offline, mode = 'finn', lines = null, armed = false }) {
  if (offline) return 'Ingen kontakt med serveren. Prøver igjen …';
  if (!String(q ?? '').trim()) {
    if (mode === 'ut') return 'Skriv det du tar ut, f.eks. «2x esp32 + rød led + motor». Enter lyser opp, Enter igjen trekker fra lageret.';
    if (mode === 'inn') return 'Skriv det du legger tilbake, f.eks. «esp32 + 3x motstand 220». Enter lyser opp, Enter igjen legger til i lageret.';
    return 'Skriv navnet, verdien eller en etikett. Bruk + for flere deler. Enter lyser opp, Esc tømmer, Tab bytter modus.';
  }
  if (loading) return 'Søker …';
  if (lines) {
    const found = lines.filter((l) => l.hits?.length).length, miss = lines.length - found;
    if (armed) return confirmText(mode, lines);
    const base = `${nbNum(found)} av ${nbNum(lines.length)} ${lines.length === 1 ? 'del' : 'deler'} funnet${miss ? ` · ${nbNum(miss)} uten treff` : ''}`;
    return `${base} · Enter lyser opp${mode === 'finn' ? ' alle' : ''}, PgUp/PgDn bytter treff`;
  }
  if (!total) return `Ingen treff på «${String(q).trim()}»`;
  return `${nbNum(total)} treff`;
}

/** Bekreftelsen etter første Enter i Ta ut / Legg tilbake. */
export function confirmText(mode, lines) {
  const items = itemsOf(lines), n = items.reduce((a, x) => a + x.qty, 0);
  const what = `${nbNum(items.length)} ${items.length === 1 ? 'del' : 'deler'} (${nbNum(n)} stk)`;
  return mode === 'inn' ? `Trykk Enter igjen for å legge tilbake ${what} · Esc avbryter` : `Trykk Enter igjen for å ta ut ${what} · Esc avbryter`;
}

/** Én linje i listevisningen. color = LED-fargen fra serveren etter Enter (ellers bare nummeret). */
export function lineHtml(l, i, sel, color) {
  const p = l.hits?.[l.pick ?? 0], col = /^#[0-9a-f]{6}$/i.test(color ?? '') ? color : null;
  const badge = `<span class="vs-n${col ? ' farget' : ''}"${col ? ` style="--mk:${col}"` : ''} aria-hidden="true">${i + 1}</span>`;
  const more = l.hits?.length > 1 ? `<small class="vs-alt">${nbNum((l.pick ?? 0) + 1)}/${nbNum(l.hits.length)}</small>` : '';
  const qty = `<span class="vs-lq">${nbNum(l.qty)}×</span>`;
  if (!p) {
    return `<li role="option" id="vs-r${i}" class="vs-row vs-line miss${i === sel ? ' on' : ''}" aria-selected="${i === sel}" data-i="${i}">${badge}${qty}
      <span class="vs-main"><b class="vs-name">${l.loading ? 'Søker …' : 'Ingen treff'}</b><small class="vs-spec">«${esc(l.text)}»</small></span></li>`;
  }
  return `<li role="option" id="vs-r${i}" class="vs-row vs-line${i === sel ? ' on' : ''}" aria-selected="${i === sel}" data-i="${i}">${badge}${qty}
    <span class="vs-main"><b class="vs-name">${markHtml(p.name, l.text)}</b><small class="vs-spec">«${esc(l.text)}»${more ? ' · ' : ''}${more}</small></span>
    <span class="vs-where"><b>${esc(placeText(p))}</b><small class="vs-qty${p.low ? ' low' : ''}">${esc(qtyText(p))}${p.low ? ' · lavt' : ''}</small></span>
  </li>`;
}

/** Resultatet etter Ta ut / Legg tilbake: én rad per del med før → etter. */
export function resultHtml(mode, r) {
  const rows = (r?.parts ?? []).map((x) => `<li><span>${esc(x.name)}</span><b class="${x.low ? 'low' : ''}">${esc(nbNum(x.before))} → ${esc(nbNum(x.after))} ${esc(x.unit || 'stk')}</b></li>`).join('');
  const head = mode === 'inn' ? 'Lagt tilbake' : 'Tatt ut';
  return `<div class="vs-res"><span class="vs-kick">${head}</span><h2 class="vs-place">${nbNum(r?.parts?.length ?? 0)} ${r?.parts?.length === 1 ? 'del' : 'deler'}</h2>
    <ul class="vs-reslist">${rows}</ul><p class="vs-keys"><kbd>Ctrl</kbd> + <kbd>Z</kbd> angrer</p></div>`;
}

/** Svar fra POST /locate → melding. */
export function lightText(r, p) {
  if (r?.ok && r.lit?.length) return `Skuffen lyser: ${placeText(p)}`;
  return r?.error || 'Kunne ikke lyse opp skuffen';
}
