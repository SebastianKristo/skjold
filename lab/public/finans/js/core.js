// Felles for desktop og mobil: API, formatering, tilstand og små grafhjelpere.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

// 401: sjekk at økten faktisk er borte (ikke bare manglende tilgang til ett endepunkt). På mobil vises Papir-innloggingen
// i appen (mobile-gate.js); på desktop sendes brukeren til /login som før. Feilen vises ikke som en toast.
const mobileUi = () => !new URLSearchParams(location.search).has('desktop') && (matchMedia('(max-width: 899px)').matches || (matchMedia('(pointer: coarse)').matches && matchMedia('(max-width: 1100px)').matches));
let gateShown = false;
async function authLost() {
  const st = await fetch('/api/me', { cache: 'no-store' }).then((r) => r.status).catch(() => 0);
  if (st !== 401) { const e = new Error('Ingen tilgang'); e.status = 401; throw e; }
  if (!gateShown) {
    gateShown = true;
    if (location.pathname === '/finans/lab') location.href = '/login?next=/finans/lab';
    else if (mobileUi()) import('./mobile-gate.js').then((g) => g.showLogin()).catch(() => { location.href = '/login?next=/finans/'; });
    else location.href = '/login?next=/finans/';
  }
  const e = new Error('Ikke innlogget'); e.auth = true; throw e;
}

export async function api(path, opts = {}) {
  const init = { ...opts, headers: { ...(opts.headers ?? {}) } };
  if (opts.json !== undefined) { init.body = JSON.stringify(opts.json); init.headers['Content-Type'] = 'application/json'; delete init.json; }
  const res = await fetch('/finans/api' + path, init);
  if (res.status === 401) await authLost();
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text();
  if (!res.ok) throw Object.assign(new Error(data?.error || `Feil ${res.status}`), { status: res.status, kode: data?.kode ?? null, data: typeof data === 'object' ? data : null }); // prompt 50: kode
  return data;
}

