// Søkeskjermen for Verksted (/verksted/sok): én side i fullskjerm for en Raspberry Pi med tastatur, mus og skjerm ved hylla.
// Tynn klient mot /api/skjold (samme database og søk som web og appene). Ingenting lagres lokalt.
// - Søkefeltet har alltid fokus. Treffene kommer mens man skriver (GET /parts?q=).
// - Pil opp/ned (og Page Up/Down) velger, Enter lyser opp skuffen (POST /locate), Esc tømmer søket og slår av lyset.
// - Flere deler med «+» («esp32 + rød led + motor»): én linje per del, Enter tenner alle i hver sin farge (POST /locate {partIds, colors}).
// - Modusene Finn / Ta ut / Legg tilbake (Tab eller F1–F3). I Ta ut og Legg tilbake bekrefter Enter nr. 2
//   (POST /picklist/take eller /picklist/return), og Ctrl+Z angrer (POST /picklist/undo).
// - Til høyre: plassering i stor skrift, antall, bilde og tegningen av skapet med skuffene uthevet (skjold-tegning.js).
// - Etter 5 minutter uten bruk tømmes søket og modusen går tilbake til Finn. Utløpt økt → innloggingen med retur hit.
import { drawCabinet76 } from './skjold-tegning.js';
import {
  esc, rowHtml, lineHtml, resultHtml, statusText, keyAction, moveSel, qtyText, placeText, specsText, lightText, nbNum,
  parseTerms, isMulti, itemsOf, MODES, nextMode, IDLE_MS, DEBOUNCE_MS, LIMIT, LINE_LIMIT,
} from './verksted-sok-regler.js';

const $ = (s) => document.querySelector(s);
const S = {
  q: '', mode: 'finn', items: [], total: 0, lines: null, sel: -1, loading: false, offline: false,
  colors: new Map(), armed: false, result: null, undo: null,
  cabs: new Map(), maps: new Map(), terms: new Map(), seq: 0, msgT: 0, idleT: 0,
};
const input = $('#vs-q'), list = $('#vs-list'), status = $('#vs-status'), detail = $('#vs-detail'), toast = $('#vs-toast'), modes = $('#vs-modes');

async function api(path, opts = {}) {
  const init = { credentials: 'same-origin', headers: { Accept: 'application/json' }, ...opts };
  if (opts.json !== undefined) { init.body = JSON.stringify(opts.json); init.headers['Content-Type'] = 'application/json'; delete init.json; }
  const r = await fetch('/api/skjold' + path, init);
  if (r.status === 401) { location.href = `/login?next=${encodeURIComponent('/verksted/sok')}`; throw new Error('Ikke innlogget'); }
  const d = r.headers.get('content-type')?.includes('json') ? await r.json() : null;
  if (!r.ok) throw Object.assign(new Error(d?.error || `Feil ${r.status}`), { status: r.status, body: d });
  return d;
}

function say(text, ms = 4000) {
  toast.textContent = text; toast.hidden = !text;
  clearTimeout(S.msgT);
  if (text) S.msgT = setTimeout(() => { toast.hidden = true; }, ms);
}

/* ---------------- Søk ---------------- */

