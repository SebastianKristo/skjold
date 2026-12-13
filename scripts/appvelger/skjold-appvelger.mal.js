/**
 * Skjold-appvelgeren («Skjold-tjenestene»): rutenettknappen øverst til høyre og panelet med tjenestene.
 *
 * Samme fil ligger i flere programmer (Backup, Stack, Glimt, Notat, Skriv, Media web). Lag den på nytt med scripts/appvelger/lag-appvelger.mjs.
 * Listen kommer fra serveren: GET /api/apps → {cloud_url, apps: [{id, name, color, url|null, her?}]}.
 * Lenkene åpnes i samme fane. En flis uten adresse er nedtonet.
 * På telefon og nettbrett åpnes appen når den er installert (se åpneSkjoldApp), ellers nettsiden.
 *
 * Bruk:
 *   import { lagAppvelgerKnapp } from './skjold-appvelger.js';
 *   topplinje.append(lagAppvelgerKnapp({ endepunkt: '/api/apps' }));
 *   // I en Capacitor-app: åpne(a) { åpneSkjoldApp(a, (url) => Browser.open({ url })) }
 *
 * Fargene kan overstyres med CSS-variablene --sav-kort, --sav-kort2, --sav-kort3, --sav-linje, --sav-tekst,
 * --sav-dempet, --sav-aksent-bg og --sav-skygge. Tema: «auto» (følger systemet), «mork» eller «lys».
 */

/** Logoene (72 px). Konto har ingen egen logo og tegnes som en enkel flis. */
const LOGO = __LOGOER__;

/**
 * Skjold-appene på telefon og nettbrett: id → skjemaet som åpner appen og pakkenavnet på Android.
 * Tabellen står i scripts/appvelger/lag-appvelger.mjs (APP_LENKER).
 */
const LENKER = __LENKER__;

/** Standardlisten, brukt før svaret kommer og når serveren ikke svarer. */
const STANDARD = [
  ['musikk', 'Musikk'], ['media', 'Media'], ['bilder', 'Bilder'], ['drive', 'Drive'], ['kontor', 'Kontor'], ['skriv', 'Skriv'],
  ['notat', 'Notat'], ['glimt', 'Glimt'], ['torden', 'Torden'], ['stack', 'Stack'], ['backup', 'Backup'], ['lab', 'Lab'], ['kalender', 'Kalender'], ['huske', 'Huske'], ['cloud', 'Cloud'], ['konto', 'Konto'],
].map(([id, name]) => ({ id, name, url: null }));

const iCapacitor = () => typeof window !== 'undefined' && !!window.Capacitor?.isNativePlatform?.();
// Chrome og Samsung Internet på Android (ikke WebView-er og ikke Firefox/GeckoView, som ikke kan intent-lenker).
const iAndroidChrome = () => typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent) && /Chrome\//.test(navigator.userAgent) && !/; wv\)/.test(navigator.userAgent);

/** Prøver å åpne en annen app (`<skjema>://`). Går ikke appen vår i bakgrunnen innen litt under to sekunder, var den ikke installert. */
function prøvApp(url, reserve) {
  let t = 0;
  const borte = () => {
    clearTimeout(t);
    document.removeEventListener('visibilitychange', synlig);
    document.removeEventListener('pause', borte);
    window.removeEventListener('pagehide', borte);
  };
  const synlig = () => { if (document.hidden) borte(); };
  document.addEventListener('visibilitychange', synlig);
  document.addEventListener('pause', borte);
  window.addEventListener('pagehide', borte);
  t = setTimeout(() => { borte(); if (!document.hidden) reserve(); }, 1800);
  // Capacitor sender adresser med andre skjemaer videre til systemet (UIApplication.open / ACTION_VIEW).
  location.href = url;
}

/**
 * Åpner en tjeneste: i appen når den er installert, ellers nettsiden.
 * - I en Capacitor-app (Notat, Skriv på iPhone, iPad og Android): prøver `<skjema>://`, og åpner nettsiden hvis appen
 *   ikke tar over.
 * - I Chrome på Android: en intent-lenke med nettsiden som reserve (Chrome åpner appen hvis den er installert).
 * - Ellers (datamaskin, Safari på iPhone): nettsiden.
 * `nettside(url)` åpner nettsiden (standard: samme fane).
 */
