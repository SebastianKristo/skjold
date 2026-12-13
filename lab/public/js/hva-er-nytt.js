// «Hva er nytt» i Skjoldlab og Skjold Kalender (web): arket som forteller om nyheter én gang etter en oppdatering.
// Samme oppførsel og utseende som i Skjold Notat og de andre Skjold-appene. Se docs/nyheter.md.
// - Lista ligger i shared/hva-er-nytt.json (felles for web, iOS og Android). Web henter den fra GET /api/hva-er-nytt.
//   Slik legger du til en nyhet: se øverst i den fila.
// - Ny nettleser (ingen Skjoldlab-data fra før): alt regnes som sett, så arket ikke vises. Ellers vises det som ikke er sett.
// - «Sett» lagres per id i denne nettleseren (localStorage). Arket vises aldri på innloggingen (egen side) eller under
//   oppsettet av profilen (onboarding), og ikke i Kalender-appen for Mac (den har arket selv).
// - Innstillinger → Utseende og app → «Hva er nytt» viser hele lista igjen (visHvaErNytt({ alle: true })).
// - Bevegelse: tokenene i tokens.css (--ds-motion-*, --ds-ease-*). Bla sideveis med fingeren (motstand i endene) eller
//   «Neste»; dra arket ned for å lukke det på smal skjerm. «Reduser bevegelse» gir bare korte toninger.
import { pageCss } from './lib/page-css.js';

const NOKKEL = 'hl_hva_er_nytt_sett';
const KAL = document.documentElement.dataset.kalApp || '';
const APP = KAL ? 'kalender' : 'skjoldlab';
const NAVN = KAL ? 'Skjold Kalender' : 'Skjoldlab';

// Fantes Skjoldlab-data i nettleseren før denne siden startet? hl_uid skrives etter første innlogging, og service workeren
// styrer siden bare når appen er åpnet her før. Må leses før app.js skriver hl_uid (modulen importeres statisk).
const FANTES = (() => {
  try { if (localStorage.getItem('hl_uid') !== null) return true; } catch { /* ingen lagring */ }
  try { return !!navigator.serviceWorker?.controller; } catch { return false; }
})();

const les = () => { try { const v = JSON.parse(localStorage.getItem(NOKKEL)); return Array.isArray(v) ? v : null; } catch { return null; } };
const skriv = (ids) => { try { localStorage.setItem(NOKKEL, JSON.stringify(ids)); } catch { /* privat modus */ } };
const passer = (n) => (!n.apper?.length || n.apper.includes(APP)) && (!n.plattformer?.length || n.plattformer.includes('web'));