/* ---------- Tall og datoer (norsk format, minus som −) ---------- */
const nf2 = new Intl.NumberFormat('nb-NO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('nb-NO', { maximumFractionDigits: 0 });
export const n2 = (v) => nf2.format(Math.abs(v ?? 0));
export const n0 = (v) => nf0.format(Math.round(Math.abs(v ?? 0)));
export const sgn = (v) => (v < 0 ? '−' : '+') + n2(v);
export const neg = (v) => (v < 0 ? '−' : '') + n2(v);
export const neg0 = (v) => (v < 0 ? '−' : '') + n0(v);
export const k = (v) => (Math.abs(v) >= 1000 ? nf0.format(Math.round(v / 1000)) + 'k' : nf0.format(v));
export const parseAmount = (s) => { const v = parseFloat(String(s ?? '').replace(/\s| /g, '').replace('−', '-').replace(',', '.')); return Number.isFinite(v) ? v : null; };
export const dd = (d) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}` : '–');
export const dLong = (d) => new Date(d + 'T12:00').toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' });
export const dWeek = (d) => new Date(d + 'T12:00').toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'short' });
export const today = () => new Date().toLocaleDateString('sv-SE');
export const monthName = (m, long = true) => { const s = new Date(m + '-15T12:00').toLocaleDateString('nb-NO', { month: long ? 'long' : 'short' }).replace('.', ''); return s; };
export const cap = (s) => String(s).replace(/^./, (c) => c.toUpperCase());
export const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
export const ini = (t) => (String(t ?? '').replace(/[^A-Za-zÆØÅæøå0-9]/g, '').slice(0, 1) || '•').toUpperCase();
export const rgba = (h, a) => { const n = parseInt(String(h).slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
export const greet = () => { const h = new Date().getHours(); return (h < 5 ? 'God natt' : h < 10 ? 'God morgen' : h < 12 ? 'God formiddag' : h < 18 ? 'God ettermiddag' : h < 23 ? 'God kveld' : 'God natt'); };
export const pctChange = (a, b) => (b ? ((a - b) / b) * 100 : null);

/* ---------- Tilstand ---------- */
export const S = {
  boot: null, summary: null, tx: null, receipts: null, recurring: null, report: null, ai: null, tokens: null,
  ui: { page: 'ov', q: '', cat: '', acc: '', type: '', sel: null, selRc: null, mode: 'month', rap: 'month', hov: null, setTab: 'gen', add: null, msg: {}, month: null },
};
const subs = new Set();
export const onChange = (fn) => subs.add(fn);
export const render = () => subs.forEach((fn) => fn());

let toastTimer;
// Prompt 32 (claude-code-boliger-toast-farge.md): faste farger, «ink»-bakgrunn og «card»-tekst. Aldri «bg», som er
// gjennomsiktig inne i FinansHub på web (da ble toasten en tom svart boks). 11 × 18 px, radius 20, maks 90 vw, 2,2 s.
export function toast(text) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  const h = document.documentElement, dark = h.dataset.theme === 'mork' || h.dataset.theme === 'glod';
  Object.assign(el.style, { background: dark ? '#ece8df' : '#1b1a17', color: dark ? '#121210' : '#ffffff', padding: '11px 18px', borderRadius: '20px', maxWidth: '90vw', boxSizing: 'border-box', textAlign: 'center' });
  el.textContent = String(text ?? '') || 'Lagret'; el.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
}

// loader.js starter /bootstrap parallelt med at modulene lastes (prompt 21); svaret brukes én gang hvis det er gyldig.
async function earlyBoot() {
  const p = window.__fhBoot;
  window.__fhBoot = null;
  if (!p) return null;
  try {
    const r = await p;
    return r && r.ok && r.headers.get('content-type')?.includes('json') ? await r.json() : null;
  } catch { return null; }
}
export async function loadBoot() {
  S.boot = (await earlyBoot()) ?? await api('/bootstrap');
  S.ui.month ??= S.boot.month;
  // Kontobytte: tøm den forrige brukerens cacher. Dynamisk import, så appskallet virker uten nett (sw.js cacher bare /assets/finans/).
  if (S.boot.me?.id) import('../../js/usercache.js').then((m) => m.noteUser(S.boot.me.id)).catch(() => {});
}
export async function loadSummary() { S.summary = await api('/summary?month=' + (S.ui.month ?? '')); }
export async function loadTx({ expenses = false } = {}) {
  const u = S.ui, p = new URLSearchParams();
  if (u.q) p.set('q', u.q); if (u.cat) p.set('category', u.cat); if (u.acc) p.set('account', u.acc); if (u.type) p.set('type', u.type);
  if (expenses) { p.set('type', 'ut'); p.set('expenses', '1'); }
  S.tx = await api('/transactions?' + p);
}
export async function loadReceipts() { S.receipts = await api('/receipts'); }
export async function loadRecurring() { S.recurring = await api('/recurring'); }
export async function loadReport() { S.report = await api(`/reports?mode=${S.ui.rap}&month=${S.ui.month ?? ''}`); }
export async function loadAi() { try { S.ai = await api('/health/ai'); } catch { S.ai = null; } }

export const catById = (id) => S.boot?.categories.find((c) => c.id === id);
export const cats = (kind) => (S.boot?.categories ?? []).filter((c) => !kind || c.kind === kind);
export const accs = () => S.boot?.accounts ?? [];

/* ---------- Kvitteringsbilder: nedskalering i nettleseren ---------- */
async function toJpeg(file, max, q) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = new OffscreenCanvas(Math.round(bmp.width * s), Math.round(bmp.height * s));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.convertToBlob({ type: 'image/jpeg', quality: q });
}
// Originalen sendes urørt; i tillegg en ~1600 px JPEG (85 %) til AI-en og et miniatyrbilde.
// original:false (mobilvalget «Lagre originalbildet» av) sender bare den nedskalerte JPEG-en.
// Prompt 48 (WEB48): bilder går til POST /receipts/scan (serveren kjører Mac-OCR → Tesseract → Gemini og kontrollerer svaret);
// nettleseren leser ingenting selv. PDF og andre filer går til /receipts som før. Svaret er den lagrede kvitteringen
// (receiptOut) + scan48 (veien, usikre felt, stegene). Eldre server (404/405) → /receipts. Kjeden kan ta tid: brytes
// forbindelsen etter lang venting (proxy-tidsavbrudd), fullfører serveren likevel, så kvitteringen legges ikke i køen på nytt.
const SCAN48_IMG = /^image\/(jpeg|png|webp|heic|heif)$/i;
let scan48Off = false;
const build48 = () => document.querySelector('meta[name="nordlys-build"]')?.content || 'web';
export async function uploadReceipt(file, accountId, { original = true } = {}) {
  const fd = new FormData();
  let scan = null, thumb = null;
  if (file.type.startsWith('image/')) {
    try { scan = await toJpeg(file, 1600, 0.85); thumb = await toJpeg(file, 240, 0.75); } catch { /* HEIC o.l. – serveren bruker originalen */ }
  }
  if (!scan48Off && (SCAN48_IMG.test(file.type) || (!file.type && /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name ?? '')))) {
    const f48 = new FormData();
    // Prompt 51 (RCPTUI51): OCR-en på serveren trenger full oppløsning – originalen sendes alltid som «image» når den finnes.
    // Med «Lagre originalbildet» av sendes en oppreist JPEG på høyst 2560 px (aldri ned mot 1600 px), og 1600 px-kopien som «scan».
    let big = null;
    if (!original) { try { big = await toJpeg(file, 2560, 0.9); } catch { /* kan ikke tegnes – originalen under */ } }
    if (big) f48.append('image', big, (file.name || 'kvittering').replace(/\.\w+$/, '') + '.jpg');
    else f48.append('image', file, file.name || 'kvittering.jpg');
    if (scan) f48.append('scan', scan, 'scan.jpg');
    if (thumb) f48.append('thumb', thumb, 'thumb.jpg');
    f48.append('client', JSON.stringify({ platform: 'web', version: build48() }));
    const t0 = Date.now();
    try {
      const r = await api('/receipts/scan', { method: 'POST', body: f48 });
      let out = { ...(r.stored ?? {}), id: r.receipt_id ?? r.stored?.id, scan48: r };
      if (accountId && out.id) { try { out = { ...out, ...(await api(`/receipts/${out.id}`, { method: 'PATCH', json: { accountId } })), scan48: r }; } catch { /* kontoen kan velges i skjemaet */ } }
      return out;
    } catch (e) {
      if (e.status === 404 || e.status === 405) scan48Off = true; // eldre server: vanlig opplasting under
      else if (Date.now() - t0 > 25_000 && (e instanceof TypeError || [502, 503, 504, 520, 522, 524].includes(e.status))) return { id: null, pending48: true, message: 'Kvitteringen leses fortsatt på serveren – den dukker opp i køen om litt' };
      else throw e;
    }
  }
  if (!original && scan) fd.append('file', scan, (file.name || 'kvittering').replace(/\.\w+$/, '') + '.jpg');
  else { fd.append('file', file); if (scan) fd.append('scan', scan, 'scan.jpg'); }
  if (thumb) fd.append('thumb', thumb, 'thumb.jpg');
  if (accountId) fd.append('accountId', accountId);
  return api('/receipts', { method: 'POST', body: fd });
}

/* ---------- Grafer ---------- */
export const smooth = (pts) => pts.reduce((s, [x, y], i, a) => { if (!i) return `M${x} ${y}`; const [px, py] = a[i - 1]; const cx = (px + x) / 2; return `${s} C${cx} ${py} ${cx} ${y} ${x} ${y}`; }, '');
export function spark(values, w = 96, h = 46) {
  if (!values.length) return { line: '', area: '' };
  const mx = Math.max(...values), mn = Math.min(...values), r = mx - mn || 1;
  const pts = values.map((v, i) => [(i * w) / Math.max(1, values.length - 1), h - 4 - ((v - mn) / r) * (h - 8)]);
  const line = smooth(pts);
  return { line, area: `${line} L${w} ${h} L0 ${h} Z` };
}
export function conic(parts, total, gapDeg = 0, rest = '#24242A') {
  let a = 0;
  const segs = parts.filter((p) => p.value > 0).map((p) => { const a0 = a; a += (p.value / (total || 1)) * 360; return `${p.color} ${a0}deg ${Math.max(a0, a - gapDeg)}deg${gapDeg ? `,#141418 ${a - gapDeg}deg ${a}deg` : ''}`; });
  if (a < 360) segs.push(`${rest} ${a}deg 360deg`);
  return `conic-gradient(${segs.join(',')})`;
}

export const ICONS = {
  ov: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z', tx: 'M7 4L3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7', kv: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6',
  bud: 'M12 3v9h9A9 9 0 1 1 12 3zM15 3.5A9 9 0 0 1 20.5 9H15z', fast: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z', konto: 'M3 7h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l12-4v4M17 13h.01',
  rap: 'M4 20V10M10 20V4M16 20v-7M22 20H2', inn: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4', scan: 'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M8 12h8',
  home: 'M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z', list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01', me: 'M20 21a8 8 0 0 0-16 0M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  plus: 'M12 5v14M5 12h14', down: 'M12 3v12M7 10l5 5 5-5M5 21h14', bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7', wallet: 'M3 7h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l12-4v4',
  up: 'M12 19V5M5 12l7-7 7 7', dn: 'M12 5v14M5 12l7 7 7-7', pie: 'M12 3v9h9A9 9 0 1 1 12 3z',
};
export const icon = (k, size = 18, stroke = 'currentColor', w = 2) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[k]}"/></svg>`;

