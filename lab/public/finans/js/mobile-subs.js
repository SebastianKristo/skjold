// Subscription OS i mobilappen (prompt 11, design «Subscription OS», variant mobile).
// Faner øverst: Hjem · Innsikt · Historikk. «+» åpner arket «Legg til abonnement» (prompt 28, fasit Abonnement Legg til ark):
// én grep-strek, liste med Skjermbilde ✦ AI · Kvittering ✦ AI · Fra transaksjon · Skriv inn selv, farger fra aktivt tema.
// Data fra /finans/api/subscriptions. Feltene categories, byMonth, health, savings og upcoming kommer fra FINANS;
// mangler de (eldre server), regnes et enklere bilde ut her fra abonnementene.
import { sykluser, syklus, erUkesyklus, kjentTrekk, osloMåned } from './sykluser.js';
import { api, hlApi, esc, n0, dd, today, icon, ICONS, logo, parseAmount, navName } from './core.js';
import { m, draw, flash, avatar, backBtn, theme } from './mobile.js';
import { haptic } from './mobile-haptics.js';
import { paper } from './mobile-paper.js';
import * as P27 from './mobile-sokefelt-og-nyheter.js';
import { toJpeg, readShot, errCardHtml, installVision, SLOW_MS } from './sub-shot.js';
import * as P31 from './mobile-glimt.js';
import * as P37B from './mobile-bibel-og-onboarding.js'; // prompt 37: gratis prøveperioder, delte abonnementer, wiggle med skjul

// Prompt 31: Gratis prøveperiode (arket og lagring ligger i mobile-glimt.js). Etter Lagre lukkes arket.
P31.hooks31({ trialSaved: () => { SB.sheet = false; SB.mode = null; }, subsReload: () => subsLoad() });

Object.assign(ICONS, { sins: 'M4 20V10M10 20V4M16 20v-7M22 20H2', shist: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', shome: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z' });

export const SB = { d: null, err: '', tab: 'home', sheet: false, mode: null, f: { name: '', price: '', day: '', cycle: 'monthly' }, cand: null, candErr: '', busy: false, mon: null, done: null };
const TABS = [['home', 'Oversikt', 'shome'], ['ins', 'Innsikt', 'sins'], ['hist', 'Historikk', 'shist']];
const TITLE = { home: 'Abonnementer', ins: 'Innsikt', hist: 'Historikk' }; // Fase 6: en del av Faste betalinger
const CAT_C = { Underholdning: '#FF7A3D', Produktivitet: '#7AA7FF', 'Lagring og sky': '#F2C14E', 'Helse og trening': '#5FD3A8', Transport: '#B79CFF', Annet: '#A0A0AA' };
const CAT_RE = [['Underholdning', /netflix|spotify|hbo|max\b|viaplay|disney|youtube|storytel|tv ?2|apple tv|tidal|audible|nrk|discovery|amazon prime|xbox|playstation|nintendo/i],
  ['Produktivitet', /chatgpt|openai|microsoft|office|adobe|notion|github|1password|claude|anthropic|canva|figma|slack|zoom|todoist/i],
  ['Lagring og sky', /icloud|google one|dropbox|proton|onedrive|backblaze|mega\b|pcloud/i],
  ['Helse og trening', /sats|strava|elixia|fresh fitness|evo|garmin|whoop|headspace|calm/i], ['Transport', /ruter|vy\b|bolt|voi|tier|entur|kolumbus|skyss|atb/i]];
// Syklusene og navnene kommer fra serveren (sykluser.js); ukentlige og kvartalsvise vises som de er.
const MND = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
const kr = (v) => `${n0(v)} kr`;

export async function subsLoad() {
  if (!SO.loaded) { SO.loaded = true; hlApi('/me/layout').then((r) => { if (Array.isArray(r?.subHomeOrder)) { SO.o = r.subHomeOrder; draw(); } if (Array.isArray(r?.subHomeHid)) { SO.h = r.subHomeHid; draw(); } }).catch(() => {}); }
  try { SB.d = await api('/subscriptions'); SB.err = ''; } catch (e) { SB.err = e.message; }
}