let debT = 0;
function onInput() {
  S.q = input.value; S.armed = false; S.result = null;
  clearTimeout(debT);
  if (!S.q.trim()) { S.items = []; S.total = 0; S.lines = null; S.sel = -1; S.loading = false; paint(); return; }
  S.loading = true; paintStatus();
  debT = setTimeout(search, DEBOUNCE_MS);
}
/** Ett søk per linje, husket per søketekst, så bare den nye linjen hentes når man skriver «+ noe». */
function termHits(text) {
  const k = text.toLowerCase();
  if (!S.terms.has(k)) {
    const p = api(`/parts?q=${encodeURIComponent(text)}&limit=${LINE_LIMIT}`).then((d) => d.items ?? []);
    p.catch(() => S.terms.delete(k));
    S.terms.set(k, p);
  }
  return S.terms.get(k);
}
async function search() {
  const q = S.q.trim(), my = ++S.seq;
  if (!q) return;
  try {
    if (isMulti(q, S.mode)) {
      const terms = parseTerms(q), prev = new Map((S.lines ?? []).map((l) => [l.text.toLowerCase(), l.pick]));
      const hits = await Promise.all(terms.map((t) => termHits(t.text)));
      if (my !== S.seq) return;
      S.lines = terms.map((t, i) => ({ ...t, hits: hits[i], pick: Math.min(prev.get(t.text.toLowerCase()) ?? 0, Math.max(0, hits[i].length - 1)) }));
      S.items = []; S.total = 0;
      S.sel = Math.min(Math.max(S.sel, 0), S.lines.length - 1);
    } else {
      const d = await api(`/parts?q=${encodeURIComponent(q)}&limit=${LIMIT}`);
      if (my !== S.seq) return; // et nyere søk er på vei
      S.lines = null; S.items = d.items ?? []; S.total = d.total ?? S.items.length; S.sel = S.items.length ? 0 : -1;
    }
    S.offline = false;
  } catch (e) {
    if (my !== S.seq) return;
    S.offline = e instanceof TypeError; if (!S.offline) say(e.message);
  }
  S.loading = false;
  paint();
}

/* ---------------- Tegning ---------------- */

async function loadCabs() {
  try { for (const c of await api('/cabinets')) S.cabs.set(String(c.id), c); } catch { /* tegningen faller bort, resten virker */ }
}
async function mapOf(cabId) {
  const k = String(cabId);
  if (!S.maps.has(k)) S.maps.set(k, api(`/cabinets/${encodeURIComponent(k)}/map`).catch(() => null));
  return S.maps.get(k);
}

/* ---------------- Visning ---------------- */

const picked = (l) => l?.hits?.[l.pick ?? 0] ?? null;
function paintStatus() {
  status.textContent = statusText(S);
  status.classList.toggle('armed', S.armed);
}
function paintModes() {
  modes.innerHTML = MODES.map((m) => `<button type="button" class="vs-mode${m.id === S.mode ? ' on' : ''}" data-mode="${m.id}" aria-pressed="${m.id === S.mode}">${esc(m.name)}<kbd>${m.key}</kbd></button>`).join('');
  document.body.dataset.mode = S.mode;
}
function paint() {
  paintStatus();
  const n = S.lines ? S.lines.length : S.items.length;
  list.innerHTML = S.lines
    ? S.lines.map((l, i) => lineHtml(l, i, S.sel, S.colors.get(picked(l)?.id))).join('')
    : S.items.map((p, i) => rowHtml(p, i, S.sel, S.q)).join('');
  input.setAttribute('aria-activedescendant', S.sel >= 0 && S.sel < n ? `vs-r${S.sel}` : '');
  list.querySelector('.vs-row.on')?.scrollIntoView({ block: 'nearest' });
  paintDetail();
}