/* ---------- Logoer og AI-sammendrag (✦) ---------- */
// Logoregisteret (prompt 20): /finans/api/logos/registry gir kjente butikker og tjenester med domene, aliaser og farge.
// Banktekster («VIPPS*REMA 1000 ULLEVÅL») matches mot navn og aliaser, så butikker og transaksjoner uten domene også får logo.
// Bildet kommer fra /finans/api/logos/file/:id; mangler filen, prøves faviconen for domenet, og til slutt vises bokstaven.
// Registeret caches i localStorage (samme nøkkel og form som mobilen, «fh_logoreg») og hentes på nytt med ETag.
const REG_KEY = 'fh_logoreg';
const REG = { items: null, by: null, dom: null, keys: [], t: 0 };
const regNorm = (s) => String(s ?? '').toLowerCase().replace(/ü/g, 'u').replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'a').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/^(vipps\*|vipps |klarna\*|klarna |iz \*|izettle\*|sumup ?\*|zettle_\*|paypal \*|nets\*|dnb\*|varekjop |kortkjop |visa |bankaxept )+/g, '')
  .replace(/\*+/g, ' ').replace(/\b\d+\b/g, ' ').replace(/[^a-z0-9.&+ ]/g, ' ').replace(/\s+/g, ' ').trim();