/* ---------- Hold inne og dra for å endre rekkefølgen på Hjem (prompt 23) ---------- */
// Hold inne 0,45 s på et kort → redigering: stiplet ramme, kortet som dras forstørres litt, og pillen
// «Dra for å flytte · Tilbakestill · Ferdig» øverst. Trykk inne i kortene er blokkert mens du redigerer.
// Lagres per bruker i /api/me/layout (subHomeOrder), med lokal kopi i sub_home_order.
const SO_D = ['trials', 'ai', 'next7', 'check', 'list']; // prompt 37: GRATIS PRØVEPERIODER øverst
const SO_L = { trials: 'Gratis prøveperioder', ai: 'AI-sparing', next7: 'Neste trekk', check: 'Sjekk', list: 'Kommende trekk' };
export const SO = { h: (() => { try { return JSON.parse(localStorage.getItem('sub_home_hid') || '[]') || []; } catch { return []; } })(), add: false, sw: 0, dirty: false, o: (() => { try { return JSON.parse(localStorage.getItem('sub_home_order') || 'null'); } catch { return null; } })(), on: false, drag: null, t: null, fired: false, x: 0, y: 0, loaded: false, at: 0 };
const soOrder = () => { const o = (SO.o ?? SO_D).filter((k) => SO_D.includes(k)); return [...o, ...SO_D.filter((k) => !o.includes(k))]; };
let soSaveT;
function soSave(o, live = false) {
  SO.o = o;
  // Prompt 37 (krasjfiks): under dra oppdateres bare tilstanden; disk og server skrives én gang ved slipp.
  if (live) { SO.dirty = true; navigator.vibrate?.(4); return; }
  SO.dirty = false;
  try { localStorage.setItem('sub_home_order', JSON.stringify(o)); } catch {}
  clearTimeout(soSaveT);
  soSaveT = setTimeout(() => hlApi('/me/layout', { method: 'PUT', json: { subHomeOrder: o } }).catch(() => {}), 500);
}
const soHome = () => m.screen === 'sub' && !m.sub && SB.tab === 'home' && !SB.ed && !SB.sheet;
export function soDown(e) {
  if (!soHome()) return false;
  const c = e.target.closest?.('[data-sk]');
  if (!c || e.target.closest('[data-soc]')) return false;
  if (SO.on) { SO.drag = c.dataset.sk; c.classList.add('drag'); return true; }
  clearTimeout(SO.t); SO.fired = false; SO.x = e.clientX; SO.y = e.clientY;
  SO.t = setTimeout(() => { SO.fired = true; SO.at = Date.now(); navigator.vibrate?.(15); haptic('tick'); SO.on = true; SO.drag = c.dataset.sk; draw(); }, 450);
  return false;
}
export function soMove(e) {
  if (SO.t && !SO.on && (Math.abs(e.clientX - SO.x) > 8 || Math.abs(e.clientY - SO.y) > 8)) { clearTimeout(SO.t); SO.t = null; }
  const d = SO.drag;
  if (!d || !SO.on) return false;
  if (e.cancelable) e.preventDefault();
  let w = null;
  try { w = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#app [data-sk]') ?? null; } catch { w = null; }
  const to = w?.dataset.sk;
  if (!to || to === d || SO.h.includes(to)) return true;
  // Bytt bare i midtre 30 % av målet, og maks én gang per 140 ms.
  const now = Date.now(); if (now - SO.sw < 140) return true;
  const R = w.getBoundingClientRect(); if (Math.abs(e.clientY - (R.top + R.height / 2)) > R.height * 0.15) return true;
  SO.sw = now;
  const ord = soOrder(), o = ord.filter((x) => x !== d), i = ord.indexOf(d), j = ord.indexOf(to);
  o.splice(o.indexOf(to) + (j > i ? 1 : 0), 0, d);
  soSave(o, true); draw();
  return true;
}
export function soUp() {
  clearTimeout(SO.t); SO.t = null;
  if (SO.drag) { SO.drag = null; if (SO.dirty) soSave(SO.o ?? soOrder()); draw(); return true; }
  return false;
}
const soAttr = (k) => `data-sk="${k}" style="order:${soOrder().indexOf(k)}"`;

/* ---------- Avledede tall (server først, ellers lokalt) ---------- */

const catOf = (x) => x.category || CAT_RE.find(([, re]) => re.test(x.name))?.[0] || 'Annet';
const statusOf = (x) => (!x.active ? 'off' : x.status ?? (x.lowUse ? 'low_use' : 'active'));
const per = (x) => x.monthly ?? 0; // Fase 3: omregningen per måned kommer fra serveren (cycles.js), klienten regner ikke selv
const dayOf = (x) => x.chargeDay ?? (x.nextDate ? +x.nextDate.slice(8, 10) : null);
const items = () => SB.d?.items ?? [];
const act = () => items().filter((x) => x.active);
const ST = { active: ['Aktiv', 'ok'], low_use: ['⚠ Lite brukt', 'warn'], price_up: ['▲ Pris økt', 'up'], off: ['Sagt opp', 'off'] };
function upcoming(n = 7) {
  if (Array.isArray(SB.d?.upcoming)) return SB.d.upcoming.map((u) => ({ ...u, x: items().find((y) => y.id === u.id) })).filter((u) => u.x);
  const t0 = today(), t1 = new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE');
  return act().filter((x) => x.nextDate && x.nextDate >= t0 && x.nextDate <= t1).sort((a, b) => a.nextDate.localeCompare(b.nextDate)).map((x) => ({ id: x.id, date: x.nextDate, amount: x.price, x }));
}
function savings() {
  if (SB.d?.savings) return SB.d.savings;
  const low = act().filter((x) => ['low_use', 'price_up'].includes(statusOf(x)));
  return { monthly: low.reduce((a, x) => a + per(x), 0), suggestions: low.map((x) => ({ id: x.id, text: statusOf(x) === 'price_up' ? `${x.name} har økt prisen. Sjekk en billigere plan.` : `Si opp ${x.name}. Den brukes lite.`, amount: per(x) })) };
}
function health() {
  if (SB.d?.health) return SB.d.health;
  const a = act(), low = a.filter((x) => statusOf(x) === 'low_use').length, up = a.filter((x) => statusOf(x) === 'price_up').length;
  const score = Math.max(30, Math.min(100, 100 - low * 12 - up * 8 - Math.max(0, a.length - 10) * 2));
  return { score, notes: [low ? `${low} abonnement${low > 1 ? 'er' : ''} brukes lite` : '', up ? `${up} har økt prisen` : ''].filter(Boolean) };
}
function cats() {
  if (Array.isArray(SB.d?.categories) && SB.d.categories.length && typeof SB.d.categories[0] === 'object') return SB.d.categories.map((c) => ({ name: c.name, total: c.total ?? c.monthly ?? 0, color: c.color ?? CAT_C[c.name] ?? CAT_C.Annet }));
  const by = new Map();
  for (const x of act()) by.set(catOf(x), (by.get(catOf(x)) ?? 0) + per(x));
  return [...by].map(([name, total]) => ({ name, total, color: CAT_C[name] ?? CAT_C.Annet })).sort((a, b) => b.total - a.total);
}
const doneSet = () => { if (!SB.done) { try { SB.done = JSON.parse(localStorage.getItem('fh_sub_done') || '{}') || {}; } catch { SB.done = {}; } } return SB.done; };

/* ---------- Byggeklosser ---------- */

const lg = (x, size = 38) => (x.logoUrl ? `<span class="sb-logo" style="width:${size}px;height:${size}px;border-radius:12px;background-image:url('${esc(x.logoUrl)}')" aria-hidden="true"></span>` : logo({ ...x, description: x.name }, size, 12));
const card = (inner, cls = '') => `<div class="sb-card  ${cls}">${inner}</div>`;
const row = (x, right, sub) => `<div class="sb-row"${x.id != null ? ` data-sbed="${esc(x.id)}" role="button" tabindex="0"` : ''}>${lg(x)}<span class="m-grow" style="min-width:0"><b class="m-ell">${esc(x.name)}${P37B.subAvs(x)}${x.plan ? ` <span class="sb-dim" style="font-weight:400">· ${esc(x.plan)}</span>` : ''}</b><span class="sb-dim m-ell">${esc(sub)}</span>${P37B.subShareLine(x)}</span>${right}</div>`;
const whenTxt = (d) => { if (!d) return ''; const days = Math.round((new Date(d + 'T12:00') - new Date(today() + 'T12:00')) / 864e5); return days === 0 ? 'I dag' : days === 1 ? 'I morgen' : days > 1 && days < 7 ? new Date(d + 'T12:00').toLocaleDateString('nb-NO', { weekday: 'long' }).replace(/^./, (c) => c.toUpperCase()) : `${+d.slice(8, 10)}. ${MND[+d.slice(5, 7) - 1]}`; };

// Papir: Hjem, Innsikt og Historikk ligger i fanelinja, med + som en rød sirkel (se paperNav), og toppbildet har tittelen.
function head() {
  if (paper()) return '';
  const th = theme();
  return `<div class="m-row" style="justify-content:space-between">${backBtn(th, '#/mer', 'Tilbake til Mer')}${avatar()}</div>
    <div class="sb-tabs" role="tablist">${TABS.map(([k, n, ic]) => `<button role="tab" data-sb="tab" data-v="${k}" aria-selected="${SB.tab === k}">${icon(ic, 17)}${n}</button>`).join('')}</div>
    <div class="m-row" style="justify-content:space-between;padding:2px 4px 0"><div class="title m-ell">${esc(SB.tab === 'home' ? navName('sub', TITLE.home) : TITLE[SB.tab])}</div>
      <button class="sb-plus${SB.sheet ? ' on' : ''}" data-sb="sheet" aria-label="${SB.sheet ? 'Lukk' : 'Legg til abonnement'}" aria-expanded="${SB.sheet}">${SB.sheet ? '×' : '+'}</button></div>`;
}

/* ---------- «Legg til abonnement»-arket (prompt 28) ---------- */
const A_IC = { sk: 'M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2M8 12h8', rc: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6M9 12h6', tx: 'M4 8h13l-3-3M20 16H7l3 3', man: 'M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4', trial: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z' };
const aIco = (k, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${A_IC[k]}"/></svg>`;
const CHEV = '<svg class="s28-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
const CYC3 = [['weekly', 'Uke'], ['monthly', 'Måned'], ['yearly', 'År']];
function sheet() {
  if (!SB.sheet) return '';
  const f = SB.f, sh = SB.sh, mode = SB.mode === 'sk' && !P27.SH.r && !sh?.busy && !sh?.err ? null : SB.mode;
  const opt = (k, t, d, ai, inner = '') => `${inner ? '<label' : `<button type="button" data-sb="mode" data-v="${k}"`} class="s28-opt"><span class="s28-oic">${aIco(k)}</span><span class="s28-ot"><span class="s28-on"><b>${t}</b>${ai ? '<span class="s28-ai">✦ AI</span>' : ''}</span><span class="s28-od">${d}</span></span>${CHEV}${inner}${inner ? '</label>' : '</button>'}`;
  const title = mode === 'man' ? 'Skriv inn selv' : mode === 'tx' ? 'Fra transaksjon' : mode === 'sk' ? 'Skjermbilde' : mode === 'trial' ? 'Prøveperiode' : 'Legg til abonnement';
  const sub = mode === 'man' ? 'Du kan endre alt senere.' : mode === 'tx' ? 'Velg et gjentakende trekk fra banken.' : mode === 'sk' ? 'Tjeneste, pris og trekkdato fylles ut.' : mode === 'trial' ? 'Vi minner deg på å avslutte før den blir betalt.' : 'Velg hvordan du vil legge det inn.';
  let body = '';
  if (!mode) {
    body = `<div class="s28-list">${opt('sk', 'Skjermbilde', 'Fra App Store, e-post eller kontoside. Tjeneste, pris og trekkdato fylles ut.', true, '<input class="m-file" type="file" accept="image/*,.heic,.heif" data-sbshot>')}
      ${opt('rc', 'Kvittering', 'Ta bilde eller velg PDF. Ollama leser beløp og syklus.', true, '<input class="m-file" type="file" multiple accept="image/*,application/pdf" data-sbfile>')}
      ${opt('tx', 'Fra transaksjon', 'Velg et gjentakende trekk fra banken.', false)}
      ${opt('trial', 'Gratis prøveperiode', 'Få varsel før prøven går over til betalt. Skriv det med egne ord eller fyll ut.', true)}
      ${opt('man', 'Skriv inn selv', 'Tjeneste, beløp, syklus og trekkdag.', false)}</div>
      <p class="s28-foot">Bilder og kvitteringer leses lokalt av Ollama. Ingenting sendes ut av Skjoldlab.</p>`;
  } else if (mode === 'man') {
    const fld = (l, id, v, ph, im, i) => `<label class="s28-fld${i ? ' bt' : ''}"><span>${l}</span><input id="${id}" value="${esc(v)}" placeholder="${ph}" inputmode="${im}" autocomplete="off"${id === 'm-sb-name' ? ' required' : ''}></label>`;
    body = `<form class="s28-form" data-sbform><div class="s28-list">${fld('Tjeneste', 'm-sb-name', f.name, 'HBO Max', 'text', 0)}${fld('Beløp', 'm-sb-price', f.price, '129 kr', 'decimal', 1)}${fld('Trekkdag', 'm-sb-day', f.day, '15.', 'numeric', 2)}</div>
      <div class="s28-cyc"><span class="s28-lab">SYKLUS</span><div class="s28-seg" role="radiogroup" aria-label="Syklus">${CYC3.map(([k, n]) => `<button type="button" role="radio" data-sb="cyc" data-v="${k}" aria-checked="${f.cycle === k}">${n}</button>`).join('')}</div></div>
      <button class="s28-pri" type="submit" ${SB.busy ? 'disabled' : ''}>${SB.busy ? 'Legger til …' : 'Legg til abonnement'}</button></form>`;
  } else if (mode === 'trial') {
    body = `<div class="s28-form p31-trial">${P31.trialBody()}</div>`;
  } else if (mode === 'tx') {
    body = `<div class="s28-list s28-cand">${SB.cand === null ? (SB.candErr ? `<div class="s28-pad">${esc(SB.candErr)}</div>` : '<div class="m-spin"></div>') : SB.cand.length ? SB.cand.map((c, i) => {
      const have = items().some((x) => x.name.toLowerCase() === String(c.merchant).toLowerCase());
      return `<div class="sb-row">${lg({ name: c.merchant, domain: c.domain })}<span class="m-grow" style="min-width:0"><b class="m-ell">${esc(c.merchant)}</b><span class="s28-od m-ell">${esc(`${c.cycle ? syklus(SB.d, c.cycle).name : 'Fast'} · ${n0(c.amount)} kr · sett ${c.count} ganger${c.lastDate ? ` · sist ${dd(c.lastDate)}` : ''}`)}</span></span><button class="sb-add${have ? ' have' : ''}" data-sb="cand" data-i="${i}" ${have ? 'disabled' : ''}>${have ? '✓ Lagt til' : '+ Legg til'}</button></div>`;
    }).join('') : '<div class="s28-pad">Fant ingen nye faste trekk i transaksjonene.</div>'}</div>`;
  } else if (mode === 'sk') {
    body = P27.SH.r ? P27.shotView() : `<div class="s28-shot">${sh?.thumb ? `<span class="s28-thumb" style="background-image:url('${sh.thumb}')"></span>` : ''}<div class="m-grow">${sh?.busy
      ? `<b class="s28-st">${P31.glimt(18, 'think', 'p31-inl')}${sh.slow ? 'Laster bildemodellen …' : `${sh.engine === 'gemini' ? 'Gemini' : 'Ollama'} leser skjermbildet …`}</b><span class="s28-od">${sh.slow ? 'Første gang tar det 30–60 sekunder.' : 'Finner tjeneste, plan, pris og trekkdato.'}</span><span class="s28-bar"><i></i></span>`
      : sh?.err ? errCardHtml(sh.err, { admin: (m.me?.role ?? 'admin') === 'admin', install: sh.inst }) : ''}</div></div>`;
  }
  const back = mode ? '<button type="button" class="p30-sb p30-back s28-back" data-sb="back28"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>Tilbake</button>' : '';
  return `<div class="s28-scrim" data-sb="sheet" aria-hidden="true"></div><div class="s28-sh${paper() ? '' : ' s28-np'}${m.light ? ' s28-l' : ''}" role="dialog" aria-modal="true" aria-label="${title}">
    <span class="s28-grip" aria-hidden="true"></span>
    <div class="s28-hd">${back}<h2>${title}</h2><button type="button" class="p30-sb" data-sb="sheet">Lukk</button></div>
    <p class="s28-sub">${sub}</p>${body}</div>`;
}

/* Abonnement fra skjermbilde (prompt 28): JPEG ≤ 1600 px, konkrete feilkort, Gemini bare etter trykk. */
async function shotRead(file, engine = 'ollama') {
  const keep = SB.sh?.file === file ? SB.sh : null;
  const sh = SB.sh = { busy: true, slow: false, err: null, file, img: keep?.img ?? null, thumb: keep?.thumb ?? null, engine, inst: null };
  SB.mode = 'sk'; P27.SH.r = null; draw();
  const slow = setTimeout(() => { if (SB.sh === sh && sh.busy && engine !== 'gemini') { sh.slow = true; draw(); } }, SLOW_MS);
  try {
    sh.img ??= await toJpeg(file);
    if (!sh.thumb && sh.img.converted) sh.thumb = URL.createObjectURL(sh.img.blob);
    const r = await readShot(sh.img, { engine });
    if (SB.sh !== sh) return;
    P27.SH.r = r; P27.SH.thumb = sh.thumb; haptic('ok');
  } catch (e) { if (SB.sh === sh) { sh.err = e; haptic('err'); } }
  clearTimeout(slow); sh.busy = false; if (SB.sh === sh) draw();
}
async function shotInstall() {
  const sh = SB.sh; if (!sh) return;
  sh.inst = { status: 'starter', pct: 0 }; draw();
  try { await installVision((p) => { if (SB.sh === sh) { sh.inst = p; draw(); } }); }
  catch (e) { sh.inst = { error: e.message, done: true }; draw(); return; }
  if (SB.sh === sh && !sh.inst?.error) await shotRead(sh.file);
}

/* ---------- Faner ---------- */

function home() {
  const sv = savings(), up = upcoming(7), wk = up.reduce((a, u) => a + (u.amount ?? u.x.price), 0);
  const bars = Array.from({ length: 14 }, (_, i) => { const d = new Date(Date.now() + Math.floor(i / 2) * 864e5).toLocaleDateString('sv-SE'); const v = i % 2 ? 0 : up.filter((u) => u.date === d).reduce((a, u) => a + (u.amount ?? 0), 0); return v; });
  const bmx = Math.max(1, ...bars);
  const low = act().filter((x) => ['low_use', 'price_up'].includes(statusOf(x))), pu = act().filter((x) => statusOf(x) === 'price_up').length;
  const nAi = sv.suggestions?.length ?? low.length;
  const all = [...items()].sort((a, b) => (b.active - a.active) || String(a.nextDate ?? '9999').localeCompare(String(b.nextDate ?? '9999')));
  const num = ['', 'én', 'to', 'tre', 'fire', 'fem'];
  const cls = (k) => `sb-blk${SO.on ? ` so-ed ${SO_D.indexOf(k) % 2 ? 'b' : 'a'}` : ''}${SO.drag === k ? ' drag' : ''}`;
  if (P31.G.trials === null) P31.trialsLoad().then(() => { if (m.screen === 'sub') draw(); }).catch(() => {});
  const blocks = {
    trials: ((tc) => (tc ? `<div class="${cls('trials')} sb-card" ${soAttr('trials')}>${tc}</div>` : ''))(P37B.trialsCard(P31.G.trials ?? [], { editing: SO.on, adding: SB.mode === 'trial' })), // prompt 46: skjult uten aktive
    ai: `<div class="${cls('ai')} sb-hero" ${soAttr('ai')}><span class="sb-k">✦ AI-SPARING</span><div class="sb-big">Spar ${kr(sv.monthly ?? 0)}<br>i måneden</div><div class="sb-hs">${nAi ? `AI fant ${nAi} abonnement${nAi === 1 ? '' : 'er'} å se på${pu ? `, og ${num[pu] ?? pu} prisøkning${pu > 1 ? 'er' : ''}` : ''}.` : 'AI fant ingenting å spare akkurat nå.'}</div><button class="sb-pill" data-sb="tab" data-v="ins">Gå gjennom</button></div>`,
    next7: `<div class="${cls('next7')} sb-card" ${soAttr('next7')}><div class="sb-wk"><div><span class="sb-dim">Neste 7 dager</span><b class="sb-wkv">${kr(wk)}</b><span class="sb-dim">${up.length} trekk</span></div><div class="sb-bars" aria-hidden="true">${bars.map((v, i) => `<i style="height:${v ? Math.max(8, (v / bmx) * 56) : 4}px" class="${v ? 'on' : ''}${i % 2 ? ' gap' : ''}"></i>`).join('')}</div></div></div>`,
    check: `<div class="${cls('check')} sb-card" ${soAttr('check')}><div class="sb-chk"><span class="sb-crown">♛</span><div class="m-grow"><b>Abonnementssjekk</b><span class="sb-dim">Gå gjennom før fornyelse</span></div></div><div class="sb-chk2">${low.length ? `<span><b>${low.length} abonnement${low.length > 1 ? 'er' : ''}</b> trenger en titt · spar opptil <span class="sb-acc">${kr(low.reduce((a, x) => a + per(x), 0))}</span></span><span class="sb-avs">${low.slice(0, 4).map((x) => lg(x, 26)).join('')}</span>` : '<span>Alt ser bra ut · ingen trenger en titt</span>'}</div></div>`,
    list: `<div class="${cls('list')} sb-lblk" ${soAttr('list')}><div class="sec">Alle abonnementer · ${kr(act().reduce((a, x) => a + P37B.myShare(x), 0) || (SB.d?.monthly ?? 0))}/mnd</div>
    ${card(all.map((x) => { const [n, c] = ST[statusOf(x)] ?? ST.active, cl = x.cycleName ?? syklus(SB.d, x.cycle).name, pr = x.perLabel ?? syklus(SB.d, x.cycle).perLabel;
      return row(x, `<span class="sb-r"><b class="m-mono">${n0(x.price)} kr<small class="sb-dim">${pr}</small></b><button class="stchip ${c}" data-subtog="${x.id}" aria-label="${x.active ? 'Si opp' : 'Gjenoppta'} ${esc(x.name)}">${x.active ? (c === 'ok' ? 'Aktiv' : 'Si opp') : 'Sagt opp'}</button></span>`, `${cl}${x.nextDate ? ` · neste ${dd(x.nextDate)}` : ''} · ${catOf(x)}${c !== 'ok' && x.active ? ` · ${n.replace(/^\W+ /, '')}` : ''}`);
    }).join('') || '<div class="m-empty">Ingen abonnementer ennå. Trykk + for å legge til.</div>')}
    <div class="snote" style="text-align:center">Trykk på status for å si opp eller gjenoppta · hold inne på et kort for å flytte det.</div></div>`,
  };
  const hid = SO.h.filter((k) => SO_D.includes(k));
  const minus = (k) => (SO.on ? `<button type="button" class="p37-som" data-soc data-sb="sohide" data-v="${k}" aria-label="Skjul ${esc(SO_L[k])}"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg></button>` : '');
  const pill = SO.on ? `<div class="sb-sopill p37-sop" style="order:-1" data-soc><button type="button" class="p37-soadd" data-soc data-sb="soadd" aria-label="Legg til kort${hid.length ? ` (${hid.length} skjult)` : ''}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>${hid.length ? `<b>${hid.length}</b>` : ''}</button><span>Dra for å flytte · − for å skjule</span><button data-soc data-sb="soreset">Tilbakestill</button><button data-soc data-sb="sodone" class="on">Ferdig</button></div>` : '';
  const addSh = SO.on && SO.add ? `<div class="p37-scrim" data-soc data-sb="soaddx"></div><div class="p37-sheet sm" role="dialog" aria-modal="true" aria-label="Legg til kort" data-soc><span class="p37-grab"></span><div class="p37-shh"><span></span><b>Legg til kort</b><button type="button" class="p37-ok" data-soc data-sb="soaddx">Ferdig</button></div>${hid.length ? `<div class="p37-card p37-grp">${hid.map((k) => `<button type="button" class="p37-r" data-soc data-sb="soshow" data-v="${k}"><b class="m-grow">${esc(SO_L[k])}</b><span class="p37-plus">+</span></button>`).join('')}</div>` : '<span class="p37-hint">Alle kortene vises. Trykk − på et kort for å skjule det.</span>'}</div>` : '';
  return `<div class="sb-home${SO.on ? ' so-on' : ''}">${pill}${SO_D.filter((k) => !hid.includes(k) && blocks[k]).map((k) => blocks[k].replace(/^(<div [^>]*>)/, `$1${minus(k)}`)).join('')}</div>${addSh}`;
}

function insights() {
  const cm = today().slice(0, 7), bm0 = (Array.isArray(SB.d?.byMonth) ? SB.d.byMonth : []).filter((x) => String(x.month) <= cm), bm = bm0.length ? bm0.slice(-6) : null; // seks måneder til og med denne
  const cur = SB.d?.monthly ?? act().reduce((a, x) => a + per(x), 0);
  const sel = bm ? Math.min(bm.length - 1, SB.mon ?? bm.length - 1) : null;
  const prev = bm && bm.length > 1 ? bm[bm.length - 2].total : null;
  const trend = prev ? ((bm[bm.length - 1].total - prev) / prev) * 100 : null;
  const mx = bm ? Math.max(1, ...bm.map((x) => x.total)) : 1;
  const h = health(), ticks = Array.from({ length: 30 }, (_, i) => { const a = Math.PI * (1 - i / 29), on = i / 29 <= h.score / 100; return `<line x1="${(110 + 78 * Math.cos(a)).toFixed(1)}" y1="${(112 - 78 * Math.sin(a)).toFixed(1)}" x2="${(110 + 100 * Math.cos(a)).toFixed(1)}" y2="${(112 - 100 * Math.sin(a)).toFixed(1)}" class="${on ? (i < 10 ? 't1' : i < 20 ? 't2' : 't3') : 't0'}"/>`; }).join('');
  const cs = cats(), cmx = Math.max(1, ...cs.map((c) => c.total));
  const lbl = h.label ?? (h.score >= 80 ? 'Bra' : h.score >= 60 ? 'Greit' : 'Se over');
  return `${card(`<span class="sb-dim">Abonnementer per måned</span><b class="sb-wkv">${kr(bm ? bm[sel].total : cur)}</b>${trend != null ? `<span class="${trend > 0 ? 'sb-warn' : 'sb-ok'}">${trend > 0 ? '▲' : '▼'} ${Math.abs(trend).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} % fra forrige måned</span>` : ''}
      ${bm ? `<div class="sb-months">${bm.map((x, i) => `<button data-sb="mon" data-v="${i}" aria-pressed="${i === sel}"><span style="height:${Math.max(8, (x.total / mx) * 100)}%"></span><small>${esc(MND[+String(x.month).slice(5, 7) - 1] ?? x.month)}</small></button>`).join('')}</div>` : '<span class="sb-dim sm">Månedshistorikk vises når serveren sender byMonth.</span>'}`)}
    ${card(`<div class="m-row" style="justify-content:space-between"><b>Abonnementshelse</b><span class="sb-tag">${lbl}</span></div><div class="sb-gauge"><svg viewBox="0 0 220 124" width="230" height="130" aria-hidden="true">${ticks}</svg><div class="sb-gv">${Math.round(h.score)}<span>/100</span></div></div>${(h.notes ?? []).length ? `<div class="sb-dim" style="text-align:center">${esc(h.notes.join(' · '))}</div>` : ''}`)}
    ${cs.length ? card(`<b>Per kategori</b>${cs.map((c) => `<div class="sb-cat"><div class="m-row" style="justify-content:space-between"><span>${esc(c.name)}</span><span class="m-mono">${kr(c.total)}</span></div><span class="sb-cbar"><i style="width:${(c.total / cmx) * 100}%;background:${c.color}"></i></span></div>`).join('')}`) : ''}`;
}

function history() {
  const sv = savings(), dn = doneSet(), tasks = (sv.suggestions ?? []).slice(0, 5), nd = tasks.filter((t) => dn[t.id]).length;
  const td = +today().slice(8, 10), mon = today().slice(0, 7);
  const paid = act().filter((x) => x.cycle === 'monthly' && dayOf(x) != null && dayOf(x) <= td).sort((a, b) => dayOf(b) - dayOf(a));
  const allM = act().filter((x) => x.cycle === 'monthly');
  const sumP = paid.reduce((a, x) => a + x.price, 0), sumA = allM.reduce((a, x) => a + x.price, 0);
  const seg = (f, c) => `<span class="sb-seg">${Array.from({ length: 22 }, (_, i) => `<i style="background:${i / 22 < f ? c : ''}"></i>`).join('')}</span>`;
  const off = items().filter((x) => !x.active);
  return `${tasks.length ? card(`<div class="sb-chk"><span class="sb-crown ai">✦</span><div class="m-grow"><b>Smart sparing</b><span class="sb-dim">AI-agent</span></div><span class="sb-tag ${nd === tasks.length ? 'ok' : ''}">${nd === tasks.length ? 'Fullført' : 'Pågår'}</span></div>
      <div class="sb-agb"><div><div class="m-row" style="justify-content:space-between"><span>Gjennomgått</span><b>${nd} av ${tasks.length}</b></div>${seg(nd / tasks.length, '#7AA7FF')}</div><div><div class="m-row" style="justify-content:space-between"><span>Mulig sparing</span><b>${kr(tasks.filter((t) => !dn[t.id]).reduce((a, t) => a + (t.amount ?? 0), 0))}/mnd</b></div>${seg(1 - nd / tasks.length, '#FF7A3D')}</div></div>
      ${tasks.map((t) => { const x = items().find((y) => y.id === t.id) ?? { name: t.text }; return `<button class="sb-task${dn[t.id] ? ' done' : ''}" data-sb="task" data-v="${esc(t.id)}" aria-pressed="${!!dn[t.id]}">${lg(x, 28)}<span class="m-grow">${esc(t.text)}</span><span class="sb-mark">${dn[t.id] ? '✓' : '○'}</span></button>`; }).join('')}`) : ''}
    ${card(`<span class="sb-dim">Betalt i ${MND[+mon.slice(5, 7) - 1]}</span><b class="sb-wkv">${kr(sumP)} <span class="sb-dim" style="font-size:15px;font-weight:500">av ${kr(sumA)}</span></b><span class="sb-cbar"><i style="width:${sumA ? (sumP / sumA) * 100 : 0}%;background:var(--sb-acc)"></i></span><span class="sb-dim sm">${paid.length} av ${allM.length} månedlige trekk er betalt</span>`)}
    <div class="sec">Denne måneden</div>
    ${card(paid.map((x) => row(x, `<b class="m-mono">−${kr(x.price)}</b>`, `${dayOf(x)}. ${MND[+mon.slice(5, 7) - 1]} · ${catOf(x)}`)).join('') || '<div class="m-empty">Ingen trekk ennå denne måneden.</div>')}
    ${off.length ? `<div class="sec">Sagt opp</div>${card(off.map((x) => row(x, `<button class="stchip off" data-subtog="${x.id}">Gjenoppta</button>`, `Sparer ${kr(per(x))}/mnd`)).join(''))}` : ''}`;
}

/* ---------- Rediger og legg til (ark nedenfra) ---------- */
// Logo (last opp eller ✦ finn med AI), navn, pris, plan, kategori, hvor ofte, faktureringsdato (dag + måned) og status.
const MNL = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const STS = [['active', 'Aktiv'], ['low_use', 'Lite brukt'], ['cancelled', 'Sagt opp']];
export function openEditor(x) {
  const d = new Date(), nd = x?.nextDate ? new Date(x.nextDate + 'T12:00') : null;
  SB.ed = { id: x?.id ?? null, name: x?.name ?? '', plan: x?.plan ?? '', price: x ? String(x.price).replace('.', ',') : '', cycle: x?.cycle ?? 'monthly',
    day: String(x?.billDay ?? x?.chargeDay ?? (nd ? nd.getDate() : d.getDate())), mon: String(x?.billMonth ?? (nd ? nd.getMonth() + 1 : ((d.getMonth() + 1) % 12) + 1)),
    category: x ? catOf(x) : 'Annet', status: x ? (x.state === 'cancelled' || x.active === false ? 'cancelled' : x.status === 'low_use' ? 'low_use' : 'active') : 'active',
    logoUrl: x?.logoUrl ?? null, domain: x?.domain ?? null, file: null, busy: false, del: false,
    members: (Array.isArray(x?.members) && x.members.length ? x.members.map((p) => String(p.userId ?? p.id)) : [String(m.me?.id ?? '')]), split: x?.split ?? 'equal', payerId: x?.payerId ?? null, mem0: JSON.stringify(x?.members ?? []) }; // prompt 37: delte abonnementer
  P37B.household().then((L) => { if (SB.ed) { SB.ed.ppl = L; draw(); } }).catch(() => {});
}
// Fase 3: neste trekk regnes på serveren (POST/PATCH /subscriptions med syklus, trekkdag og -måned → nextDate). Arket viser serverens
// dato for et lagret abonnement når valgene er uendret, ellers bare det som er valgt.
const THEN = { monthly: 'deretter hver måned', yearly: 'deretter hvert år', biennial: 'deretter hvert 2. år' };
function whenText(e, day, mon) {
  const x = e.id ? items().find((s) => String(s.id) === String(e.id)) : null;
  const same = x?.nextDate && x.cycle === e.cycle && +(x.billDay ?? x.chargeDay ?? 0) === day && (e.cycle === 'monthly' || +(x.billMonth ?? 0) === mon);
  if (same) { if (x.nextCharge?.label) return x.nextCharge.label; const nd = new Date(x.nextDate + 'T12:00'); return `Neste trekk ${nd.getDate()}. ${MNL[nd.getMonth()]}, ${THEN[e.cycle] ?? `deretter ${syklus(SB.d, e.cycle).name.toLowerCase()}`}`; }
  if (e.cycle === 'monthly') return `Trekkes den ${day}. hver måned`;
  if (e.cycle === 'yearly' || e.cycle === 'biennial') return `Trekkes ${day}. ${MNL[mon - 1]} ${e.cycle === 'yearly' ? 'hvert år' : 'hvert 2. år'}`;
  return `${erUkesyklus(e.cycle) ? 'Første trekk' : 'Trekkes'} ${day}. ${MNL[mon - 1]}, deretter ${syklus(SB.d, e.cycle).name.toLowerCase()}`;
}
function editor() {
  const e = SB.ed;
  if (!e) return '';
  const day = Math.min(31, Math.max(1, parseInt(e.day, 10) || 1)), mon = Math.min(12, Math.max(1, parseInt(e.mon, 10) || 1));
  const when = whenText(e, day, mon);
  const chip = (attr, on, n) => `<button type="button" class="chip" ${attr} aria-pressed="${on}">${n}</button>`;
  const lgBox = e.logoUrl || e.file ? `<span class="sb-elogo" style="background-image:url('${esc(e.file ? URL.createObjectURL(e.file) : e.logoUrl)}')"></span>` : `<span class="sb-elogo ini">${esc((e.name || '?').trim().charAt(0).toUpperCase())}</span>`;
  return `<div class="sheet-bg" data-sbx="close"></div><div class="sb-edit" role="dialog" aria-label="${e.id ? 'Rediger abonnement' : 'Nytt abonnement'}"><span class="sb-grab"></span>
    <div class="m-row" style="justify-content:space-between"><b class="sb-st">${e.id ? `Rediger ${esc(e.name)}` : 'Nytt abonnement'}</b><button class="sb-x" data-sbx="close" aria-label="Lukk">×</button></div>
    <div class="sb-erow">${lgBox}<div class="m-grow"><span class="sb-dim sm">Logo</span><div class="schips"><label class="chip">↑ Last opp<input class="m-file" type="file" accept="image/*" data-sblogo></label><button type="button" class="chip" data-sbx="ailogo" ${e.busy ? 'disabled' : ''}>${e.busy === 'logo' ? '✦ Leter …' : '✦ Finn logo med AI'}</button>${e.logoUrl || e.file ? '<button type="button" class="chip" data-sbx="nologo">Fjern</button>' : ''}</div></div></div>
    <div class="sb-two"><label class="sb-lab">Navn<input class="sinp" id="m-sbe-name" data-sbe="name" value="${esc(e.name)}" placeholder="F.eks. HBO Max" autocomplete="off"></label><label class="sb-lab">Pris (kr)<input class="sinp m-mono" id="m-sbe-price" data-sbe="price" value="${esc(e.price)}" inputmode="decimal" placeholder="149"></label></div>
    <div class="sb-two"><label class="sb-lab">Plan<input class="sinp" id="m-sbe-plan" data-sbe="plan" value="${esc(e.plan)}" placeholder="Standard" autocomplete="off"></label><label class="sb-lab">Kategori<select class="sinp" data-sbe="category">${Object.keys(CAT_C).map((c) => `<option ${c === e.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label></div>
    <div class="sb-lab">Hvor ofte<div class="schips">${sykluser(SB.d).map((c) => chip(`data-sbx="cyc" data-v="${c.id}"`, e.cycle === c.id, c.name)).join('')}</div></div>
    <div class="sb-lab">Faktureringsdato<div class="sb-two"><select class="sinp" data-sbe="day" aria-label="Dag">${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${day === i + 1 ? 'selected' : ''}>${i + 1}.</option>`).join('')}</select><select class="sinp" data-sbe="mon" aria-label="Måned">${MNL.map((n, i) => `<option value="${i + 1}" ${mon === i + 1 ? 'selected' : ''}>${n.charAt(0).toUpperCase() + n.slice(1)}</option>`).join('')}</select></div><span class="sb-dim sm">${esc(when)}</span></div>
    ${P37B.shareSection(e, e.ppl ?? [{ id: String(m.me?.id ?? ''), name: m.me?.name ?? 'Meg' }], e.price)}
    <div class="sb-lab">Status<div class="schips">${STS.map(([k, n]) => chip(`data-sbx="st" data-v="${k}"`, e.status === k, n)).join('')}</div></div>
    <div class="m-row" style="gap:8px"><button class="pri-b" style="flex:1" data-sbx="save" ${e.busy ? 'disabled' : ''}>${e.busy === 'save' ? 'Lagrer …' : 'Lagre'}</button>${e.id ? `<button class="sb-del" data-sbx="del">${e.del ? 'Trykk igjen' : 'Slett'}</button>` : ''}</div></div>`;
}
const DOMS = { netflix: 'netflix.com', spotify: 'spotify.com', viaplay: 'viaplay.no', 'disney+': 'disneyplus.com', 'hbo max': 'max.com', max: 'max.com', 'youtube premium': 'youtube.com', 'icloud+': 'icloud.com', 'google one': 'one.google.com', 'chatgpt plus': 'openai.com', 'claude pro': 'claude.ai', 'tv 2 play': 'tv2.no', strava: 'strava.com', proton: 'proton.me', 'microsoft 365': 'microsoft.com', sats: 'sats.no' };
const guessDomain = (n) => DOMS[n.toLowerCase()] ?? n.toLowerCase().replace(/[^a-z0-9]+/g, '') + '.com';
async function saveEditor() {
  const e = SB.ed, price = parseAmount(e.price);
  if (!e.name.trim() || !(price >= 0) || price === null) { haptic('err'); flash('Fyll inn navn og pris'); return; }
  const day = Math.min(31, Math.max(1, parseInt(e.day, 10) || 1)), mon = Math.min(12, Math.max(1, parseInt(e.mon, 10) || 1));
  const body = { name: e.name.trim(), plan: e.plan.trim(), price, cycle: e.cycle, billDay: day, billMonth: mon, chargeDay: day, ...(erUkesyklus(e.cycle) ? { startDate: kjentTrekk(day, mon) } : {}), // serveren regner nextDate
    category: e.category, status: e.status, active: e.status !== 'cancelled', logoUrl: e.file ? undefined : e.logoUrl ?? null, domain: e.domain ?? undefined };
  e.busy = 'save'; draw();
  try {
    const r = e.id ? await api(`/subscriptions/${e.id}`, { method: 'PATCH', json: body }) : await api('/subscriptions', { method: 'POST', json: body });
    const id = e.id ?? r?.id ?? r?.item?.id;
    if (e.members.length > 1 || JSON.stringify(e.members) !== JSON.stringify(JSON.parse(e.mem0 || '[]').map((p) => String(p.userId ?? p.id))) && JSON.parse(e.mem0 || '[]').length) await P37B.shareSave(id, e); // prompt 37
    if (e.file && id != null) { const fd = new FormData(); fd.append('file', e.file, e.file.name || 'logo.png'); await api(`/subscriptions/${id}/logo`, { method: 'POST', body: fd }).catch((err) => flash(`Logoen ble ikke lagret: ${err.message}`)); }
    SB.ed = null; await subsLoad(); flash(`${body.name} er lagret`);
  } catch (err) { haptic('err'); flash(err.message); if (SB.ed) SB.ed.busy = false; }
  draw();
}

export function subsView() {
  if (SB.err && !SB.d) return `${head()}<div class="m-empty">Abonnementer er ikke tilgjengelig: ${esc(SB.err)}</div>`;
  if (!SB.d) return `<div class="sb">${head()}<div class="m-spin"></div></div>`;
  return `<div class="sb">${head()}${sheet()}${SB.tab === 'ins' ? insights() : SB.tab === 'hist' ? history() : home()}</div>${editor()}`;
}

/* ---------- Hendelser ---------- */

async function loadCand() {
  SB.cand = null; SB.candErr = ''; draw();
  try { const r = await api('/subscriptions/candidates'); SB.cand = Array.isArray(r) ? r : r?.items ?? []; }
  catch (e) { SB.candErr = /404|Not Found/i.test(e.message) ? 'Serveren finner ikke faste trekk ennå. Oppdater Skjoldlab, eller legg til manuelt.' : e.message; }
  draw();
}

export async function subsBind(e, t) {
  if (m.screen !== 'sub' || m.sub) return false;
  const d = (s) => t.closest?.(s);
  let x;
  if (e.type === 'click' && (x = d('[data-sb="soreset"], [data-sb="sodone"], [data-sb="sohide"], [data-sb="soshow"], [data-sb="soadd"], [data-sb="soaddx"]'))) {
    e.preventDefault(); e.stopPropagation();
    const hs = (h) => { SO.h = h; try { localStorage.setItem('sub_home_hid', JSON.stringify(h)); } catch {} hlApi('/me/layout', { method: 'PUT', json: { subHomeHid: h } }).catch(() => {}); };
    if (x.dataset.sb === 'sodone') { SO.on = false; SO.drag = null; SO.add = false; }
    else if (x.dataset.sb === 'sohide') { hs([...new Set([...SO.h, x.dataset.v])]); haptic('tap'); }
    else if (x.dataset.sb === 'soshow') { hs(SO.h.filter((k) => k !== x.dataset.v)); haptic('ok'); if (SO.h.length === 0) SO.add = false; }
    else if (x.dataset.sb === 'soadd') { SO.add = true; haptic('tap'); }
    else if (x.dataset.sb === 'soaddx') SO.add = false;
    else { SO.o = null; hs([]); try { localStorage.removeItem('sub_home_order'); } catch {} hlApi('/me/layout', { method: 'PUT', json: { subHomeOrder: SO_D } }).catch(() => {}); }
    draw(); return true;
  }
  // Mens kortene redigeres (og klikket rett etter et langt trykk) åpner ingenting.
  if (e.type === 'click' && d('[data-sk]') && (SO.on || (SO.fired && Date.now() - SO.at < 900))) { e.preventDefault(); e.stopPropagation(); SO.fired = false; return true; }
  if (SB.ed && e.type === 'click' && (x = d('[data-p37b="shmem"], [data-p37b="shsplit"]'))) {
    e.preventDefault(); e.stopPropagation(); const ed = SB.ed, me = String(m.me?.id ?? '');
    if (x.dataset.p37b === 'shmem') { const u = x.dataset.k; if (u !== me) ed.members = ed.members.includes(u) ? ed.members.filter((y) => y !== u) : [...ed.members, u]; }
    else { ed.split = x.dataset.v; ed.payerId = x.dataset.v === 'payer' ? me : null; }
    haptic('tab'); draw(); return true;
  }
  if (SB.ed) {
    if ((e.type === 'input' || e.type === 'change') && t.dataset?.sbe) { SB.ed[t.dataset.sbe] = t.value; if (e.type === 'change') draw(); return true; }
    if (e.type === 'change' && t.matches?.('[data-sblogo]')) { const f = t.files?.[0]; t.value = ''; if (f) { SB.ed.file = f; SB.ed.logoUrl = null; } draw(); return true; }
    if (e.type === 'click' && (x = d('[data-sbx]'))) {
      e.preventDefault();
      const k = x.dataset.sbx, ed = SB.ed;
      if (k === 'close') SB.ed = null;
      else if (k === 'x37') return true;
      else if (k === 'cyc') ed.cycle = x.dataset.v;
      else if (k === 'st') ed.status = x.dataset.v;
      else if (k === 'nologo') { ed.logoUrl = null; ed.file = null; }
      else if (k === 'save') { await saveEditor(); return true; }
      else if (k === 'del') {
        if (!ed.del) { ed.del = true; haptic('err'); }
        else { await api(`/subscriptions/${ed.id}`, { method: 'DELETE' }); const n = ed.name; SB.ed = null; await subsLoad(); flash(`${n} er slettet`); }
      } else if (k === 'ailogo') {
        if (!ed.name.trim()) { flash('Skriv inn navnet først'); return true; }
        ed.busy = 'logo'; draw();
        let url = null;
        if (ed.id != null) { try { const r = await api(`/subscriptions/${ed.id}/logo/ai`, { method: 'POST', json: { name: ed.name.trim() } }); url = r?.logoUrl ?? null; if (r?.domain) ed.domain = r.domain; } catch {} }
        if (!url) { const dom = guessDomain(ed.name.trim()); url = await new Promise((res) => { const im = new Image(); im.onload = () => res(im.naturalWidth > 16 ? `/finans/api/logo/${dom}` : null); im.onerror = () => res(null); im.src = `/finans/api/logo/${dom}`; }); if (url) ed.domain = dom; }
        if (!SB.ed) return true;
        ed.busy = false;
        if (url) { ed.logoUrl = url; ed.file = null; flash(`✦ Fant logo for ${ed.name.trim()}`); } else flash('Fant ingen logo. Last opp et bilde.');
      }
      draw(); return true;
    }
  }
  const fk = { 'm-sb-name': 'name', 'm-sb-price': 'price', 'm-sb-day': 'day' }[t.id];
  if (fk && (e.type === 'input' || e.type === 'change')) { SB.f[fk] = t.value; return true; }
  if (e.type === 'input') return false;
  if (e.type === 'change' && t.matches?.('[data-sbshot]')) { const f = t.files?.[0]; t.value = ''; if (f) await shotRead(f); return true; }
  if (e.type === 'change' && t.matches?.('[data-sbfile]')) {
    const files = [...t.files]; t.value = '';
    if (!files.length) return true;
    const fd = new FormData(); for (const f of files) fd.append('file', f);
    flash(`✦ Glimt leser ${files.length === 1 ? 'kvitteringen' : `${files.length} kvitteringer`} …`);
    await api('/subscriptions/receipts', { method: 'POST', body: fd });
    SB.sheet = false; SB.mode = null;
    // Kvitteringen leses i bakgrunnen og blir et abonnement når den er ferdig.
    setTimeout(async () => { if (m.screen === 'sub') { await subsLoad(); draw(); } }, 6000);
    flash('✦ Glimt leser kvitteringen · abonnementet dukker opp når den er ferdig …'); return true;
  }
  if (e.type === 'submit' && d('[data-sbform]')) {
    e.preventDefault();
    const f = SB.f, p0 = parseAmount(f.price), day = Math.min(31, Math.max(1, parseInt(f.day, 10) || 0));
    // Q40: serveren kjenner ukentlige abonnementer. Prisen lagres per trekk og syklusen som den er (før ble ukentlig regnet om til månedlig).
    const price = p0, wk = erUkesyklus(f.cycle);
    if (!f.name.trim() || !price) { haptic('err'); flash('Skriv tjeneste og beløp'); return true; }
    SB.busy = true; draw();
    try {
      // Fase 3: bare trekkdagen sendes; serveren regner neste trekk (før regnet appen det selv og sendte nextDate).
      await api('/subscriptions', { method: 'POST', json: { name: f.name.trim(), price, cycle: f.cycle, ...(wk ? (day ? { startDate: kjentTrekk(day, osloMåned()) } : {}) : { chargeDay: day || undefined }) } });
      SB.f = { name: '', price: '', day: '', cycle: 'monthly' }; SB.sheet = false; SB.mode = null;
      await subsLoad(); flash(`${f.name.trim()} er lagt til`);
    } finally { SB.busy = false; draw(); }
    return true;
  }
  if (e.type !== 'click') return false;
  if ((x = d('[data-subtog]'))) {
    const it = items().find((y) => String(y.id) === x.dataset.subtog);
    if (!it) return true;
    if (it.active && !confirm(`Markere ${it.name} som sagt opp?`)) return true;
    await api(`/subscriptions/${it.id}`, { method: 'PATCH', json: { active: !it.active } });
    await subsLoad(); flash(it.active ? `${it.name} er sagt opp` : `${it.name} er aktiv igjen`); return true;
  }
  if ((x = d('[data-sbed]')) && !d('[data-sb]')) { const it = items().find((y) => String(y.id) === x.dataset.sbed); if (it) { openEditor(it); haptic('tap'); draw(); } return true; }
  if ((x = d('.s28-sh [data-shot]'))) {
    e.preventDefault(); const a = x.dataset.shot, sh = SB.sh;
    if (a === 'manual') { SB.mode = 'man'; SB.sh = null; if (P27.SH.r) P27.SH.r = null; draw(); setTimeout(() => document.getElementById('m-sb-name')?.focus(), 60); return true; }
    if (!sh) return true;
    if (a === 'retry') await shotRead(sh.file); else if (a === 'gemini') await shotRead(sh.file, 'gemini'); else if (a === 'install') await shotInstall();
    return true;
  }
  if (!(x = d('[data-sb]'))) return false;
  e.preventDefault();
  const k = x.dataset.sb, v = x.dataset.v;
  if (k === 'tab') { SB.tab = v; SB.sheet = false; window.scrollTo(0, 0); }
  else if (k === 'sheet') { SB.sheet = !SB.sheet; SB.mode = null; SB.sh = null; P27.SH.r = null; if (SB.sheet) haptic('tap'); }
  else if (k === 'back28') { SB.mode = null; SB.sh = null; P27.SH.r = null; }
  else if (k === 'mode') { SB.mode = v; if (v === 'trial') { P31.trialOpen(); draw(); setTimeout(() => document.getElementById('p31-trai')?.focus(), 60); return true; } if (v === 'tx') { await loadCand(); return true; } if (v === 'man') { draw(); setTimeout(() => document.getElementById('m-sb-name')?.focus(), 60); return true; } }
  else if (k === 'cyc') SB.f.cycle = v;
  else if (k === 'mon') SB.mon = +v;
  else if (k === 'task') { const dn = doneSet(); dn[v] = !dn[v]; try { localStorage.setItem('fh_sub_done', JSON.stringify(dn)); } catch {} if (dn[v]) haptic('ok'); }
  else if (k === 'cand') {
    const c = SB.cand?.[+x.dataset.i];
    if (!c) return true;
    await api('/subscriptions', { method: 'POST', json: { fromCandidate: c } }).catch((err) => {
      // Eldre server uten fromCandidate: lag abonnementet fra feltene.
      if (!/fromCandidate|Tjeneste og pris/i.test(err.message)) throw err;
      return api('/subscriptions', { method: 'POST', json: { name: c.merchant, price: c.amount, cycle: c.cycle ?? 'monthly', domain: c.domain } });
    });
    await subsLoad(); flash(`${c.merchant} er lagt til`); return true;
  }
  draw(); return true;
}
