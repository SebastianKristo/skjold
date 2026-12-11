// Oppstart og fanebytte på web og i PWA-en. Kalles fra app.js: initWeb52 ved oppstart, after52 etter hver tegning av en side.
//  - Oppstart (claude-code-web-oppstart-animasjon.md): faneoppsettet og logo-teksten caches i localStorage (hl_tabs52) hver gang
//    topplinjen er tegnet, så nav-boot.js kan vise riktig faneliste fra første frame. Skjelettet fjernes når appen har lest oppsettet.
//    Innholdet glir inn (18 px fra høyre, tilbake 12 px fra venstre, 220 ms) ved første visning og ved hvert fanebytte; headeren står i ro.
//  - Ruter (claude-code-ruter-avganger-umiddelbart.md): siste svar lagres (papir_av_cache) og vises straks ved oppstart, før
//    nettverkskallet. Gamle avganger filtreres bort når de tegnes (dash.js regner minuttene fra klokka). Feil beholder gamle data.
import { store, on, emit } from './store.js';
import { wx52, wx52Off } from './weather-pille.js';
import { loadHome52, store52Meta, bindHome52, refreshTiles52, leaveHome52 } from './oversikt-mobil.js';

const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const uid = () => { try { return localStorage.getItem('hl_uid'); } catch { return null; } };

/* ---------------- Faneoppsett-cache og skjelett ---------------- */

let snapT = 0;
function snapshotTabs() {
  clearTimeout(snapT);
  snapT = setTimeout(() => {
    try {
      // Prompt 57: ikke mens fanene redigeres (knappene står i fanene), og i rekkefølgen brukeren ser (style.order fra dnd.js).
      if (document.querySelector('.pillnav.nav-edit')) return;
      const list = (sel) => [...document.querySelectorAll(`${sel} [data-r]`)].map((a, i) => [a, Number(a.style.order) || 0, i]).sort((x, y) => x[1] - y[1] || x[2] - y[2])
        .map(([a]) => ({ r: a.dataset.r, h: a.hidden ? 1 : 0, t: a.textContent.trim() }));
      const top = list('.pillnav');
      if (!top.length) return;
      const logo = document.querySelector('header.top .logo')?.textContent.trim() || '';
      localStorage.setItem('hl_tabs52', JSON.stringify({ uid: uid(), top, bottom: list('.bottomnav'), logo, at: Date.now() }));
    } catch { /* privat modus */ }
  }, 400);
}
function clearSkeleton() {
  document.querySelectorAll('.nav-skel52').forEach((s) => s.remove());
  document.documentElement.classList.remove('boot52-nocache');
  document.getElementById('view')?.removeAttribute('aria-busy');
}

/* ---------------- Sideanimasjon ---------------- */

let lastRoute = null;
function pageEnter(route, view) {
  const changed = route !== lastRoute;
  lastRoute = route;
  if (!changed) return;
  // Prompt 71 (ANIWEB71): Web Animations i stedet for klasse + tvungen layout for å starte på nytt; uten fill, så ingen transform blir
  // igjen etterpå (position:fixed inni siden).
  // Prompt 87 (claude-code-web-navigasjon-uten-reload.md): bare innholdet tones og skyves inn – fotovinduet (.pw) hører til skallet og
  // står i ro. Før ble hele visningen animert fra opacity 0, så bildet øverst blinket ved hvert fanebytte. Maks 220 ms, og helt av
  // ved «Reduser bevegelse».
  // Samme bevegelse som appene (mal: Hjem → Ruter på Android): glir inn fra høyre, tilbake fra venstre. Avstand og kurve er
  // bevegelses-tokenene (--ds-motion-distance-*, --ds-ease-emphasized i tokens.css).
  if (reduced()) return;
  const back = backNav;
  backNav = false;
  const dx = back ? -tokenNum('--ds-motion-distance-back', 12) : tokenNum('--ds-motion-distance-page', 18);
  const easing = tokenStr('--ds-ease-emphasized', 'cubic-bezier(.2,.8,.2,1)');
  // Inne i en sideovergang (transitionTo) står toningen nettleseren for, så delene bare glir. Opasitet på delene ga glasskortene
  // (backdrop-filter) et hopp: de mistet uskarpheten mens de ble tonet inn, og fikk den igjen når animasjonen var ferdig.
  const from = inTransition ? { transform: `translate3d(${dx}px,0,0)` } : { opacity: 0, transform: `translate3d(${dx}px,0,0)` };
  const to = inTransition ? { transform: 'none' } : { opacity: 1, transform: 'none' };
  try {
    for (const el of pageParts87(view)) {
      el.getAnimations?.().forEach((a) => { if (a.id === 'pg71') a.cancel(); });
      const a = el.animate([from, to], { duration: PAGE_MS87, easing });
      a.id = 'pg71';
    }
  } catch { /* eldre nettleser: ingen animasjon */ }
}