function regIndex(items) {
  const by = new Map(), dom = new Map();
  for (const it of items) {
    if (it.domene) dom.set(String(it.domene).toLowerCase().replace(/^www\./, ''), it);
    for (const n of [it.navn, it.id, ...(it.alias ?? [])]) { const k = regNorm(n); if (k && !by.has(k)) by.set(k, it); }
  }
  Object.assign(REG, { items, by, dom, keys: [...by.keys()].filter((k) => k.length >= 3).sort((a, b) => b.length - a.length) });
}
try { const c = JSON.parse(localStorage.getItem(REG_KEY) || 'null'); if (Array.isArray(c?.items)) regIndex(c.items); } catch { /* privat modus */ }
/** Henter registeret (høyst hver sjette time). Tåler en eldre server uten endepunktet (404 → bokstav/favicon som før). */
export async function loadLogoRegistry() {
  if (Date.now() - REG.t < 6 * 3600_000) return false;
  REG.t = Date.now();
  let etag = null;
  try { etag = JSON.parse(localStorage.getItem(REG_KEY) || 'null')?.etag ?? null; } catch {}
  try {
    const r = await fetch('/finans/api/logos/registry', { headers: etag && REG.items ? { 'If-None-Match': etag } : {} });
    if (r.status === 304 || !r.ok || !r.headers.get('content-type')?.includes('json')) return false;
    const j = await r.json(), items = Array.isArray(j) ? j : j?.items;
    if (!Array.isArray(items)) return false;
    regIndex(items);
    try { localStorage.setItem(REG_KEY, JSON.stringify({ etag: r.headers.get('etag'), version: j.version, items })); } catch {}
    return true;
  } catch { return false; }
}
/** Treff i registeret for en transaksjon, kvittering eller butikk: domene, så eksakt navn/alias, så prefiks. */
export function logoMatch(t) {
  if (!REG.by) return null;
  if (t?.domain) { const d = REG.dom.get(String(t.domain).toLowerCase().replace(/^www\./, '')); if (d) return d; }
  for (const raw of [t?.merchant, t?.description, t?.name]) {
    const q = regNorm(raw);
    if (!q) continue;
    if (REG.by.has(q)) return REG.by.get(q);
    for (const k of REG.keys) if (q.startsWith(k + ' ') || q === k) return REG.by.get(k);
  }
  return null;
}
// Prompt 73 (LOGO73): brukerens egne logovalg («Endre logo») per butikk. GET /finans/api/merchants/logo-overrides gir
// {names: {«rått navn i små bokstaver»: url | ""}} ("" = initialer). Vinner over alt annet i logo(), overalt i Finans.
const OV73_KEY = 'fh_logo_ov';
const OV73 = { names: {}, t: 0, busy: null };
try { const c = JSON.parse(localStorage.getItem(OV73_KEY) || 'null'); if (c?.names && typeof c.names === 'object') OV73.names = c.names; } catch { /* privat modus */ }
/** Henter overstyringene (høyst hvert minutt, eller med force). Tegner på nytt når noe endret seg. */
export function loadLogoOv73(force = false) {
  if (OV73.busy) return OV73.busy;
  if (!force && Date.now() - OV73.t < 60_000) return Promise.resolve(false);
  OV73.t = Date.now();
  OV73.busy = fetch('/finans/api/merchants/logo-overrides').then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? r.json() : null)).then((j) => {
    if (!j?.names || typeof j.names !== 'object') return false;
    const changed = JSON.stringify(j.names) !== JSON.stringify(OV73.names);
    OV73.names = j.names;
    try { localStorage.setItem(OV73_KEY, JSON.stringify({ names: j.names })); } catch { /* */ }
    if (changed) render();
    return changed;
  }).catch(() => false).finally(() => { OV73.busy = null; });
  return OV73.busy;
}
/** Setter én overstyring lokalt med en gang (etter PUT), før kartet er hentet på nytt. url: string, "" (initialer) eller null (fjern). */
export function setLogoOv73(names, url) {
  for (const n of names) { const k = String(n ?? '').trim().toLowerCase(); if (!k) continue; if (url === null) delete OV73.names[k]; else OV73.names[k] = url; }
  try { localStorage.setItem(OV73_KEY, JSON.stringify({ names: OV73.names })); } catch { /* */ }
}
/** Overstyrt logo for en transaksjon/butikk: url, "" (initialer) eller undefined (ingen overstyring). */
export function logoOv73(t) {
  for (const raw of [t?.merchant, t?.description, t?.name]) {
    const k = String(raw ?? '').trim().toLowerCase();
    if (k && Object.prototype.hasOwnProperty.call(OV73.names, k)) { const v = OV73.names[k]; return typeof v === 'string' && (v === '' || /^\/finans\/api\//.test(v)) ? v : undefined; }
  }
  return undefined;
}
const DEF_COLOR = '#A0A0AA';
export function logo(t, size = 40, radius = 12) {
  const ov73 = logoOv73(t);
  if (ov73 !== undefined) {
    const nm = t?.description ?? t?.merchant ?? t?.name ?? '', col = t?.color && t.color !== DEF_COLOR ? t.color : DEF_COLOR;
    const bx = `width:${size}px;height:${size}px;border-radius:${radius}px;flex:none`;
    if (ov73) return `<span class="m-logo tint" style="${bx};--ini-c:${esc(col)}"><img src="${esc(ov73)}" alt="" loading="lazy" width="${size - 8}" height="${size - 8}"><i>${esc(ini(nm))}</i></span>`;
    return `<span class="m-ini tint" style="${bx};--ini-c:${esc(col)};font-size:${Math.round(size * 0.4)}px">${esc(ini(nm))}</span>`;
  }
  const it = logoMatch(t);
  const name = t?.description ?? t?.merchant ?? t?.name ?? it?.navn ?? '';
  const color = (t?.color && t.color !== DEF_COLOR ? t.color : it?.farge) || t?.color || DEF_COLOR;
  const box = `width:${size}px;height:${size}px;border-radius:${radius}px;flex:none`;
  const domain = t?.domain || it?.domene || null;
  const fav = domain ? `/finans/api/logo/${encodeURIComponent(domain)}` : null;
  // Prompt 52: serverens merchant_logo (lokal logo-cache, /finans/api/logos52) går foran registeret og favicon.
  const ml = t?.merchant_logo?.url && /^\/finans\/api\//.test(t.merchant_logo.url) ? t.merchant_logo.url : null;
  const src = ml ?? (it && it.hasFile !== false ? `/finans/api/logos/file/${encodeURIComponent(it.id)}` : fav);
  // Initialene får fargen som --ini-c; finans.css gjør teksten lesbar mot den tonede flaten i lys og mørk modus.
  if (src) return `<span class="m-logo tint" style="${box};--ini-c:${esc(color)}"><img src="${src}"${src !== fav && fav ? ` data-fb="${fav}"` : ''} alt="" loading="lazy" width="${size - 8}" height="${size - 8}"><i>${esc(ini(name))}</i></span>`;
  return `<span class="m-ini tint" style="${box};--ini-c:${esc(color)};font-size:${Math.round(size * 0.4)}px">${esc(ini(name))}</span>`;
}
export const aiLine = (s, cls = 'ai') => (s ? `<span class="${cls}">✦ ${esc(s)}</span>` : '');

// Mat-API-et ligger utenfor /finans/api.
export async function matApi(path, opts = {}) {
  const init = { ...opts, headers: { ...(opts.headers ?? {}) } };
  if (opts.json !== undefined) { init.body = JSON.stringify(opts.json); init.headers['Content-Type'] = 'application/json'; delete init.json; }
  const res = await fetch('/mat/api' + path, init);
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) throw new Error(data?.error || `Mat svarte ${res.status}`);
  return data;
}
// Domene-API-et (Homelab) ligger også utenfor /finans/api.
export async function domApi(path, opts = {}) {
  const init = { ...opts, headers: { ...(opts.headers ?? {}) } };
  if (opts.json !== undefined) { init.body = JSON.stringify(opts.json); init.headers['Content-Type'] = 'application/json'; delete init.json; }
  const res = await fetch('/domains/api' + path, init);
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) throw new Error(data?.error || `Domener svarte ${res.status}`);
  return data;
}
Object.assign(ICONS, {
  globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20',
  sub: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  dir: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  finn: 'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  key: 'M15.5 7.5l3 3L22 7l-3-3M15.5 7.5L19 4M11.4 11.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8zM11.4 11.6L15.5 7.5',
  look: 'M12 3a9 9 0 1 0 0 18c1 0 1.5-.7 1.5-1.5 0-.9-.8-1.3-.8-2.2 0-.8.7-1.5 1.5-1.5H16a5 5 0 0 0 5-5c0-4.3-4-7.8-9-7.8zM7.5 11.5h.01M10.5 7.5h.01M15 8h.01',
  cam: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  srv: 'M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01',
  db: 'M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
  traf: 'M4 20V14M9 20V9M14 20V12M19 20V5M3 20h18', yt: 'M12 14l4-4M3.5 18a9 9 0 1 1 17 0',
  req: 'M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4', dl: 'M20 16.6A5 5 0 0 0 18 7h-1.3A8 8 0 1 0 4 15.3M12 12v9M8 17l4 4 4-4',
  refresh: 'M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6', img: 'M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M15 8h.01', file: 'M14 3H6v18h12V7zM14 3v4h4',
});
ICONS.bes = ICONS.users; ICONS.sik = ICONS.shield;
ICONS.mat = 'M7 3v8a2 2 0 0 0 2 2v8M5 3v6M9 3v6M17 21V3c-2 0-4 2-4 7v4h4';
ICONS.close = 'M6 6l12 12M18 6L6 18';