export function åpneSkjoldApp(a, nettside = (url) => location.assign(url)) {
  if (!a || a.her) return;
  const l = LENKER[a.id];
  if (l && iCapacitor()) {
    prøvApp(`${l.skjema}://`, () => { if (a.url) nettside(a.url); });
    return;
  }
  if (l && a.url && /^https?:\/\//.test(a.url) && iAndroidChrome()) {
    location.assign(`intent://#Intent;scheme=${l.skjema};package=${l.android};S.browser_fallback_url=${encodeURIComponent(a.url)};end`);
    return;
  }
  if (a.url) nettside(a.url);
}

const STIL = `
.sav-knapp{display:inline-grid;place-items:center;width:40px;height:40px;padding:0;border:0;border-radius:999px;background:transparent;color:inherit;cursor:pointer;flex:none}
.sav-knapp:hover,.sav-knapp[aria-expanded="true"]{background:var(--sav-knapp-bg,rgba(127,127,127,.16))}
.sav-knapp:focus-visible{outline:2px solid #f0c46a;outline-offset:2px}
.sav-panel{--k:var(--sav-kort,#141415);--k2:var(--sav-kort2,#1b1b1d);--k3:var(--sav-kort3,#222225);--l:var(--sav-linje,#242426);
  --t:var(--sav-tekst,#f2f2ee);--d:var(--sav-dempet,#8b8b86);--a:var(--sav-aksent-bg,rgba(240,196,106,.16));--s:var(--sav-skygge,0 18px 50px rgba(0,0,0,.45));
  position:fixed;z-index:2147483000;width:340px;max-width:calc(100vw - 24px);box-sizing:border-box;padding:10px;border-radius:26px;
  background:var(--k);border:1px solid var(--l);box-shadow:var(--s);color:var(--t);font-family:Sora,system-ui,-apple-system,'Segoe UI',sans-serif;
  text-align:left;animation:sav-inn .12s ease-out}
.sav-panel[data-tema="lys"]{--k:var(--sav-kort,#fff);--k2:var(--sav-kort2,#efeee9);--k3:var(--sav-kort3,#e7e5df);--l:var(--sav-linje,#e2e0d9);
  --t:var(--sav-tekst,#141415);--d:var(--sav-dempet,#6f6e69);--a:var(--sav-aksent-bg,rgba(184,134,43,.16));--s:var(--sav-skygge,0 18px 50px rgba(20,20,21,.14))}
@media (prefers-color-scheme:light){.sav-panel[data-tema="auto"]{--k:var(--sav-kort,#fff);--k2:var(--sav-kort2,#efeee9);--k3:var(--sav-kort3,#e7e5df);
  --l:var(--sav-linje,#e2e0d9);--t:var(--sav-tekst,#141415);--d:var(--sav-dempet,#6f6e69);--a:var(--sav-aksent-bg,rgba(184,134,43,.16));
  --s:var(--sav-skygge,0 18px 50px rgba(20,20,21,.14))}}
@keyframes sav-inn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
.sav-topp{display:flex;align-items:center;gap:12px;padding:12px 14px;margin-bottom:8px;border-radius:18px;background:var(--k2)}
.sav-topp div{display:flex;flex-direction:column;line-height:1.35}
.sav-topp b{font-size:14.5px;font-weight:600}
.sav-topp small{font-size:12px;color:var(--d)}
.sav-prikk{flex:none;width:16px;height:16px;border-radius:50%;background:conic-gradient(from -36deg,#f0c46a 0 72deg,#e0705a 0 144deg,#b04a9a 0 216deg,#7a8cff 0 288deg,#5fb3a1 0)}
.sav-rutenett{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:6px;border-radius:18px;background:var(--k2)}
.sav-flis{display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px 4px 12px;border-radius:14px;color:var(--t);
  font-size:13px;font-weight:500;text-decoration:none;cursor:pointer;min-width:0}
.sav-flis span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sav-flis:hover{background:var(--k3)}
.sav-flis:focus-visible{outline:2px solid #f0c46a;outline-offset:-2px}
.sav-flis.her{background:var(--a)}
.sav-flis.av{opacity:.5;cursor:default}
.sav-flis.av:hover{background:none}
.sav-flis img,.sav-flis i{width:44px;height:44px;border-radius:12px;display:block}
.sav-flis i{background:linear-gradient(135deg,rgba(139,139,134,.45),#18181a 60%,#0b0b0c);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);position:relative}
.sav-flis i::after{content:"";position:absolute;inset:0;background:no-repeat center/26px url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='9 8 22 25' fill='none' stroke='%238b8b86' stroke-width='2.2' stroke-linecap='round'%3E%3Cpath d='M20 20a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM11 31c1-5 4.5-7.5 9-7.5s8 2.5 9 7.5'/%3E%3C/svg%3E")}
.sav-fot{font-size:12.5px;line-height:1.5;color:var(--d);margin:10px 8px 4px}
`;