/* Sidebytte med View Transitions: nettleseren tar et bilde av siden som var, bytter siden og toner fra bildet til den nye
   siden på skjermkortet (::view-transition-*, layout.css). Topplinja, menyen og bakgrunnen er like før og etter, så de står helt
   stille, og hverken glass, video eller innhold som lastes underveis kan hakke i overgangen. Uten støtte (eldre nettlesere) eller
   med «Reduser bevegelse» byttes siden direkte, og pageEnter animerer som før. */
let inTransition = false;
export function transitionTo(change) {
  const vt = document.startViewTransition;
  if (!vt || reduced() || document.hidden) { change(); return; }
  let t;
  try {
    t = vt.call(document, () => { inTransition = true; try { change(); } finally { inTransition = false; } });
  } catch { change(); return; }
  for (const p of [t.ready, t.finished, t.updateCallbackDone]) p?.catch?.(() => {}); // avbrutt overgang (nytt trykk) er ikke en feil
}
const tokenStr = (name, d) => { try { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || d; } catch { return d; } };
const tokenNum = (name, d) => { const v = parseFloat(tokenStr(name, '')); return Number.isFinite(v) ? v : d; };
// Tilbake i nettleseren (eller sveip tilbake i PWA-en): Navigation API der den finnes, ellers alltid «fram».
let backNav = false;
try {
  globalThis.navigation?.addEventListener('navigate', (e) => {
    backNav = e.navigationType === 'traverse' && (e.destination?.index ?? 0) < (globalThis.navigation.currentEntry?.index ?? 0);
  });
} catch { /* ikke støttet */ }
/** Delene av visningen som er innhold: alt unntatt fotovinduet (på Dashboard ligger det ett nivå ned, i .p-dash). */
function pageParts87(root, out = []) {
  for (const el of root.children) {
    if (el.classList.contains('pw')) continue;
    if (el.querySelector(':scope > .pw')) pageParts87(el, out); else out.push(el);
  }
  return out;
}
// Maks 220 ms på web (prompt 87): samme som tokenet --ds-motion-back, litt raskere enn appenes 260 ms.
export const PAGE_MS87 = 220;

/* ---------------- Ruter: buffer ---------------- */

const AV_KEY = 'papir_av_cache';
function primeRuter() {
  if (store.data.ruter) return;
  try {
    const c = JSON.parse(localStorage.getItem(AV_KEY) || 'null');
    if (!c || !c.data?.trips || (c.uid && String(c.uid) !== String(uid()))) return;
    if (Date.now() - (c.at || 0) > 6 * 3600_000) return; // eldre enn 6 t: ikke vis
    const now = Date.now();
    // Avganger mer enn 1 min tilbake filtreres bort; minuttene regnes på nytt fra klokka når de tegnes.
    const trips = c.data.trips.map((t) => ({ ...t, deps: (t.deps ?? []).filter((d) => new Date(d.time).getTime() - now > -60_000) }));
    store.data.ruter = { ...c.data, trips, cached52: true };
  } catch { /* ødelagt cache */ }
}
function saveRuter() {
  const d = store.data.ruter;
  if (!d?.trips || d.cached52 || store.errors.ruter) return;
  try { localStorage.setItem(AV_KEY, JSON.stringify({ uid: uid(), at: Date.now(), data: d })); } catch { /* full eller privat */ }
}

/* ---------------- Inngang ---------------- */

/* ---------------- Hjem: «Siste nytt» åpner hele nyhetsleseren (mobil), med lett haptikk ---------------- */

function bindNews52() {
  document.addEventListener('click', (e) => {
    const tk = e.target.closest?.('#ticker');
    if (!tk || !matchMedia('(max-width: 767px)').matches) return;
    if (e.target.closest('[data-tick-sp],.ticker-speed')) return;
    e.preventDefault(); e.stopPropagation();
    try { navigator.vibrate?.(10); } catch { /* ikke støttet (iOS Safari) */ }
    import('./news.js').then((m) => (m.openNews ?? m.default)?.()).catch(() => {});
  }, true);
}

export function initWeb52() {
  bindNews52();
  bindHome52();
  for (const k of ['ruter', 'finans', 'news', 'birthdays']) on(k, () => { if (document.querySelector('[data-h52-root]')) refreshTiles52(); });
  primeRuter();
  if (store.data.ruter) emit('ruter');
  on('ruter', saveRuter);
  // Hver gang topplinjen endres (skjul/vis fane, nytt navn, ny rekkefølge, appnavn): oppdater cachen.
  const obs = new MutationObserver(snapshotTabs);
  for (const el of [document.querySelector('.pillnav'), document.querySelector('.bottomnav'), document.querySelector('header.top .logo')]) {
    if (el) obs.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'style'], characterData: true });
  }
  document.addEventListener('hl:nav-saved', snapshotTabs); // prompt 57: når redigeringen av fanene er ferdig
}

export function after52(route, view) {
  clearSkeleton();
  pageEnter(route, view);
  snapshotTabs();
  if (route === 'vaer') wx52(view); else wx52Off(); // Vær: glass-pille med dra, søk rett i stedssøket
  if (!view.querySelector('[data-h52-root]')) leaveHome52();
  if (route === 'dash' && view.querySelector('[data-h52-root]')) { store52Meta(); loadHome52(refreshTiles52); } // Hjem 3a (mobil)
}