// Logoer som ikke finnes: vis forbokstaven (CSP stopper inline onerror).
// Registerlogo uten fil (404): prøv faviconen (data-fb) før bokstaven.
document.addEventListener('error', (e) => { const img = e.target; if (img?.tagName === 'IMG' && ['m-logo', 'hlic', 'trk-badge'].some((c) => img.parentNode?.classList?.contains(c))) { if (img.dataset.fb) { img.src = img.dataset.fb; delete img.dataset.fb; return; } img.parentNode.classList.add('err'); img.remove(); } }, true);

// Mobil (prompt 06): Homelab-fanen, Mer-siden, redigering og originaler.
Object.assign(ICONS, {
  hlhome: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z', fin: 'M4 19V5M4 19h16M8 15l4-4 3 3 5-6',
  ai: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z', mer: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  aks: 'M3 17l6-6 4 4 8-8M15 7h6v6', imp: 'M12 3v12M7 10l5 5 5-5M4 21h16', edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  share: 'M12 3v13M7 8l5-5 5 5M5 14v6h14v-6', chev: 'M15 5l-7 7 7 7', clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2', bank: 'M3 10l9-6 9 6M5 10v8M19 10v8M9 10v8M15 10v8M3 20h18',
  hist: 'M12 8v4l3 2M3.5 12a8.5 8.5 0 1 0 2.5-6M3 4v4h4', bus: 'M6 4h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM4 11h16M8 21l2-3M16 21l-2-3',
  cat: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', rule: 'M4 6h16M4 12h10M4 18h6', backup: 'M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6',
  kv2: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', fast2: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2', konto2: 'M3 7h18v12H3zM3 11h18M7 15h3',
  sub2: 'M4 7h16v12H4zM8 3v4M16 3v4M4 11h16', dir2: 'M3 7l2-3h5l2 3h9v12H3zM3 7h18', finn2: 'M12 2l9 5-9 5-9-5zM3 12l9 5 9-5M3 17l9 5 9-5',
});