let detSeq = 0;
async function paintDetail() {
  const my = ++detSeq;
  document.body.classList.toggle('has-q', !!S.q.trim() || !!S.result);
  if (S.result) { detail.innerHTML = resultHtml(S.result.mode, S.result.r); return; }
  const p = S.lines ? picked(S.lines[S.sel]) : S.items[S.sel];
  if (!p) {
    const m = MODES.find((x) => x.id === S.mode);
    detail.innerHTML = S.q.trim() ? '' : `<p class="vs-hint">Verksted · ${S.mode === 'finn' ? 'søk i delene' : esc(m.name.toLowerCase())}</p>`;
    return;
  }
  const l = p.location ?? {}, cab = l.cabinetId != null ? S.cabs.get(String(l.cabinetId)) : null;
  const line = S.lines?.[S.sel];
  const head = `<span class="vs-kick">${esc(l.cabinet || 'Uten skap')}</span>
    <h2 class="vs-place">${esc(placeText(p))}</h2>
    ${l.label && !/^R\d+·S\d+$/.test(l.label) ? `<p class="vs-label">Etikett: ${esc(l.label)}</p>` : ''}
    <p class="vs-pname">${esc(p.name)}</p>
    <p class="vs-facts"><b class="${p.low ? 'low' : ''}">${esc(qtyText(p))}</b>${p.low && p.minQty != null ? ` <span>(min. ${esc(nbNum(p.minQty))})</span>` : ''}${specsText(p) ? ` · ${esc(specsText(p))}` : ''}</p>
    ${p.description ? `<p class="vs-desc">${esc(p.description)}</p>` : ''}
    ${line && S.mode !== 'finn' ? `<p class="vs-facts">${S.mode === 'inn' ? 'Legger tilbake' : 'Tar ut'} <b>${esc(nbNum(line.qty))} ${esc(p.unit || 'stk')}</b></p>` : ''}
    ${keysHint(l)}`;
  const ph = p.photos?.[0], photo = ph?.url ? `<img class="vs-photo" src="${esc(ph.url)}" alt="" decoding="async">` : '';
  detail.innerHTML = `<div class="vs-dtop"><div>${head}</div>${photo}</div><div class="vs-draw" aria-hidden="true"></div>`;
  if (!cab || !l.row) return;
  const map = await mapOf(cab.id);
  if (my !== detSeq || !map) return;
  // Listevisning: alle linjene i samme skap merket med nummer (og LED-fargen etter Enter). Ellers bare den valgte skuffen.
  const marks = S.lines ? S.lines.map((x, i) => ({ p: picked(x), n: i + 1 })).filter((x) => x.p?.location?.row && String(x.p.location.cabinetId) === String(cab.id))
    .map(({ p: q, n }) => ({ row: q.location.row, col: q.location.col, n, color: S.colors.get(q.id) })) : null;
  const opt = marks ? { marks } : { sel: { row: l.row, col: l.col, compartment: l.compartment }, pulse: true };
  detail.querySelector('.vs-draw').innerHTML = `<div class="sk76 vs-sk">${drawCabinet76(cab, map, opt)}</div>`;
}
function keysHint(l) {
  if (S.lines) {
    if (S.mode === 'finn') return '<p class="vs-keys"><kbd>Enter</kbd> lyser opp alle skuffene · <kbd>PgUp</kbd>/<kbd>PgDn</kbd> bytter treff</p>';
    return `<p class="vs-keys"><kbd>Enter</kbd> lyser opp, <kbd>Enter</kbd> igjen ${S.mode === 'inn' ? 'legger tilbake' : 'tar ut'} · <kbd>PgUp</kbd>/<kbd>PgDn</kbd> bytter treff</p>`;
  }
  return l.row ? '<p class="vs-keys"><kbd>Enter</kbd> lyser opp skuffen</p>' : '';
}

/* ---------------- Handlinger ---------------- */

async function light() {
  const p = S.items[S.sel];
  if (!p) return;
  if (!p.location?.row) { say('Delen har ingen plass i et skap'); return; }
  try { say(lightText(await api('/locate', { method: 'POST', json: { partId: p.id } }), p)); } catch (e) { say(lightText(e.body ?? { error: e.message }, p), 6000); }
}
/** Tenner alle linjene, hver i sin farge. Fargene vises også på skjermen. */
async function lightAll() {
  const ids = itemsOf(S.lines).map((x) => x.partId);
  if (!ids.length) { say('Ingen av linjene har treff'); return false; }
  try {
    const r = await api('/locate', { method: 'POST', json: { partIds: ids, colors: true } });
    S.colors = new Map((r.lit ?? []).filter((x) => x.partId != null).map((x) => [x.partId, x.color]));
    const noPlace = (r.skipped ?? []).filter((x) => x.code === 'no_location').length;
    say(`${nbNum(r.lit?.length ?? 0)} ${r.lit?.length === 1 ? 'skuff lyser' : 'skuffer lyser'}${noPlace ? ` · ${nbNum(noPlace)} uten plass` : ''}`);
  } catch (e) {
    S.colors = new Map();
    say(e.body?.error || e.message, 6000); // f.eks. LED ikke satt opp: man kan fortsatt ta ut og legge tilbake
  }
  return true;
}
async function commit() {
  const items = itemsOf(S.lines), mode = S.mode;
  if (!items.length) return;
  try {
    const r = await api(mode === 'inn' ? '/picklist/return' : '/picklist/take', { method: 'POST', json: { items } });
    S.undo = { undo: r.undo, mode };
    input.value = ''; S.q = ''; S.lines = null; S.items = []; S.sel = -1; S.armed = false; S.terms.clear();
    S.result = { mode, r };
    say(`${mode === 'inn' ? 'Lagt tilbake' : 'Tatt ut'}: ${nbNum(r.parts.length)} ${r.parts.length === 1 ? 'del' : 'deler'}. Ctrl+Z angrer.`, 6000);
  } catch (e) { S.armed = false; say(e.body?.error || e.message, 6000); }
  paint();
}
async function undo() {
  if (!S.undo) { say('Ingenting å angre'); return; }
  try {
    await api('/picklist/undo', { method: 'POST', json: { undo: S.undo.undo } });
    say(S.undo.mode === 'inn' ? 'Angret: lagt tilbake' : 'Angret: tatt ut');
    S.undo = null; S.result = null; S.terms.clear();
  } catch (e) { say(e.body?.error || e.message, 6000); }
  paint();
}
async function enter() {
  clearTimeout(debT);
  if (S.loading) await search();
  if (!S.lines) return light();
  if (S.mode === 'finn') { await lightAll(); paint(); return; }
  if (S.armed) return commit();
  if (await lightAll()) S.armed = true;
  paint();
}
function setMode(m) {
  input.focus();
  if (m === S.mode) return;
  S.mode = m; S.armed = false; S.result = null; S.colors = new Map();
  paintModes();
  if (S.q.trim()) { S.loading = true; paintStatus(); search(); } else paint();
}
function clear() {
  input.value = ''; S.colors = new Map(); S.result = null; onInput();
  api('/locate/off', { method: 'POST' }).catch(() => {});
}
function pickAlt(dir) {
  const l = S.lines?.[S.sel];
  if (!l || l.hits.length < 2) return;
  l.pick = (l.pick + dir + l.hits.length) % l.hits.length;
  S.armed = false; S.colors = new Map();
  paint();
}

