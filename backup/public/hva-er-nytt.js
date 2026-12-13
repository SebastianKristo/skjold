// «Hva er nytt» i Skjold Backup: arket som forteller om nyheter én gang etter en oppdatering (docs/nyheter.md).
// Samme oppførsel og utseende som i Skjold Notat og de andre Skjold-appene.
// - Ny nettleser (Backup er ikke åpnet her før): alt regnes som sett, så arket ikke vises. Ellers vises det som ikke er sett.
// - «Sett» lagres per id i denne nettleseren (localStorage). Arket vises aldri på innloggingen eller i oppsettet.
// - Innstillinger → «Hva er nytt» viser hele lista igjen.
// - Bla sideveis med fingeren (motstand i endene) eller «Neste»; dra arket ned for å lukke det på smal skjerm.
// index.html laster denne fila og kaller window.hvaErNytt.sjekk() etter oppstarten.
//
// Slik legger du til en nyhet:
// 1. Legg den øverst i NYHETER under, med en ny id som aldri har vært brukt (id-en er det som lagres som «sett»).
// 2. Skriv tittelen kort (maks 40 tegn) og teksten i to–tre korte setninger på norsk.
// 3. Velg en tegning fra TEGNINGER, eller tegn en ny (viewBox 240 × 240, klassene står nederst i fila).
// Fjern gamle nyheter når lista blir lang (4–6 er nok).

export const NYHETER = [
  {
    id: 'jevnere-bevegelse',
    tittel: 'Jevnere og raskere å bruke',
    tekst: 'Knappene svarer med en gang. Dialoger vokser fram fra der du trykket, og kortene løfter seg inn når du bytter side.',
    illustrasjon: 'bevegelse',
  },
  {
    id: 'arkivsjekk',
    tittel: 'Arkivsjekk hver natt',
    tekst: 'Backup sjekker litt av arkivet hver natt, til alt er sjekket. Blir en blokk endret eller borte, får du varsel med en gang.',
    illustrasjon: 'arkivsjekk',
  },
  {
    id: 'friskhetsvakt',
    tittel: 'Varsel når en backup uteblir',
    tekst: 'Friskhetsvakten sier fra når en jobb ikke har fått en ny versjon på for lenge. Den kan også sende helse-ping til Uptime Kuma.',
    illustrasjon: 'friskhet',
  },
  {
    id: 'nytt-merke',
    tittel: 'Nytt merke',
    tekst: 'Backup har fått en ny logo: en sirkelpil rundt en boks i gull. Du ser den i nettleseren, på hjemskjermen og i appvelgeren.',
    illustrasjon: 'backup-merke',
  },
];

const APP_NAVN = 'Skjold Backup';
const NOKKEL = 'hytte.hvaErNyttSett';

// Arket er alltid mørkt med Skjold-gull, også i lyst tema. Skriften er Backup sin (Onest).
const FARGER = '--hen-mork: #0b0b0c; --hen-tekst: #f2f2ee; --hen-gull: #f0c46a; --hen-gull2: var(--gold, #d9a441); --hen-skrift: Onest, system-ui, sans-serif;';

async function lesSett() { try { const v = JSON.parse(localStorage.getItem(NOKKEL)); return Array.isArray(v) ? v : null; } catch { return null; } }
async function skrivSett(ids) { try { localStorage.setItem(NOKKEL, JSON.stringify(ids)); } catch { /* privat modus */ } }

// Er Backup åpnet i denne nettleseren før? Service workeren styrer siden bare når appen er lastet her tidligere,
// og valgene (tema, visning) lagres som hytte.* etter første bruk. Leses når modulen lastes.
const FANTES = (() => {
  try { for (let i = 0; i < localStorage.length; i++) if ((localStorage.key(i) || '').startsWith('hytte.')) return true; } catch { /* ingen lagring */ }
  try { return !!navigator.serviceWorker?.controller; } catch { return false; }
})();
async function fantesFraFor() { return FANTES; }