// Homelab-API-et (/api) brukes av mobilens Homelab-side. Gir null i stedet for å kaste ved 404 (eldre server).
export async function hlApi(path, opts = {}) {
  const init = { ...opts, headers: { ...(opts.headers ?? {}) } };
  if (opts.json !== undefined) { init.body = JSON.stringify(opts.json); init.headers['Content-Type'] = 'application/json'; delete init.json; }
  const res = await fetch('/api' + path, init);
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) { const e = new Error(data?.error || `Skjoldlab svarte ${res.status}`); e.status = res.status; throw e; }
  return data;
}

// Egne navn på menypunkter fra FinansHub → Innstillinger → Sidemeny. Navnene lagres med desktop-ID-ene,
// så mobilens skjermnavn oversettes først.
const NAV_IDS = { hjem: 'ov', home: 'ov', liste: 'tx', list: 'tx', budsjett: 'bud', sok: 'ai' };
export const navName = (id, def) => (S.navLabels ?? S.boot?.navLabels ?? {})[NAV_IDS[id] ?? id] || def;

/* Prompt 30: felles knapp i toppen av ark og fullskjermvisninger (samme som web: Ferdig = pri, Lukk/Avbryt = sec, ‹ Tilbake = back).
   Stilen ligger i finans.css (.sbtn) og bruker temaets --text/--bg. */