const RUTENETT = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6h.01M12 6h.01M18 6h.01M6 12h.01M12 12h.01M18 12h.01M6 18h.01M12 18h.01M18 18h.01"/></svg>';

function stil() {
  if (typeof document === 'undefined' || document.getElementById('skjold-appvelger-stil')) return;
  const s = document.createElement('style');
  s.id = 'skjold-appvelger-stil';
  s.textContent = STIL;
  document.head.append(s);
}

const el = (tag, attrs = {}, ...barn) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : String(v));
  e.append(...barn);
  return e;
};

const lagret = new Map();

/** Henter listen (huskes i ett minutt per endepunkt). */
async function hentListe(endepunkt, hent) {
  const l = lagret.get(endepunkt);
  if (l && Date.now() - l.at < 60_000) return l.svar;
  const svar = await (hent ? hent(endepunkt) : fetch(endepunkt, { credentials: 'same-origin', headers: { accept: 'application/json' } }).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }));
  lagret.set(endepunkt, { at: Date.now(), svar });
  return svar;
}

/** Bygger panelet for en liste. */
function panel(svar, valg, lukk) {
  const apps = Array.isArray(svar?.apps) && svar.apps.length ? svar.apps : STANDARD;
  const p = el('div', { class: 'sav-panel', role: 'dialog', 'aria-label': 'Skjold-tjenestene', 'data-tema': (typeof valg.tema === 'function' ? valg.tema() : valg.tema) || 'auto' });
  p.append(el('div', { class: 'sav-topp' }, el('span', { class: 'sav-prikk' }),
    el('div', {}, el('b', {}, 'Skjold-tjenestene'), el('small', {}, svar?.cloud_url ? 'Åpnes gjennom Skjold Cloud' : svar ? 'Standardlisten' : 'Henter …'))));
  const rutenett = el('div', { class: 'sav-rutenett' });
  for (const a of apps) {
    const bilde = LOGO[a.id] ? el('img', { src: LOGO[a.id], alt: '', width: 44, height: 44 }) : el('i', { 'aria-hidden': 'true' });
    const navn = el('span', {}, a.name || a.id);
    if (a.url) {
      const lenke = el('a', { class: `sav-flis${a.her ? ' her' : ''}`, href: a.url, title: a.description, 'aria-current': a.her ? 'page' : undefined }, bilde, navn);
      lenke.addEventListener('click', (e) => {
        if (valg.åpne) {
          e.preventDefault();
          lukk();
          valg.åpne(a);
        } else if (a.her) {
          // Tjenesten man står i: bare lukk panelet.
          e.preventDefault();
          lukk();
        } else if (LENKER[a.id] && (iCapacitor() || iAndroidChrome())) {
          // Telefon og nettbrett: appen hvis den er installert, ellers nettsiden.
          e.preventDefault();
          lukk();
          åpneSkjoldApp(a);
        }
      });
      rutenett.append(lenke);
    } else {
      rutenett.append(el('span', { class: 'sav-flis av', title: a.description ? `${a.description} – ikke tilgjengelig herfra` : undefined }, bilde, navn));
    }
  }
  p.append(rutenett);
  if (svar && !svar.cloud_url) p.append(el('p', { class: 'sav-fot' }, valg.fot || 'Koble serveren til Skjold Cloud for å åpne de andre tjenestene herfra.'));
  return p;
}