const TEGNINGER = {
  bevegelse: `<rect class="l" x="26" y="74" width="112" height="88" rx="20" opacity=".16"/>
    <rect class="l" x="50" y="74" width="112" height="88" rx="20" opacity=".32"/>
    <rect class="m" x="80" y="64" width="128" height="108" rx="22"/>
    <rect class="g" x="100" y="86" width="56" height="10" rx="5"/><rect class="l" x="100" y="108" width="88" height="7" rx="3.5" opacity=".6"/><rect class="l" x="100" y="124" width="64" height="7" rx="3.5" opacity=".6"/>
    <circle class="m" cx="176" cy="190" r="30" opacity=".18"/><circle class="m" cx="176" cy="190" r="16"/>`,
  arkivsjekk: `${[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((k) => `<rect class="${r === 1 && k === 2 ? 'l' : 'm'}" x="${44 + k * 34}" y="${52 + r * 34}" width="26" height="26" rx="7"/>`).join('')).join('')}
    <circle class="m2" cx="166" cy="164" r="40"/><circle class="sl" cx="160" cy="158" r="22" stroke-width="8"/><path class="sl" d="M176 174 L196 194" stroke-width="10" stroke-linecap="round"/>`,
  friskhet: `<rect class="m" x="36" y="50" width="168" height="140" rx="26"/>
    <path class="sl" d="M56 128 H92 L106 96 L124 156 L140 112 L150 128 H184" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>
    <circle class="l" cx="180" cy="62" r="24"/><rect class="m" x="176" y="48" width="8" height="18" rx="4"/><circle class="m" cx="180" cy="74" r="4.5"/>`,
  'backup-merke': `<rect class="m" x="40" y="40" width="160" height="160" rx="40"/>
    <path class="sl" d="M168 120 A48 48 0 1 1 152 84" stroke-width="12" stroke-linecap="round"/>
    <path class="l" d="M140 66 L170 78 L150 102 Z"/>
    <rect class="g" x="96" y="96" width="48" height="48" rx="10"/>`,
};

/* ---------------- Reglene ---------------- */

const alleIder = () => NYHETER.map((n) => n.id);

/**
 * Første gang denne koden kjører: ny installasjon (alt sett) eller oppdatering (ingenting sett). Endrer ingenting
 * når valget finnes fra før.
 */
async function start() {
  if (await lesSett()) return;
  await skrivSett((await fantesFraFor()) ? [] : alleIder());
}
async function usette() {
  const lagret = await lesSett();
  const sett = new Set(lagret ?? alleIder());
  return NYHETER.filter((n) => !sett.has(n.id));
}
async function merkSett(ids) {
  const sett = new Set((await lesSett()) ?? []);
  ids.forEach((id) => sett.add(id));
  await skrivSett([...sett]);
}

const startet = start().catch(() => {});

/**
 * Viser arket én gang hvis det finnes nyheter brukeren ikke har sett. kanVises() sier om appen er klar (ikke innlogging,
 * oppsett eller en annen dialog). Venter litt og prøver igjen mens den sier nei.
 */