export const sheetBtn = (label, attrs = '', kind = 'pri') => `<button type="button" class="sbtn ${kind}" ${attrs}>${kind === 'back' ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>' : ''}<span>${esc(label)}</span></button>`;

// Personlig visning på denne enheten. Tilgang og historiske koblinger beholdes.
const hiddenHomeKey = id => `fh_web_${S.boot?.me?.id ?? S.boot?.me?.username ?? 'local'}_hidden_home_${id}`;
export function homeHidden(home) {
  try { return localStorage.getItem(hiddenHomeKey(home.id)) === '1'; }
  catch { return false; }
}
export function setHomeHidden(id, hidden) {
  if (hidden) localStorage.setItem(hiddenHomeKey(id), '1');
  else localStorage.removeItem(hiddenHomeKey(id));
}

// Bruk medlems-ID fra innlogget brukers egen rad, aldri en annen deltaker.
export function homeRemoval(home) {
  const me = home.members?.find(m => m.you);
  const owner = (me?.role ?? home.role) === 'owner';
  if (!owner && !me?.id) return null;
  return owner
    ? { label: 'Slett bolig', path: `/folders/${home.id}`,
        warning: `Slette «${home.name}» permanent for alle medlemmer? Boligens utgiftsposter og prosjekter slettes. Handlingen kan ikke angres.` }
    : { label: 'Forlat bolig', path: `/folders/${home.id}/members/${me.id}`,
        warning: `Forlate «${home.name}»? De andre beholder boligen. Du må inviteres på nytt for å få tilgang igjen.` };
}
export async function removeHome(home) {
  const action = homeRemoval(home);
  if (!action || !confirm(action.warning)) return false;
  await api(action.path, { method: 'DELETE' });
  try { setHomeHidden(home.id, false); } catch {}
  return true;
}