let LISTE = null;
async function hent() {
  if (LISTE) return LISTE;
  const r = await fetch('/api/hva-er-nytt', { credentials: 'same-origin', headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error('Fant ikke nyhetene');
  LISTE = ((await r.json()).nyheter ?? []).filter(passer);
  return LISTE;
}

/** Ny nettleser: alt regnes som sett. Kalles én gang med lista, før usette() brukes. */
function start(liste) {
  if (les()) return;
  skriv(FANTES ? [] : liste.map((n) => n.id));
}
function usette(liste) {
  const sett = new Set(les() ?? liste.map((n) => n.id));
  return liste.filter((n) => !sett.has(n.id));
}
function merkSett(ids) {
  const sett = new Set(les() ?? []);
  ids.forEach((id) => sett.add(id));
  skriv([...sett]);
}

// Har brukeren nyheter som skal vises nå? qa.js venter på svaret, så kortet «Nytt i denne versjonen» ikke vises i tillegg
// (det markeres som sett i stedet, og kan fortsatt åpnes fra System → Mer).
let klar;
const klarPromise = new Promise((r) => { klar = r; });
window.hlHvaErNyttKlar = klarPromise;

/** Kalles fra app.js etter oppstarten. Viser arket én gang hvis det finnes nyheter brukeren ikke har sett. */
export async function sjekkHvaErNytt() {
  if (KAL === 'mac') { klar(false); return; }
  let nye = [];
  try { const l = await hent(); start(l); nye = usette(l); } catch { /* eldre server eller uten nett */ }
  klar(nye.length > 0);
  if (!nye.length) return;
  // Ikke oppå oppsettet av profilen eller andre dialoger, og ikke mens fanen er skjult.
  for (let i = 0; i < 40; i++) {
    if (!document.hidden && !document.querySelector('.onb37, .ui-scrim, [aria-modal="true"]')) break;
    await new Promise((r) => setTimeout(r, 1500));
  }
  aapne(nye, () => merkSett(nye.map((n) => n.id)));
}

/** «Hva er nytt» fra Innstillinger: hele lista, også det som er sett. */
export async function visHvaErNytt() {
  let l = [];
  try { l = await hent(); } catch { /* */ }
  if (!l.length) return false;
  aapne(l, () => merkSett(l.map((n) => n.id)));
  return true;
}
window.hlVisHvaErNytt = visHvaErNytt;

/* ---------------- Arket ---------------- */

const rolig = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const bredt = () => { try { return matchMedia('(min-width: 700px)').matches; } catch { return false; } };
const cssVar = (navn, d) => { try { return getComputedStyle(document.documentElement).getPropertyValue(navn).trim() || d; } catch { return d; } };
const ms = (navn, d) => { const v = parseFloat(cssVar(navn, '')); return Number.isFinite(v) ? v : d; };
// Motstand forbi kanten: jo lenger du drar, jo mindre flytter det seg.
const gummi = (d, maks) => maks * (1 - 1 / (d / maks * 0.55 + 1));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let apent = null;
function aapne(nyheter, onFerdig) {
  if (apent || !nyheter.length) return;
  pageCss('hva-er-nytt');
  const forrige = document.activeElement;
  let i = 0, ferdig = false;
  const vid = bredt();
  const rot = document.createElement('div');
  rot.className = 'hen-rot' + (vid ? ' hen-bred' : '');
  rot.innerHTML = `<div class="hen-tone"></div>
    <div class="hen-ark" role="dialog" aria-modal="true" aria-label="Nytt i ${esc(NAVN)}" tabindex="-1">
      <div class="hen-innhold"><div class="hen-side"></div></div>
      ${nyheter.length > 1 ? `<div class="hen-prikker">${nyheter.map((n, k) => `<button type="button" class="hen-prikk" data-k="${k}" aria-label="Nyhet ${k + 1} av ${nyheter.length}"></button>`).join('')}</div>` : ''}
      <div class="hen-bunn"><button type="button" class="hen-knapp"></button></div>
    </div>`;
  document.body.appendChild(rot);
  apent = rot;
  const ark = rot.querySelector('.hen-ark'), innhold = rot.querySelector('.hen-innhold'), knapp = rot.querySelector('.hen-knapp');

  const tegn = (retning) => {
    const n = nyheter[i], siste = i >= nyheter.length - 1;
    const side = document.createElement('div');
    side.className = 'hen-side' + (retning > 0 ? ' fra-hoyre' : retning < 0 ? ' fra-venstre' : '');
    side.innerHTML = `<div class="hen-bilde"><div class="hen-merke"><span class="hen-merke-ikon" aria-hidden="true">${MERKE}</span>Nytt i ${esc(NAVN)}${n.versjon ? ` ${esc(n.versjon)}` : ''}</div>${tegning(n.illustrasjon)}</div>
      <div class="hen-tekst"><h2>${esc(n.tittel)}</h2><p>${esc(n.tekst)}</p></div>`;
    innhold.replaceChildren(side);
    knapp.textContent = siste ? 'Skjønner' : 'Neste';
    rot.querySelectorAll('.hen-prikk').forEach((p, k) => { p.classList.toggle('pa', k === i); p.setAttribute('aria-current', k === i ? 'true' : 'false'); });
  };
  const bla = (d) => { const ny = Math.max(0, Math.min(nyheter.length - 1, i + d)); if (ny === i) return; const r = ny > i ? 1 : -1; i = ny; tegn(r); };
  const lukk = () => {
    if (ferdig) return;
    ferdig = true;
    document.removeEventListener('keydown', tast, true);
    rot.classList.add('lukker');
    setTimeout(() => { rot.remove(); apent = null; try { forrige?.focus?.({ preventScroll: true }); } catch { /* */ } }, rolig() ? ms('--ds-motion-reduced-fade', 150) : ms('--ds-motion-normal', 250));
    onFerdig?.();
  };
  const tast = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); lukk(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); bla(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); bla(-1); }
    else if (e.key === 'Tab') { e.preventDefault(); knapp.focus(); }
  };
  document.addEventListener('keydown', tast, true);
  rot.querySelector('.hen-tone').addEventListener('click', lukk);
  knapp.addEventListener('click', () => (i >= nyheter.length - 1 ? lukk() : bla(1)));
  rot.querySelectorAll('.hen-prikk').forEach((p) => p.addEventListener('click', () => bla(Number(p.dataset.k) - i)));

  // Én håndtering for begge retninger: den første bevegelsen avgjør om det er bla (sideveis) eller lukk (ned, smal skjerm).
  let g = null;
  ark.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || ferdig || e.target.closest('button')) return;
    g = { x0: e.clientX, y0: e.clientY, modus: null, d: 0, fart: 0, t: performance.now(), sist: 0 };
  });
  ark.addEventListener('pointermove', (e) => {
    if (!g) return;
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (!g.modus) {
      if (Math.hypot(dx, dy) < 8) return;
      g.modus = Math.abs(dx) > Math.abs(dy) ? 'bla' : (!vid && dy > 0 ? 'lukk' : 'av');
      const el = g.modus === 'bla' ? innhold : g.modus === 'lukk' ? ark : null;
      if (el) { el.style.transition = 'none'; el.style.animation = 'none'; try { ark.setPointerCapture(e.pointerId); } catch { /* */ } }
    }
    if (g.modus === 'av') return;
    const d = g.modus === 'bla' ? dx : dy, naa = performance.now();
    g.fart = g.fart * 0.3 + ((d - g.sist) / Math.max(1, naa - g.t)) * 0.7; g.sist = d; g.t = naa;
    if (rolig()) { g.d = d; return; }
    if (g.modus === 'bla') {
      const kant = (dx > 0 && i === 0) || (dx < 0 && i >= nyheter.length - 1);
      g.d = kant ? Math.sign(dx) * gummi(Math.abs(dx), 50) : dx;
      innhold.style.transform = `translateX(${g.d}px)`;
      innhold.style.opacity = String(1 - Math.min(0.5, Math.abs(g.d) / 400));
    } else {
      g.d = dy >= 0 ? dy : -gummi(-dy, 30);
      ark.style.transform = `translateY(${g.d}px)`;
    }
  });
  const slipp = () => {
    const s = g; g = null;
    if (!s?.modus || s.modus === 'av') return;
    // «Reduser bevegelse»: ingenting har fulgt fingeren. Et tydelig sveip blar eller lukker likevel.
    if (rolig()) {
      if (s.modus === 'bla') bla(s.d < -60 ? 1 : s.d > 60 ? -1 : 0);
      else if (s.d > 80) lukk();
      return;
    }
    const kurve = cssVar('--ds-ease-emphasized', 'cubic-bezier(.2,.8,.2,1)');
    if (s.modus === 'bla') {
      const d = (s.d < -60 || s.fart < -0.45) && i < nyheter.length - 1 ? 1 : (s.d > 60 || s.fart > 0.45) && i > 0 ? -1 : 0;
      innhold.style.transition = d ? 'none' : `transform ${ms('--ds-motion-release', 300)}ms ${kurve}, opacity ${ms('--ds-motion-fast', 150)}ms`;
      innhold.style.transform = ''; innhold.style.opacity = '';
      if (d) bla(d);
      return;
    }
    const h = ark.getBoundingClientRect().height;
    if (s.d > Math.min(140, h * 0.3) || (s.fart > 0.55 && s.d > 10)) {
      ark.style.transition = `transform ${Math.round(Math.max(120, Math.min(220, (h - s.d) / Math.max(s.fart, 1.4))))}ms ${cssVar('--ds-ease-exit', 'ease-in')}`;
      ark.style.transform = `translateY(${h + 40}px)`;
      rot.classList.add('dratt');
      lukk();
    } else { ark.style.transition = `transform ${ms('--ds-motion-release', 300)}ms ${kurve}`; ark.style.transform = ''; }
  };
  ark.addEventListener('pointerup', slipp);
  ark.addEventListener('pointercancel', slipp);

  tegn(0);
  setTimeout(() => ark.focus({ preventScroll: true }), 30);
}