document.addEventListener('keydown', (e) => {
  bump();
  const a = keyAction(e);
  if (!a) { if (document.activeElement !== input && e.key.length === 1 && !e.ctrlKey && !e.metaKey) input.focus(); return; }
  e.preventDefault();
  const n = S.lines ? S.lines.length : S.items.length;
  if (S.lines && (a === 'next5' || a === 'prev5')) pickAlt(a === 'next5' ? 1 : -1);
  else if (a === 'next' || a === 'prev' || a === 'next5' || a === 'prev5') {
    S.sel = moveSel(S.sel, n, a.startsWith('next') ? (a.endsWith('5') ? 5 : 1) : (a.endsWith('5') ? -5 : -1));
    paint();
  } else if (a === 'light') enter();
  else if (a === 'clear') clear();
  else if (a === 'undo') undo();
  else if (a === 'mode' || a === 'modePrev') setMode(nextMode(S.mode, a === 'mode' ? 1 : -1));
  else if (a.startsWith('mode:')) setMode(a.slice(5));
});
input.addEventListener('input', onInput);
// Kiosk: fokus tilbake til søkefeltet når man klikker et annet sted.
input.addEventListener('blur', () => setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) input.focus(); }, 0));
list.addEventListener('click', (e) => {
  const li = e.target.closest('[data-i]'); if (!li) return;
  bump();
  const i = +li.dataset.i;
  if (i === S.sel) { if (S.lines) pickAlt(1); else light(); } else { S.sel = i; paint(); }
  input.focus();
});
list.addEventListener('dblclick', (e) => { if (!S.lines && e.target.closest('[data-i]')) light(); });
modes.addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) { bump(); setMode(b.dataset.mode); } });

/* ---------------- Tomgang og nett ---------------- */

function bump() {
  clearTimeout(S.idleT);
  S.idleT = setTimeout(() => {
    if (input.value || S.result) clear();
    S.undo = null; setMode('finn');
    S.cabs.clear(); S.maps.clear(); S.terms.clear(); loadCabs();
  }, IDLE_MS);
}
addEventListener('online', () => { S.offline = false; if (S.q.trim()) search(); else paint(); });
addEventListener('offline', () => { S.offline = true; paintStatus(); });

const tick = () => { $('#vs-clock').textContent = new Date().toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' }); };
tick(); setInterval(tick, 15_000);
paintModes();
loadCabs().then(() => { paint(); input.focus(); });
bump();