/**
 * Lager rutenettknappen. Valg:
 * - endepunkt: adressen til listen (standard /api/apps)
 * - hent(endepunkt): egen henting (f.eks. med token); gir svaret som JSON
 * - åpne(app): eget valg for å åpne en tjeneste (standard: appen på Android hvis den er installert, ellers vanlig lenke
 *   i samme fane). Bruk åpneSkjoldApp(app, nettside) i appene, så de også prøver den installerte appen først.
 * - tema: 'auto' | 'mork' | 'lys', eller en funksjon som gir et av dem (leses hver gang panelet åpnes)
 * - klasse: ekstra CSS-klasse på knappen
 * - fot: teksten nederst når serveren ikke er koblet til Skjold Cloud
 */
export function lagAppvelgerKnapp(valg = {}) {
  stil();
  const endepunkt = valg.endepunkt || '/api/apps';
  const knapp = el('button', { type: 'button', class: `sav-knapp${valg.klasse ? ` ${valg.klasse}` : ''}`, title: 'Skjold-tjenestene', 'aria-label': 'Skjold-tjenestene', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' });
  knapp.innerHTML = RUTENETT;
  let åpen = null;
  let svar = null;
  const plasser = () => {
    if (!åpen) return;
    const r = knapp.getBoundingClientRect();
    const bredde = Math.min(340, window.innerWidth - 24);
    åpen.style.top = `${Math.round(r.bottom + 8)}px`;
    åpen.style.left = `${Math.round(Math.max(12, Math.min(r.right - bredde, window.innerWidth - bredde - 12)))}px`;
  };
  // Det som står i panelet nå (JSON), så vi bare tegner på nytt når lista faktisk er endret.
  let vist = '';
  const vis = () => {
    const nøkkel = JSON.stringify(svar);
    if (åpen && nøkkel === vist) return;
    const ny = panel(svar, valg, lukk);
    // Et panel som byttes ut mens det er åpent, skal ikke spille av åpne-animasjonen igjen (ga et lite hakk).
    if (åpen) { ny.style.animation = 'none'; åpen.replaceWith(ny); }
    else document.body.append(ny);
    åpen = ny;
    vist = nøkkel;
    plasser();
  };
  // Hent lista i forkant (når nettleseren er ledig), så den er klar første gang knappen trykkes.
  let forhånd = null;
  const hentForhånd = () => {
    if (forhånd) return forhånd;
    forhånd = hentListe(endepunkt, valg.hent).then((s) => { svar = s; return s; }).catch(() => null);
    return forhånd;
  };
  if (typeof window !== 'undefined') (window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(() => void hentForhånd());
  const tast = (e) => {
    if (e.key === 'Escape') {
      lukk();
      knapp.focus();
    }
  };
  const klikk = (e) => {
    if (åpen && !åpen.contains(e.target) && !knapp.contains(e.target)) lukk();
  };
  function lukk() {
    if (!åpen) return;
    åpen.remove();
    åpen = null;
    vist = '';
    knapp.setAttribute('aria-expanded', 'false');
    window.removeEventListener('keydown', tast);
    window.removeEventListener('mousedown', klikk, true);
    window.removeEventListener('touchstart', klikk, true);
    window.removeEventListener('resize', plasser);
  }
  function åpne() {
    knapp.setAttribute('aria-expanded', 'true');
    vis();
    window.addEventListener('keydown', tast);
    window.addEventListener('mousedown', klikk, true);
    window.addEventListener('touchstart', klikk, true);
    window.addEventListener('resize', plasser);
    // Henter alltid på nytt (adressene kan ha endret seg), men tegner bare om svaret er annerledes.
    hentListe(endepunkt, valg.hent)
      .then((s) => (svar = s))
      .catch(() => { if (!svar) svar = { cloud_url: null, apps: STANDARD }; })
      .then(() => åpen && vis());
  }
  knapp.addEventListener('click', () => (åpen ? lukk() : åpne()));
  knapp.lukk = lukk;
  return knapp;
}

export default lagAppvelgerKnapp;