/* ---------------- Tegningene ---------------- */
// Egne, enkle motiver i Skjold-stil. Fargene kommer fra klassene i css/pages/hva-er-nytt.css (designtokens):
// m = mørk flate, m2 = litt lysere mørk, l = lys tekst, g = gull.

// Skjold-kontomerket: fem stolper, den midterste lengst.
const MERKE = '<svg viewBox="0 0 169.12 117.65" width="12" height="9"><rect x="0" width="22.06" height="58.82" rx="11.03"/><rect x="36.76" width="22.06" height="88.24" rx="11.03"/><rect class="g" x="73.53" width="22.06" height="117.65" rx="11.03"/><rect x="110.29" width="22.06" height="88.24" rx="11.03"/><rect x="147.06" width="22.06" height="58.82" rx="11.03"/></svg>';

const TEGNINGER = {
  'skjold-konto': `<rect class="m" x="40" y="34" width="160" height="176" rx="28"/>
    <rect class="m2" x="58" y="62" width="124" height="24" rx="12"/><circle class="g" cx="72" cy="74" r="5"/><rect class="l" x="84" y="71" width="58" height="6" rx="3" opacity=".55"/>
    <rect class="m2" x="58" y="96" width="124" height="24" rx="12"/><circle class="g" cx="72" cy="108" r="5"/><rect class="l" x="84" y="105" width="40" height="6" rx="3" opacity=".55"/>
    <rect class="g" x="58" y="144" width="124" height="42" rx="21"/>
    ${[[103, 10], [111, 15], [119, 20], [127, 15], [135, 10]].map(([x, h]) => `<rect class="m" x="${x}" y="156" width="5" height="${h}" rx="2.5"/>`).join('')}`,
  bevegelse: `<rect class="l" x="26" y="74" width="112" height="88" rx="20" opacity=".16"/>
    <rect class="l" x="50" y="74" width="112" height="88" rx="20" opacity=".32"/>
    <rect class="m" x="80" y="64" width="128" height="108" rx="22"/>
    <rect class="g" x="100" y="86" width="56" height="10" rx="5"/><rect class="l" x="100" y="108" width="88" height="7" rx="3.5" opacity=".6"/><rect class="l" x="100" y="124" width="64" height="7" rx="3.5" opacity=".6"/>
    <circle class="m" cx="176" cy="190" r="30" opacity=".18"/><circle class="m" cx="176" cy="190" r="16"/>`,
  vaer: `<circle class="l" cx="150" cy="82" r="34"/>
    <circle class="m" cx="96" cy="132" r="30"/><circle class="m" cx="132" cy="118" r="38"/><circle class="m" cx="168" cy="138" r="26"/><rect class="m" x="66" y="132" width="128" height="32" rx="16"/>
    ${[[92, 178], [118, 188], [144, 178], [170, 188]].map(([x, y]) => `<rect class="l" x="${x}" y="${y}" width="6" height="20" rx="3" transform="rotate(14 ${x + 3} ${y + 10})"/>`).join('')}`,
  invitasjon: `<rect class="m" x="40" y="80" width="156" height="110" rx="18"/>
    <path class="sl" d="M48 92 L118 142 L188 92" fill="none" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
    <circle class="l" cx="186" cy="78" r="28"/><path class="sm" d="M173 78 l9 9 l17 -18" fill="none" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`,
  familieplan: `<rect class="m" x="28" y="52" width="184" height="140" rx="24"/><rect class="g" x="48" y="72" width="72" height="10" rx="5"/>
    ${[0, 1, 2, 3, 4, 5, 6].map((k) => `<rect class="m2" x="${48 + k * 21}" y="98" width="16" height="76" rx="8"/>`).join('')}
    ${[[56, 112, 'g'], [77, 140, 'l'], [119, 118, 'g'], [140, 156, 'l'], [182, 128, 'g']].map(([x, y, c]) => `<circle class="${c}" cx="${x}" cy="${y}" r="6"/>`).join('')}`,
};
function tegning(navn) {
  const t = TEGNINGER[navn];
  if (!t) return `<span class="hen-stort-merke" aria-hidden="true">${MERKE}</span>`;
  return `<svg class="hen-tegning" viewBox="0 0 240 240" aria-hidden="true">${t}</svg>`;
}
