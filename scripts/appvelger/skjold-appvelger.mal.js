/**
 * Skjold-appvelgeren («Skjold-tjenestene»): rutenettknappen øverst til høyre og panelet med tjenestene.
 *
 * Samme fil ligger i flere programmer (Backup, Stack, Glimt, Notat, Skriv, Media web). Lag den på nytt med scripts/appvelger/lag-appvelger.mjs.
 * Listen kommer fra serveren: GET /api/apps → {cloud_url, apps: [{id, name, color, url|null, her?}]}.
 * Lenkene åpnes i samme fane. En flis uten adresse er nedtonet.
 * Øverst står «Favoritter» i et eget, varmt panel. Blyanten slår på redigering: trykk for å fjerne eller legge til, flytt
 * med pilene eller dra. Uten eget valg er favorittene de seks første tjenestene som kan åpnes. Valget lagres i
 * nettleseren (localStorage, FAVORITT_NØKKEL), eller der `favoritter` i valgene sier.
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

/** Logoene (72 px, scripts/appvelger/logo/). En tjeneste uten logo tegnes som en enkel flis. */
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
  --f:var(--sav-fav,linear-gradient(180deg,#2a2418,#1c1a15));--fl:var(--sav-fav-linje,rgba(217,164,65,.34));--ft:var(--sav-fav-tittel,#f0c46a);--fh:rgba(240,196,106,.12);
  position:fixed;z-index:2147483000;width:340px;max-width:calc(100vw - 24px);box-sizing:border-box;padding:10px;border-radius:26px;
  background:var(--k);border:1px solid var(--l);box-shadow:var(--s);color:var(--t);font-family:Sora,system-ui,-apple-system,'Segoe UI',sans-serif;
  text-align:left;animation:sav-inn .12s ease-out;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin}
.sav-panel[data-tema="lys"]{--k:var(--sav-kort,#fff);--k2:var(--sav-kort2,#efeee9);--k3:var(--sav-kort3,#e7e5df);--l:var(--sav-linje,#e2e0d9);
  --t:var(--sav-tekst,#141415);--d:var(--sav-dempet,#6f6e69);--a:var(--sav-aksent-bg,rgba(184,134,43,.16));--s:var(--sav-skygge,0 18px 50px rgba(20,20,21,.14));
  --f:var(--sav-fav,linear-gradient(180deg,#fcf3df,#f7e8c8));--fl:var(--sav-fav-linje,rgba(184,134,43,.38));--ft:var(--sav-fav-tittel,#8a6416);--fh:rgba(184,134,43,.14)}
@media (prefers-color-scheme:light){.sav-panel[data-tema="auto"]{--k:var(--sav-kort,#fff);--k2:var(--sav-kort2,#efeee9);--k3:var(--sav-kort3,#e7e5df);
  --l:var(--sav-linje,#e2e0d9);--t:var(--sav-tekst,#141415);--d:var(--sav-dempet,#6f6e69);--a:var(--sav-aksent-bg,rgba(184,134,43,.16));
  --s:var(--sav-skygge,0 18px 50px rgba(20,20,21,.14));
  --f:var(--sav-fav,linear-gradient(180deg,#fcf3df,#f7e8c8));--fl:var(--sav-fav-linje,rgba(184,134,43,.38));--ft:var(--sav-fav-tittel,#8a6416);--fh:rgba(184,134,43,.14)}}
@keyframes sav-inn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
.sav-topp{display:flex;align-items:center;gap:12px;padding:12px 14px;margin-bottom:8px;border-radius:18px;background:var(--k2)}
.sav-topp div{display:flex;flex-direction:column;line-height:1.35}
.sav-topp b{font-size:14.5px;font-weight:600}
.sav-topp small{font-size:12px;color:var(--d)}
.sav-prikk{flex:none;width:16px;height:16px;border-radius:50%;background:conic-gradient(from -36deg,#f0c46a 0 72deg,#e0705a 0 144deg,#b04a9a 0 216deg,#7a8cff 0 288deg,#5fb3a1 0)}
.sav-fav{margin-bottom:8px;padding:6px;border-radius:20px;background:var(--f);border:1px solid var(--fl);box-shadow:inset 0 1px 0 rgba(255,255,255,.05)}
.sav-fav-topp{display:flex;align-items:center;gap:8px;padding:6px 4px 4px 10px}
.sav-fav-topp h2{flex:1;margin:0;font:600 13.5px/1.3 Sora,system-ui,sans-serif;color:var(--ft);letter-spacing:.01em}
.sav-fav-topp small{display:block;font:400 11.5px/1.4 Sora,system-ui,sans-serif;color:var(--d);letter-spacing:0}
.sav-rund{display:inline-grid;place-items:center;flex:none;width:34px;height:34px;padding:0;border-radius:999px;border:1px solid var(--fl);
  background:var(--fh);color:var(--ft);cursor:pointer}
.sav-rund:hover{background:var(--a)}
.sav-rund[aria-pressed="true"]{background:#f0c46a;border-color:#f0c46a;color:#141415}
.sav-rund:focus-visible,.sav-lite:focus-visible,.sav-pil:focus-visible{outline:2px solid #f0c46a;outline-offset:2px}
.sav-lite{border:0;background:none;padding:4px 8px;border-radius:999px;color:var(--d);font:500 12px Sora,system-ui,sans-serif;cursor:pointer}
.sav-lite:hover{color:var(--t);background:var(--fh)}
.sav-tom{margin:6px 10px 10px;font-size:12.5px;line-height:1.5;color:var(--d)}
.sav-del{margin:2px 10px 6px;font:500 11px/1.4 'IBM Plex Mono',ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--d)}
.sav-resten{padding:8px 0 0;border-radius:18px;background:var(--k2)}
.sav-rutenett{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:6px;border-radius:18px;background:var(--k2)}
.sav-fav .sav-rutenett{background:none;padding:2px}
.sav-resten .sav-rutenett{padding-top:0}
.sav-flis{position:relative;display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px 4px 12px;border-radius:14px;color:var(--t);
  font:500 13px Sora,system-ui,sans-serif;text-decoration:none;cursor:pointer;min-width:0;border:0;background:none;box-sizing:border-box;width:100%}
.sav-flis span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sav-flis:hover{background:var(--k3)}
.sav-fav .sav-flis:hover{background:var(--fh)}
.sav-flis:focus-visible{outline:2px solid #f0c46a;outline-offset:-2px}
.sav-flis.her{background:var(--a)}
.sav-flis.av{opacity:.5;cursor:default}
.sav-flis.av:hover{background:none}
.sav-flis img,.sav-flis i{width:44px;height:44px;border-radius:12px;display:block}
.sav-flis i{background:linear-gradient(135deg,rgba(139,139,134,.45),#18181a 60%,#0b0b0c);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);position:relative}
.sav-flis i::after{content:"";position:absolute;inset:0;background:no-repeat center/26px url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='9 8 22 25' fill='none' stroke='%238b8b86' stroke-width='2.2' stroke-linecap='round'%3E%3Cpath d='M20 20a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM11 31c1-5 4.5-7.5 9-7.5s8 2.5 9 7.5'/%3E%3C/svg%3E")}
.sav-rediger .sav-flis{box-shadow:inset 0 0 0 1px var(--fl)}
.sav-rediger .sav-resten .sav-flis{box-shadow:none;outline:1px dashed var(--l);outline-offset:-3px}
.sav-rediger .sav-resten .sav-flis:focus-visible{outline:2px solid #f0c46a}
.sav-rediger .sav-flis.av{opacity:.75;cursor:pointer}
.sav-merke{position:absolute;top:6px;left:calc(50% + 12px);display:grid;place-items:center;width:20px;height:20px;border-radius:50%;
  font:700 14px/1 Sora,system-ui,sans-serif;box-shadow:0 0 0 2px var(--k2)}
.sav-merke.fjern{background:#e0705a;color:#fff}
.sav-merke.legg{background:#f0c46a;color:#141415}
.sav-fav .sav-merke{box-shadow:0 0 0 2px var(--k)}
.sav-celle{display:flex;flex-direction:column;align-items:center;min-width:0}
.sav-celle[draggable="true"]{cursor:grab}
.sav-celle.dra{opacity:.4}
.sav-celle.over .sav-flis{background:var(--a)}
.sav-flytt{display:flex;gap:6px;margin:-4px 0 6px}
.sav-pil{display:grid;place-items:center;width:26px;height:22px;padding:0;border-radius:8px;border:1px solid var(--fl);background:var(--fh);color:var(--ft);cursor:pointer}
.sav-pil:disabled{opacity:.3;cursor:default}
@media (prefers-reduced-motion:reduce){.sav-panel{animation:none}}
.sav-skjult{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.sav-fot{font-size:12.5px;line-height:1.5;color:var(--d);margin:10px 8px 4px}
`;

const RUTENETT = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6h.01M12 6h.01M18 6h.01M6 12h.01M12 12h.01M18 12h.01M6 18h.01M12 18h.01M18 18h.01"/></svg>';
const BLYANT = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>';
const HAKE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const pil = (v) => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${v ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`;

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

// ---------- favorittene ----------

/** Nøkkelen i localStorage. Samme nøkkel i alle Skjold-programmene (hvert nettsted har sin egen kopi). */
export const FAVORITT_NØKKEL = 'skjold-appvelger-favoritter';
/** Så mange favoritter er det før brukeren har valgt selv. */
export const ANTALL_STANDARD = 6;

/** Favorittene brukeren har valgt (liste med id-er), eller null når hen ikke har valgt (standard brukes da). */
function lesFavoritter(valg) {
  try {
    const egne = valg.favoritter?.les?.();
    if (Array.isArray(egne)) return egne.filter((x) => typeof x === 'string');
  } catch { /* faller tilbake til nettleseren */ }
  try {
    const v = JSON.parse(localStorage.getItem(FAVORITT_NØKKEL) || 'null');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : null;
  } catch {
    return null;
  }
}

/** Lagrer favorittene (null = tilbake til standard). Lagres i nettleseren, og i `valg.favoritter.lagre` hvis den finnes. */
function lagreFavoritter(liste, valg) {
  try {
    if (liste) localStorage.setItem(FAVORITT_NØKKEL, JSON.stringify(liste));
    else localStorage.removeItem(FAVORITT_NØKKEL);
  } catch { /* privat modus eller full lagring: valget gjelder til panelet lukkes */ }
  try { valg.favoritter?.lagre?.(liste); } catch { /* egen lagring feilet */ }
}

/** Standardfavorittene: de seks første tjenestene som kan åpnes herfra (fylt opp med resten). */
export function standardFavoritter(apps) {
  const kan = apps.filter((a) => a.url || a.her);
  return [...kan, ...apps.filter((a) => !kan.includes(a))].slice(0, ANTALL_STANDARD).map((a) => a.id);
}

/** Deler lista i favoritter (i valgt rekkefølge) og resten (i vanlig rekkefølge). Ukjente id-er hoppes over. */
export function delFavoritter(apps, valgte) {
  const ider = valgte ?? standardFavoritter(apps);
  const favoritter = ider.map((id) => apps.find((a) => a.id === id)).filter(Boolean);
  return { favoritter, resten: apps.filter((a) => !favoritter.includes(a)) };
}

/** Logoen til en tjeneste (eller en nøytral flis). */
const logo = (a) => (LOGO[a.id] ? el('img', { src: LOGO[a.id], alt: '', width: 44, height: 44, draggable: 'false' }) : el('i', { 'aria-hidden': 'true' }));

/** En vanlig flis: lenke til tjenesten, eller nedtonet når den ikke kan åpnes herfra. */
function lenkeFlis(a, valg, lukk) {
  const navn = el('span', {}, a.name || a.id);
  if (!a.url) return el('span', { class: 'sav-flis av', title: a.description ? `${a.description} – ikke tilgjengelig herfra` : 'Ikke tilgjengelig herfra' }, logo(a), navn);
  const lenke = el('a', { class: `sav-flis${a.her ? ' her' : ''}`, href: a.url, title: a.description, 'aria-current': a.her ? 'page' : undefined }, logo(a), navn);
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
  return lenke;
}

/**
 * Bygger panelet for en liste.
 * t: { valgte (id-er eller null), redigerer, endre(liste|null, melding, fokus), veksle(), melding }
 */
function panel(svar, valg, lukk, t) {
  const apps = Array.isArray(svar?.apps) && svar.apps.length ? svar.apps : STANDARD;
  const { favoritter, resten } = delFavoritter(apps, t.valgte);
  const ider = favoritter.map((a) => a.id);
  const navn = (a) => a.name || a.id;
  const p = el('div', { class: `sav-panel${t.redigerer ? ' sav-rediger' : ''}`, role: 'dialog', 'aria-label': 'Skjold-tjenestene', 'data-tema': (typeof valg.tema === 'function' ? valg.tema() : valg.tema) || 'auto' });
  p.append(el('div', { class: 'sav-topp' }, el('span', { class: 'sav-prikk' }),
    el('div', {}, el('b', {}, 'Skjold-tjenestene'), el('small', {}, svar?.cloud_url ? 'Åpnes gjennom Skjold Cloud' : svar ? 'Standardlisten' : 'Henter …'))));

  // Favorittene: eget panel i varm gullfarge, med blyanten til høyre.
  const blyant = el('button', { type: 'button', class: 'sav-rund', 'data-fokus': 'blyant', 'aria-pressed': t.redigerer ? 'true' : 'false',
    'aria-label': t.redigerer ? 'Ferdig med å redigere favorittene' : 'Rediger favorittene', title: t.redigerer ? 'Ferdig' : 'Rediger' });
  blyant.innerHTML = t.redigerer ? HAKE : BLYANT;
  blyant.addEventListener('click', () => t.veksle());
  const tittel = el('h2', { id: 'sav-fav-tittel' }, 'Favoritter',
    ...(t.redigerer ? [el('small', {}, 'Trykk for å fjerne eller legge til. Flytt med pilene eller dra.')] : []));
  const topp = el('div', { class: 'sav-fav-topp' }, tittel);
  if (t.redigerer && t.valgte) {
    const tilbake = el('button', { type: 'button', class: 'sav-lite', 'data-fokus': 'standard' }, 'Standard');
    tilbake.title = 'Tilbake til standardfavorittene';
    tilbake.addEventListener('click', () => t.endre(null, 'Standardfavorittene er tilbake.', 'blyant'));
    topp.append(tilbake);
  }
  topp.append(blyant);
  const favDel = el('section', { class: 'sav-fav', 'aria-labelledby': 'sav-fav-tittel' }, topp);
  const favNett = el('div', { class: 'sav-rutenett', role: 'list' });
  favoritter.forEach((a, i) => {
    const celle = el('div', { class: 'sav-celle', role: 'listitem' });
    if (!t.redigerer) {
      celle.append(lenkeFlis(a, valg, lukk));
    } else {
      const flytt = (til, ord) => {
        const ny = ider.filter((x) => x !== a.id);
        ny.splice(til, 0, a.id);
        // Fokus blir på samme pil, eller på den andre når flisen havnet ytterst.
        const side = til < i ? (til === 0 ? 'hoyre' : 'venstre') : (til === ider.length - 1 ? 'venstre' : 'hoyre');
        t.endre(ny, `${navn(a)} er flyttet ${ord}, plass ${til + 1} av ${ider.length}.`, `${side}:${a.id}`);
      };
      const fjern = el('button', { type: 'button', class: `sav-flis${a.url ? '' : ' av'}`, 'data-fokus': `fjern:${a.id}`, 'aria-label': `Fjern ${navn(a)} fra favorittene` },
        logo(a), el('span', {}, navn(a)), el('b', { class: 'sav-merke fjern', 'aria-hidden': 'true' }, '−'));
      fjern.addEventListener('click', () => t.endre(ider.filter((x) => x !== a.id), `${navn(a)} er fjernet fra favorittene.`, `legg:${a.id}`));
      const venstre = el('button', { type: 'button', class: 'sav-pil', 'data-fokus': `venstre:${a.id}`, 'aria-label': `Flytt ${navn(a)} fram`, disabled: i === 0 });
      venstre.innerHTML = pil(true);
      venstre.addEventListener('click', () => flytt(i - 1, 'fram'));
      const høyre = el('button', { type: 'button', class: 'sav-pil', 'data-fokus': `hoyre:${a.id}`, 'aria-label': `Flytt ${navn(a)} bak`, disabled: i === ider.length - 1 });
      høyre.innerHTML = pil(false);
      høyre.addEventListener('click', () => flytt(i + 1, 'bak'));
      celle.append(fjern, el('div', { class: 'sav-flytt' }, venstre, høyre));
      // Dra og slipp (mus og styreflate). Pilene gjør det samme for tastatur og skjermleser.
      celle.draggable = true;
      celle.addEventListener('dragstart', (e) => { e.dataTransfer?.setData('text/plain', a.id); celle.classList.add('dra'); });
      celle.addEventListener('dragend', () => celle.classList.remove('dra'));
      celle.addEventListener('dragover', (e) => { e.preventDefault(); celle.classList.add('over'); });
      celle.addEventListener('dragleave', () => celle.classList.remove('over'));
      celle.addEventListener('drop', (e) => {
        e.preventDefault();
        const id = e.dataTransfer?.getData('text/plain');
        if (!id || id === a.id || !ider.includes(id)) return;
        const ny = ider.filter((x) => x !== id);
        ny.splice(ny.indexOf(a.id) + (ider.indexOf(id) < i ? 1 : 0), 0, id);
        const flyttet = apps.find((x) => x.id === id);
        t.endre(ny, `${flyttet ? navn(flyttet) : id} er flyttet.`, `fjern:${id}`);
      });
    }
    favNett.append(celle);
  });
  if (favoritter.length) favDel.append(favNett);
  else favDel.append(el('p', { class: 'sav-tom' }, t.redigerer ? 'Trykk på en tjeneste under for å legge den til.' : 'Ingen favoritter ennå. Trykk på blyanten for å velge.'));
  p.append(favDel);

  // Resten av tjenestene, uten favorittene.
  if (resten.length) {
    const del = el('section', { class: 'sav-resten', 'aria-labelledby': 'sav-resten-tittel' }, el('h2', { class: 'sav-del', id: 'sav-resten-tittel' }, t.redigerer ? 'Legg til' : 'Flere tjenester'));
    const nett = el('div', { class: 'sav-rutenett', role: 'list' });
    for (const a of resten) {
      const celle = el('div', { class: 'sav-celle', role: 'listitem' });
      if (!t.redigerer) celle.append(lenkeFlis(a, valg, lukk));
      else {
        const legg = el('button', { type: 'button', class: `sav-flis${a.url ? '' : ' av'}`, 'data-fokus': `legg:${a.id}`, 'aria-label': `Legg ${navn(a)} til i favorittene` },
          logo(a), el('span', {}, navn(a)), el('b', { class: 'sav-merke legg', 'aria-hidden': 'true' }, '+'));
        legg.addEventListener('click', () => t.endre([...ider, a.id], `${navn(a)} er lagt til i favorittene.`, `fjern:${a.id}`));
        celle.append(legg);
      }
      nett.append(celle);
    }
    del.append(nett);
    p.append(del);
  }
  const her = apps.find(a => a.her);
  const lab = apps.find(a => a.id === 'lab')?.url;
  if (!t.redigerer && /^https:\/\//i.test(lab || '') && ['backup','glimt','huske','media','notat','skriv','stack','torden'].includes(her?.id)) {
    const href = new URL('/oppdater/' + her.id, lab).href;
    p.append(el('a', { class: 'sav-fot', href, target: '_blank', rel: 'noopener noreferrer' }, 'Oppdater ' + navn(her) + '-serveren i Skjoldlab'));
  }
  if (svar && !svar.cloud_url) p.append(el('p', { class: 'sav-fot' }, valg.fot || 'Koble serveren til Skjold Cloud for å åpne de andre tjenestene herfra.'));
  p.append(el('p', { class: 'sav-skjult', role: 'status', 'aria-live': 'polite' }, t.melding || ''));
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
 * - favoritter: { les(): string[] | null, lagre(liste: string[] | null) } for å lagre favorittene et annet sted enn i
 *   nettleseren (f.eks. på kontoen). Uten den lagres de i localStorage (FAVORITT_NØKKEL).
 */
export function lagAppvelgerKnapp(valg = {}) {
  stil();
  const endepunkt = valg.endepunkt || '/api/apps';
  const knapp = el('button', { type: 'button', class: `sav-knapp${valg.klasse ? ` ${valg.klasse}` : ''}`, title: 'Skjold-tjenestene', 'aria-label': 'Skjold-tjenestene', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' });
  knapp.innerHTML = RUTENETT;
  let åpen = null;
  let svar = null;
  // Favorittene og redigeringen. melding leses opp av skjermleseren; fokus er knappen som skal ha fokus etter tegning.
  const t = { valgte: lesFavoritter(valg), redigerer: false, melding: '', fokus: null };
  t.endre = (liste, melding, fokus) => {
    t.valgte = liste;
    t.melding = melding;
    t.fokus = fokus;
    lagreFavoritter(liste, valg);
    vis();
  };
  t.veksle = () => {
    t.redigerer = !t.redigerer;
    t.melding = t.redigerer ? 'Redigerer favorittene.' : 'Favorittene er lagret.';
    t.fokus = 'blyant';
    vis();
  };
  const plasser = () => {
    if (!åpen) return;
    const r = knapp.getBoundingClientRect();
    const bredde = Math.min(340, window.innerWidth - 24);
    const topp = Math.round(r.bottom + 8);
    åpen.style.top = `${topp}px`;
    åpen.style.left = `${Math.round(Math.max(12, window.innerWidth - bredde - 12))}px`;   // alltid ved høyre kant av skjermen
    åpen.style.maxHeight = `${Math.max(240, window.innerHeight - topp - 12)}px`;
  };
  // Det som står i panelet nå (JSON), så vi bare tegner på nytt når lista eller favorittene faktisk er endret.
  let vist = '';
  const vis = () => {
    const nøkkel = JSON.stringify([svar, t.valgte, t.redigerer, t.melding]);
    if (åpen && nøkkel === vist) return;
    const ny = panel(svar, valg, lukk, t);
    // Et panel som byttes ut mens det er åpent, skal ikke spille av åpne-animasjonen igjen (ga et lite hakk).
    if (åpen) {
      ny.style.animation = 'none';
      ny.scrollTop = åpen.scrollTop;
      åpen.replaceWith(ny);
    } else document.body.append(ny);
    åpen = ny;
    vist = nøkkel;
    plasser();
    if (t.fokus) {
      const mål = ny.querySelector(`[data-fokus="${t.fokus}"]`);
      (mål && !mål.disabled ? mål : ny.querySelector('[data-fokus="blyant"]'))?.focus();
      t.fokus = null;
    }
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
      // Første Esc avslutter redigeringen, neste lukker panelet.
      if (t.redigerer) return t.veksle();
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
    t.redigerer = false;
    t.melding = '';
    knapp.setAttribute('aria-expanded', 'false');
    window.removeEventListener('keydown', tast);
    window.removeEventListener('mousedown', klikk, true);
    window.removeEventListener('touchstart', klikk, true);
    window.removeEventListener('resize', plasser);
  }
  function åpne() {
    knapp.setAttribute('aria-expanded', 'true');
    // Favorittene kan være endret i en annen fane.
    t.valgte = lesFavoritter(valg);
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