export async function sjekkHvaErNytt(kanVises = () => true) {
  await startet;
  const nye = await usette().catch(() => []);
  if (!nye.length) return false;
  for (let i = 0; i < 40; i++) {
    if (!document.hidden && kanVises() && !document.querySelector('[aria-modal="true"]')) {
      aapne(nye, () => merkSett(nye.map((n) => n.id)));
      return true;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return false;
}

/** «Hva er nytt» fra innstillingene: hele lista, også det som er sett. */
export function visHvaErNytt() {
  aapne(NYHETER, () => merkSett(alleIder()));
}

/* ---------------- Arket ---------------- */

const rolig = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const bredt = () => { try { return matchMedia('(min-width: 700px)').matches; } catch { return false; } };
// Varighetene leses fra tokenene, så arket følger appens bevegelse (docs/bevegelse.md).
const ms = (navn, d) => {
  try { const v = getComputedStyle(document.documentElement).getPropertyValue(navn).trim(); const t = parseFloat(v); return Number.isFinite(t) ? (v.endsWith('s') && !v.endsWith('ms') ? t * 1000 : t) : d; } catch { return d; }
};
const kurve = (navn, d) => { try { return getComputedStyle(document.documentElement).getPropertyValue(navn).trim() || d; } catch { return d; } };
// Motstand forbi kanten: jo lenger du drar, jo mindre flytter det seg.
const gummi = (d, maks) => maks * (1 - 1 / (d / maks * 0.55 + 1));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function leggInnCss() {
  if (document.getElementById('hen-stil')) return;
  const s = document.createElement('style');
  s.id = 'hen-stil';
  s.textContent = CSS;
  document.head.appendChild(s);
}

let apent = null;
function aapne(nyheter, onFerdig) {
  if (apent || !nyheter.length) return;
  leggInnCss();
  const forrige = document.activeElement;
  let i = 0, ferdig = false;
  const vid = bredt();
  const rot = document.createElement('div');
  rot.className = 'hen-rot' + (vid ? ' hen-bred' : '');
  rot.innerHTML = `<div class="hen-tone"></div>
    <div class="hen-ark" role="dialog" aria-modal="true" aria-label="Nytt i ${esc(APP_NAVN)}" tabindex="-1">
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
    side.innerHTML = `<div class="hen-bilde"><div class="hen-merke"><span class="hen-merke-ikon" aria-hidden="true">${MERKE}</span>Nytt i ${esc(APP_NAVN)}</div>${tegning(n.illustrasjon)}</div>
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
    setTimeout(() => { rot.remove(); apent = null; try { forrige?.focus?.({ preventScroll: true }); } catch { /* */ } }, rolig() ? 150 : ms('--t-middels', 220));
    Promise.resolve(onFerdig?.()).catch(() => {});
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
    const fjaer = `${ms('--t-fjær', 340)}ms ${kurve('--fjær', 'cubic-bezier(.2,.8,.2,1)')}`;
    if (s.modus === 'bla') {
      const d = (s.d < -60 || s.fart < -0.45) && i < nyheter.length - 1 ? 1 : (s.d > 60 || s.fart > 0.45) && i > 0 ? -1 : 0;
      innhold.style.transition = d ? 'none' : `transform ${fjaer}, opacity ${ms('--t-kort', 120)}ms`;
      innhold.style.transform = ''; innhold.style.opacity = '';
      if (d) bla(d);
      return;
    }
    const h = ark.getBoundingClientRect().height;
    if (s.d > Math.min(140, h * 0.3) || (s.fart > 0.55 && s.d > 10)) {
      ark.style.transition = `transform ${Math.round(Math.max(120, Math.min(220, (h - s.d) / Math.max(s.fart, 1.4))))}ms ${kurve('--ut', 'ease-in')}`;
      ark.style.transform = `translateY(${h + 40}px)`;
      rot.classList.add('dratt');
      lukk();
    } else { ark.style.transition = `transform ${fjaer}`; ark.style.transform = ''; }
  };
  ark.addEventListener('pointerup', slipp);
  ark.addEventListener('pointercancel', slipp);

  tegn(0);
  setTimeout(() => ark.focus({ preventScroll: true }), 30);
}

/* ---------------- Tegningene ---------------- */
// Egne, enkle motiver i Skjold-stil. Klassene: m = mørk flate, m2 = litt lysere mørk, l = lys tekst, g = gull,
// sl/sm = strek i lys/mørk.

// Skjold-merket: fem stolper, den midterste lengst.
const MERKE = '<svg viewBox="0 0 169.12 117.65" width="12" height="9"><rect x="0" width="22.06" height="58.82" rx="11.03"/><rect x="36.76" width="22.06" height="88.24" rx="11.03"/><rect class="g" x="73.53" width="22.06" height="117.65" rx="11.03"/><rect x="110.29" width="22.06" height="88.24" rx="11.03"/><rect x="147.06" width="22.06" height="58.82" rx="11.03"/></svg>';

function tegning(navn) {
  const t = TEGNINGER[navn];
  if (!t) return `<span class="hen-stort-merke" aria-hidden="true">${MERKE}</span>`;
  return `<svg class="hen-tegning" viewBox="0 0 240 240" aria-hidden="true">${t}</svg>`;
}

/* ---------------- Utseendet ---------------- */
// Mørk flate og Skjold-gull, som i de andre Skjold-appene. Fargene og bevegelsen kommer fra appens tokens (FARGER over,
// --t-*, --inn, --ut, --skala-inn). «Reduser bevegelse» gir bare korte toninger.
const CSS = `
.hen-rot { ${FARGER}
  --hen-flate: color-mix(in srgb, var(--hen-tekst) 6%, var(--hen-mork));
  --hen-dempet: color-mix(in srgb, var(--hen-tekst) 62%, transparent);
  --hen-svak: color-mix(in srgb, var(--hen-tekst) 24%, transparent);
  position: fixed; inset: 0; z-index: 2147482000; font-family: var(--hen-skrift); -webkit-font-smoothing: antialiased; }
.hen-tone { position: absolute; inset: 0; background: color-mix(in srgb, var(--hen-mork) 55%, transparent); animation: hen-ton var(--t-middels, 220ms) linear both; }
.hen-ark { position: absolute; left: 8px; right: 8px; bottom: max(8px, env(safe-area-inset-bottom)); top: calc(env(safe-area-inset-top) + 14px);
  display: flex; flex-direction: column; overflow: hidden; box-sizing: border-box; border-radius: 40px; outline: none;
  background: var(--hen-flate); color: var(--hen-tekst); touch-action: none;
  box-shadow: 0 -10px 50px color-mix(in srgb, var(--hen-mork) 45%, transparent), inset 0 0 0 .5px var(--hen-svak);
  animation: hen-opp var(--t-lang, 340ms) var(--inn, cubic-bezier(.2,.8,.2,1)) both; }
.hen-bred .hen-ark { left: 50%; top: 50%; right: auto; bottom: auto; width: min(440px, calc(100vw - 32px)); height: min(720px, calc(100vh - 64px)); translate: -50% -50%; animation-name: hen-vokse; }
.hen-innhold { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.hen-side { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.hen-side.fra-hoyre { animation: hen-fra-hoyre var(--t-middels, 220ms) var(--inn, ease-out) both; }
.hen-side.fra-venstre { animation: hen-fra-venstre var(--t-middels, 220ms) var(--inn, ease-out) both; }
.hen-bilde { flex: 1 1 auto; min-height: 0; margin: 10px; border-radius: 32px; overflow: hidden; position: relative; display: grid; place-items: center;
  background: linear-gradient(160deg, color-mix(in srgb, var(--hen-gull) 72%, var(--hen-tekst)) 0%, var(--hen-gull) 45%, color-mix(in srgb, var(--hen-gull2) 82%, var(--hen-mork)) 100%); }
.hen-merke { position: absolute; left: 20px; top: 18px; display: flex; align-items: center; gap: 8px; color: var(--hen-mork); font-size: 13px; font-weight: 600; letter-spacing: .02em; }
.hen-merke-ikon { width: 26px; height: 26px; border-radius: 13px; background: var(--hen-mork); display: grid; place-items: center; }
.hen-merke-ikon rect, .hen-stort-merke rect { fill: var(--hen-tekst); }
.hen-merke-ikon rect.g, .hen-stort-merke rect.g { fill: var(--hen-gull); }
.hen-stort-merke { width: 120px; height: 120px; border-radius: 60px; background: var(--hen-mork); display: grid; place-items: center; }
.hen-stort-merke svg { width: 56px; height: 39px; }
.hen-tegning { width: 62%; max-width: 240px; max-height: 88%; }
.hen-tegning .m { fill: var(--hen-mork); }
.hen-tegning .m2 { fill: color-mix(in srgb, var(--hen-tekst) 16%, var(--hen-mork)); }
.hen-tegning .l { fill: var(--hen-tekst); }
.hen-tegning .g { fill: var(--hen-gull); }
.hen-tegning .t { fill: var(--hen-teal, var(--hen-tekst)); }
.hen-tegning .sl { stroke: var(--hen-tekst); fill: none; }
.hen-tegning .sm { stroke: var(--hen-mork); fill: none; }
.hen-tekst { flex: none; padding: 14px 28px 0; }
.hen-tekst h2 { margin: 0 0 10px; font-size: 24px; font-weight: 600; line-height: 1.2; letter-spacing: -.01em; color: var(--hen-tekst); }
.hen-tekst p { margin: 0; font-size: 17px; line-height: 1.45; color: var(--hen-dempet); }
.hen-prikker { display: flex; justify-content: center; gap: 7px; padding: 18px 0 0; }
.hen-prikk { width: 7px; height: 7px; padding: 0; border: 0; border-radius: 4px; cursor: pointer; background: var(--hen-svak); transition: transform var(--t-middels, 220ms) var(--inn, ease-out), background-color var(--t-middels, 220ms); }
.hen-prikk.pa { background: var(--hen-tekst); transform: scale(1.25); }
.hen-bunn { flex: none; padding: 22px 22px 18px; }
.hen-knapp { width: 100%; height: 56px; border: 0; border-radius: 28px; cursor: pointer; font: inherit; font-size: 17px; font-weight: 600; color: var(--hen-mork); background: linear-gradient(180deg, var(--hen-gull), var(--hen-gull2)); transition: scale var(--t-fjær, 340ms) var(--fjær, ease-out); }
.hen-knapp:active { scale: var(--trykk, .97); transition-duration: 60ms; }
.hen-knapp:focus-visible, .hen-prikk:focus-visible { outline: 2px solid var(--hen-gull); outline-offset: 3px; }
.hen-rot.lukker { pointer-events: none; }
.hen-rot.lukker .hen-tone { animation: hen-ton-ut var(--t-middels-ut, 150ms) linear both; }
.hen-rot.lukker:not(.dratt) .hen-ark { animation: hen-ned var(--t-middels, 220ms) var(--ut, ease-in) both; }
.hen-bred.lukker:not(.dratt) .hen-ark { animation-name: hen-krympe; animation-duration: var(--t-middels-ut, 150ms); }
@keyframes hen-ton { from { opacity: 0; } }
@keyframes hen-ton-ut { to { opacity: 0; } }
@keyframes hen-opp { from { transform: translateY(105%); } }
@keyframes hen-ned { to { transform: translateY(105%); } }
@keyframes hen-vokse { from { opacity: 0; transform: scale(var(--skala-inn, .96)); } }
@keyframes hen-krympe { to { opacity: 0; transform: scale(var(--skala-inn, .96)); } }
@keyframes hen-fra-hoyre { from { opacity: 0; transform: translateX(40px); } }
@keyframes hen-fra-venstre { from { opacity: 0; transform: translateX(-40px); } }
@media (prefers-reduced-motion: reduce) {
  .hen-ark, .hen-bred .hen-ark, .hen-side.fra-hoyre, .hen-side.fra-venstre { animation: hen-ton 150ms linear both; }
  .hen-rot.lukker:not(.dratt) .hen-ark, .hen-bred.lukker:not(.dratt) .hen-ark, .hen-rot.lukker .hen-tone { animation: hen-ton-ut 150ms linear both; }
  .hen-prikk, .hen-knapp { transition: none; }
}`;

// index.html er et vanlig skript: der brukes arket via window.hvaErNytt.
globalThis.hvaErNytt = { sjekk: sjekkHvaErNytt, vis: visHvaErNytt };
