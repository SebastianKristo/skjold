// Papir (prompt 13): det nye felles mobildesignet «Forside med kort» (Mobil Nytt Design 2a / Mobil Papir App).
// Lyst papir (#f3efe6) eller kveldspapir (#14130f), Newsreader, Manrope og IBM Plex Mono, et fotovindu øverst og en svart
// pillefanelinje nederst med Hjem, Finans, Mat, Sporing, Mer og +Skann. Ingen Liquid Glass og ingen Material You.
// Alle eksisterende sider tegnes i Papir ved at Android-fargerollene (--m3-*) får papirfarger (se mobile-theme.js).
// Her ligger skallet (fotovindu og fanelinje), Papir-forsiden, Finans-oversikten, Mer, Media og nyhetsleseren.
import { S, esc, n0, neg0, hlApi, ini, today, greet } from './core.js';
import { m, draw, flash, pref, setPref, meName, avInner, avatarUrl, openSheet, upload, ACTIVE_JOBS, startScr, domOk } from './mobile.js';
import { hlData, hlDom, ruterUrl, yrUrl } from './mobile-hl.js';
import { TR, active, badge, carName } from './mobile-track.js';
import { pkgLogo, pkgTitle, pkgMore } from './mobile-konto-og-deling.js';
import { haptic } from './mobile-haptics.js';
import { matToday, matTitle } from './mobile-mat.js';
import { edOn, edBlocks, finKeys, finScreens, fabStyle, fourth, onWay, rcBanner, FX, openNewShip } from './mobile-tilpassing.js';
import { mainTabs, heroBg, bolTitle } from './mobile-fanelinje.js';
import { SB } from './mobile-subs.js';
import { aksTitle } from './mobile-aks.js';
import * as P23 from './mobile-sveip.js';
import * as P29 from './mobile-sok-og-backup.js';
import * as P30 from './mobile-system-og-ark.js';
import * as P24 from './mobile-profiler.js';
import * as BDM from './mobile-bursdager.js'; // Bursdager (skilt ut fra mobile-profiler.js)
import * as P25 from './mobile-fanelinje-stil.js';
import * as P26 from './mobile-integrasjoner.js';
import * as KAL from './mobile-kal.js';
import * as P27 from './mobile-sokefelt-og-nyheter.js';
import * as P28 from './mobile-mer.js';
import * as P32 from './mobile-sidefaner-og-sw.js';
import { setTitle } from './mobile-set.js';
import { appName, huskeWidget, bolWidget, scanCtx, homeUpload, FT } from './mobile-app-og-sanntid.js';
import { posCard, ppTi } from './mobile-posisjon-og-logoer.js';
import { bgFetch, bgLayers, bgControls, saveBg, takeBg, bgSet } from './mobile-bg.js';
import { homelabStil, homelabMorkt, homelabModus } from './tema.js';
import * as P34 from './mobile-glimt-brief.js'; // prompt 34: Glimt-brief på Hjem (h12)
import * as P35 from './mobile-glimt-figurer.js'; // prompt 35: Hjem-kortet med vertsfiguren
import * as P37 from './mobile-gjoremal.js'; // prompt 37: Gjøremål-widgeten
import * as P37B from './mobile-bibel-og-onboarding.js'; // prompt 37: bibelvers på Hjem, Pakker «bare når det er pakker»
import * as P36 from './mobile-brief-og-oppstart.js'; // prompt 36: sveip bort brief-kortet, Now Brief i Mer, temperatur trykk/hold

/* ---------- Valg (per bruker i /api/me/layout, med lokal kopi) ---------- */

// Prompt 42 (claude-code-slett-gamle-design.md): Klassisk (Liquid Glass / Material You) er slettet – appen er alltid Papir.
export const paper = () => true;
// Økonomi følger Homelab-temaet (Q15, tema.js): Glass og mørk modus gir Papir mørk. paperMode (appenes valg) gjelder bare
// når Homelab-modusen er ukjent i denne nettleseren.
export const paperDark = () => { if (homelabStil() === 'glass') return true; const h = homelabMorkt(); if (h != null) return h; const v = pref('paperMode'); return v === 'mork' || (v === 'auto' && !!matchMedia('(prefers-color-scheme: dark)').matches); };
/** Valgt modus i temavelgeren: Homelab-modusen, ellers paperMode. */
export const paperModeValgt = () => homelabModus() ?? pref('paperMode');
const PHOTOS = [['weather', 'Vær nå'], ['planets', 'Planeter'], ['oslo', 'Oslo'], ['cur', 'Gradient']]; // prompt 57: navnene i ordlisten
const PHOTO_SUB = { cur: 'Bare mørk gradient', oslo: 'Oslo fra lufta · skifter gjennom dagen', weather: 'Følger været der du er (MET)', planets: 'Jorda, Månen, Jupiter, Mars og Saturn (NASA)', custom: 'Ditt eget bilde' };
const WX_NB = { clear: 'klart', klart: 'klart', cloudy: 'skyet', sky: 'skyet', rain: 'regn', regn: 'regn', snow: 'snø', fog: 'tåke', night: 'natt' };
export const photoKind = () => pref('photo') || 'cur';

// Lagres i /api/me/layout (designfeltene ligger på toppnivå). Eldre servere avviser feltene; da gjelder valget bare her.
export function saveDesign(patch, redraw = true) {
  if (patch.mobileDesign === 'klassisk') patch.mobileDesign = 'papir'; // prompt 42: Klassisk er slettet
  for (const [k, v] of Object.entries(patch)) setPref({ mobileDesign: 'mDesign' }[k] ?? k, v);
  hlApi('/me/layout', { method: 'PUT', json: patch }).catch(() => {});
  if (redraw) draw();
}
/** Leser designvalgene fra serveren (kalles når /api/me/layout er hentet). */
export function takeDesign(r) {
  if (!r) return;
  // Prompt 42: Klassisk finnes ikke lenger. Står kontoen på Klassisk, flyttes den til Papir (lys/mørk etter systemet) uten dialog.
  setPref('mDesign', 'papir');
  if (r.mobileDesign === 'klassisk') {
    const mode = ['auto', 'lys', 'mork'].includes(r.paperMode) ? r.paperMode : (matchMedia('(prefers-color-scheme: dark)').matches ? 'mork' : 'lys');
    r.mobileDesign = 'papir'; r.paperMode = mode;
    fetch('/api/me/layout', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mobileDesign: 'papir', paperMode: mode }) }).catch(() => {});
  }
  if (['auto', 'lys', 'mork'].includes(r.paperMode)) setPref('paperMode', r.paperMode);
  if (['cur', 'oslo', 'weather', 'planets', 'custom'].includes(r.photo)) setPref('photo', r.photo);
  takeBg(r);
}

/* ---------- Fotovindu ---------- */

const P = { photo: {}, img: {}, fail: {}, open: false, news: null, newsErr: '', cat: 'siste', set: false, nf: '', media: null, busy: false, press: false, hint: '' };
// Når ingen bilder kan lastes: rolig gradient (prompt 21), aldri en tegning.
const CALM = 'linear-gradient(170deg,#4a5a6a,#2a3440 60%,#1d242c)';
const FALLBACK = { cur: CALM, oslo: CALM, weather: CALM, planets: CALM, custom: CALM };

// Bildene kommer fra serveren (/api/bg/…, lastet ned og cachet der), med reservebilder i «fallbacks».
// Hvert bilde prøves i rekkefølge; feiler alle, vises gradienten og «Fikk ikke lastet bildet · trykk for å prøve igjen».
export async function photoLoad(kind = photoKind(), force = false) {
  if (kind === 'cur') { P.photo.cur = { url: null, gradient: FALLBACK.cur, t: Date.now() }; return; }
  if (!force && P.photo[kind]?.t > Date.now() - 10 * 60000) return;
  // Felles bakgrunnstjeneste (/api/background); eldre servere: /api/photo-window (se mobile-bg.js).
  try { let r = await bgFetch(kind); if (kind === 'oslo' && globalThis.P41?.osloPatch) r = globalThis.P41.osloPatch(r); P.photo[kind] = { ...r, t: Date.now() }; } // prompt 41: Oslo fra lufta gjennom døgnet
  catch { P.photo[kind] = { url: null, gradient: FALLBACK[kind], t: Date.now() }; }
  await probe(kind, force);
}
function probe(kind, force) {
  const p = P.photo[kind], list = [p?.url, ...(p?.fallbacks ?? [])].filter(Boolean);
  if (!list.length) { P.img[kind] = null; P.fail[kind] = false; return Promise.resolve(); }
  if (!force && P.img[kind] && list.includes(P.img[kind])) return Promise.resolve();
  return new Promise((done) => {
    const next = (i) => {
      if (i >= list.length) { P.img[kind] = null; P.fail[kind] = true; console.warn(`[papir] fikk ikke lastet bakgrunnen «${kind}»`); return done(); }
      const im = new Image(), u = list[i] + (force ? `${list[i].includes('?') ? '&' : '?'}r=${Date.now()}` : '');
      const to = setTimeout(() => { im.onload = im.onerror = null; next(i + 1); }, 9000);
      im.onload = () => { clearTimeout(to); P.img[kind] = u; P.fail[kind] = false; done(); };
      im.onerror = () => { clearTimeout(to); next(i + 1); };
      im.src = u;
    };
    next(0);
  });
}
// Fotovinduet tegnes som lag (bilde med uskarphet/papirfilter, mørklegging, scrim, tekstur og partikler), se mobile-bg.js.
const bgOf = (kind) => bgLayers({ img: P.img[kind], gradient: P.photo[kind]?.gradient || FALLBACK[kind] || FALLBACK.cur,
  particles: P.photo[kind]?.particles, papir: true, hint: heroHint(kind) }) + xfade(kind);
// Prompt 41 (claude-code-bakgrunn-oslo-dognet.md): nytt bilde ved hel time med 600 ms krysstoning (det gamle tones ut over
// det nye), aldri blankt: neste bilde lastes ferdig før det byttes. Animasjonen fortsetter riktig om siden tegnes på nytt.
function xfade(kind) {
  const X = P.prev; if (!X || X.kind !== kind || !X.u) return '';
  const el = Date.now() - X.at; if (el > 640) { P.prev = null; return ''; }
  return `<span class="bgx p41-xf" aria-hidden="true" style="animation-delay:-${el}ms"><span class="bgx-img" style="background-image:url('${esc(X.u)}')"></span></span>`;
}
/** Bytter bakgrunnsbildet (Oslo hver hele time): henter listen, laster første bilde som virker, og krysstoner. */
export async function photoRotate(kind) {
  let r; try { r = await bgFetch(kind); } catch { r = { url: null, fallbacks: [] }; }
  if (kind === 'oslo' && globalThis.P41?.osloPatch) r = globalThis.P41.osloPatch(r);
  const list = [r.url, ...(r.fallbacks ?? [])].filter(Boolean), prev = P.img[kind];
  for (const u of list) {
    const ok = await new Promise((done) => { const im = new Image(), to = setTimeout(() => done(false), 9000); im.onload = () => { clearTimeout(to); done(true); }; im.onerror = () => { clearTimeout(to); done(false); }; im.src = u; });
    if (!ok) continue;
    P.photo[kind] = { ...r, t: Date.now() }; P.img[kind] = u; P.fail[kind] = false;
    if (prev && prev !== u && !matchMedia('(prefers-reduced-motion: reduce)').matches) P.prev = { kind, u: prev, at: Date.now() };
    draw(); return true;
  }
  return false;
}
/** Prompt 41: bakgrunnslagene for Hjem (Fold 1c: det store Glimt-kortet bruker samme bilde). */
export const heroLayers = (kind = photoKind()) => bgOf(kind);
/** Bildet som vises nå for en type (Innstillinger → Bakgrunn bruker det til krediteringen). */
export const photoNow = (kind) => ({ img: P.img[kind] ?? null, photo: P.photo[kind] ?? null });
// theme_hint gjelder bildet, eller serverens gradient når bildet mangler; reservegradientene er mørke.
export const heroHint = (kind = photoKind()) => (P.photo[kind]?.hint === 'light' && (P.img[kind] || P.photo[kind]?.gradient) ? 'light' : 'dark');
/** Klassisk Hjem: samme bakgrunn som et bånd bak hilsenen (null ved «Ingen»). */
export function classicBand() {
  const kind = photoKind();
  if (kind === 'cur') return null;
  if (!P.photo[kind] && !P.band) { P.band = true; photoLoad(kind).then(draw).catch(() => {}).finally(() => { P.band = false; }); }
  const p = P.photo[kind], img = P.img[kind];
  const credit = ''; // prompt 41: krediteringen står i Innstillinger → Tilpass → Bakgrunn, ikke på Hjem
  return { cls: ` p19-band${heroHint(kind) === 'light' ? ' hint-light' : ''}`,
    html: bgLayers({ img, gradient: p?.gradient || FALLBACK[kind] || FALLBACK.cur, particles: p?.particles, papir: false, hint: heroHint(kind) }) + credit };
}

/* ---------- Skall: fotovindu og fanelinje ---------- */

const PAGE = {
  hjem: ['Økonomi', () => { const s = S.summary; return s ? `${cap(new Date(s.month + '-15').toLocaleDateString('nb-NO', { month: 'long' }))} · ${s.daysLeft} dager igjen` : 'Denne måneden'; }],
  liste: ['Transaksjoner', 'Alle kontoer'], budsjett: ['Budsjett', 'Denne måneden'], sok: ['Glimt', '✦ Spør om økonomien'], fmer: ['Mer', 'Alt i Økonomi'],
  mat: ['Mat', () => { const t = matToday(); return t?.week ? `Uke ${t.week}` : 'Ukeplan og oppskrifter'; }],
  spor: ['Sporing', 'Pakker og sendinger'],
  mer: ['Mer', 'Alle moduler'], set: ['Innstillinger', 'Konto og utseende'], media: ['Media', 'Plex · Jellyfin'],
  dom: ['Domener', 'Trafikk, besøk og oppetid'], 'dom/pub': ['Publikum', 'Kart, land og enheter'], 'dom/ytl': ['Ytelse', 'Statuskoder, fart og sikkerhet'], 'dom/inf': ['Infrastruktur', 'Oppetid, DNS og domeneinfo'], 'dom/admin': ['Domener', 'Legg til og fjern'],
  aks: ['Aksjer', 'Kontoer og aksjer · Trading 212'], sub: ['Faste betalinger', 'Abonnementer'], dir: ['Boliger', 'Utgifter, prosjekter og kvitteringer'], finn: ['Finn', 'Kjøp og salg'],
  avg: ['Avganger', 'Ruter · sanntid fra Entur'], fam: ['Familie', 'Posisjon, soner og helse'], huske: ['Gjøremål', 'To-do for hele familien'], bibel: ['Bibel', 'Dagens vers og leseplan'],
  bd: ['Bursdager', 'Familie og venner'], studie: ['Studie', 'Vitnemål, karakterer og bevis'], avspilling: ['Avspilling', 'Plex · Jellyfin'] /* prompt 44 */, kal: ['Kalender', 'Skole og familie'], kv: ['Kvitteringer', 'Til gjennomgang'], fast: ['Faste betalinger', 'Faste utgifter'], konto: ['Kontoer og aksjer', 'Saldo'], rap: ['Rapporter', 'Måned og år'], imp: ['Import', 'Bank, Excel og Finn'],
  skann: ['Kvittering', 'Bekreft'], opp: ['Kø', 'Kvitteringer'], hl: ['', ''],
};
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Finans har egen fanelinje (Oversikt, Liste, Finn, Mer); undersidene ligger under Finans → Mer.
export const FIN_MAIN = ['hjem', 'liste', 'finn', 'fmer'];
export const FIN_SUB = ['budsjett', 'kv', 'fast', 'konto', 'aks', 'sub', 'dir', 'imp', 'rap', 'sok', 'skann', 'opp'];
export const ctxOf = (scr) => (scr === 'dom' ? 'dom' : FIN_MAIN.includes(scr) || FIN_SUB.includes(scr) ? 'fin' : 'main');
const ABO_BACK = { mer: 'Mer', hl: 'Skjoldlab', hjem: 'Oversikt', fmer: 'Mer', liste: 'Liste', finn: 'Finn', sok: 'Søk', set: 'Innstillinger', brief: 'Brief', huske: 'Gjøremål', kal: 'Kalender' };
const NAMES = { hl: 'Skjoldlab', mer: 'Mer', fmer: 'Mer', hjem: 'Oversikt', liste: 'Transaksjoner', finn: 'Finn', mat: 'Mat', spor: 'Sporing', set: 'Innstillinger', sok: 'Søk', dom: 'Domener' };
// Hvor pila øverst til venstre går: Finans-fanene og de andre hovedfanene går hjem, undersider til forelderen.
// Prompt 24: i profilene Finans + Boliger og Boliger-profil er Boliger roten. Finans-fanene og Finans → Mer har ingen
// tilbake-knapp, og all «tilbake til Hjem» går til Boliger (også fra Domener).
function parentOf(scr) {
  const r0 = parentOf0(scr);
  // Fase 6 (Q3): «tilbake til Hjem» fra Økonomi er Homelab-skallet (/), ikke Homelab-siden inne i /finans/.
  const r = r0[0] === 'hl' ? ['/', 'Skjoldlab'] : r0;
  if (!P24.profRoot()) return r;
  if ((finScreens().includes(scr) || scr === 'fmer') && !(m.detail && ['liste', 'sok', 'hjem'].includes(scr)) && !(scr === 'dir' && m.sub) && !(scr === 'finn' && m.sub)) return [null, ''];
  return r[0] === 'hl' && scr !== 'hl' ? ['dir', 'Boliger'] : r;
}
function parentOf0(scr) {
  if (scr === 'bd' || scr === 'kal' || scr === 'bibel' || scr === 'studie' || scr === 'avspilling') return ['mer', 'Mer']; // prompt 44: Studie
  if (m.detail && ['liste', 'sok', 'hjem'].includes(scr)) return ['txback', NAMES[scr]];
  if (scr === 'finn' && m.sub) return ['finn', 'Finn'];
  if (scr === 'set' && /^integ\/./.test(m.sub ?? '')) return ['set/integ', 'Integrasjoner'];
  if (scr === 'set' && m.sub) return ['set', 'Alle innstillinger'];
  if (scr === 'mat' && m.sub) return ['mat', 'Mat'];
  // Domener: pila (og sveip tilbake) går alltid hjem, også når Domener ble åpnet fra Mer.
  if (scr === 'dom') return m.sub === 'admin' ? ['dom', 'Domener'] : ['hl', 'Skjoldlab'];
  if (scr === 'skann' && m.rc) return ['back', 'Kvitteringer'];
  if (scr === 'aks' && m.sub) return ['aks', 'Aksjer'];
  if (scr === 'dir' && m.sub) return ['dir', 'Boliger'];
  if (['avg', 'fam', 'vaer', 'huske'].includes(scr)) return ['hl', 'Skjoldlab'];
  if (scr === 'imp') return ['set', 'Innstillinger']; // O3: Import bor i Innstillinger
  if (finScreens().includes(scr) || scr === 'fmer' || scr === 'hjem') return ['hl', 'Skjoldlab'];
  // Prompt 38: Abonnement går tilbake dit det ble åpnet fra (Mer, Hjem, Oversikt, Finans → Mer, Innstillinger, brief).
  if (scr === 'sub' && m.aboFrom && m.aboFrom !== 'sub' && ABO_BACK[m.aboFrom]) return [m.aboFrom, ABO_BACK[m.aboFrom]];
  if (FIN_SUB.includes(scr)) return ['fmer', 'Mer'];
  if (['media', 'nyheter'].includes(scr)) return ['mer', 'Mer'];
  if (scr === 'set') return [m.setFrom && m.setFrom !== 'set' ? m.setFrom : 'hl', NAMES[m.setFrom] ?? 'Skjoldlab'];
  return ['hl', 'Skjoldlab'];
}

/** Fase 6 (Q4): filtrene øverst på Faste betalinger (Abonnementer = sub, Faste utgifter = fast, Planlagte trekk = egen side med saldoprognose). */
export function fbChips(scr) {
  const F = [['abonnementer', 'sub', 'Abonnementer'], ['faste', 'fast', 'Faste utgifter'], ['planlagte', null, 'Planlagte trekk']];
  return `<nav class="fb-chips" aria-label="Faste betalinger">${F.map(([id, s, n]) => `<a class="fb-chip${s === scr ? ' on' : ''}" href="${s ? `#/fast/${id}` : '/finans/plan51#kal'}"${s === scr ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav>`;
}
// Stilene ligger i css/mobile.css (Fase 6).

export function paperHero(scr) {
  const home = scr === 'hl', kind = photoKind();
  const key = scr === 'dom' && m.sub ? `dom/${m.sub}` : scr;
  const [title, kick] = (m.detail && ['liste', 'sok', 'hjem'].includes(scr) && ['Detaljer', 'Transaksjon']) || (scr === 'mat' && matTitle()) || (scr === 'dir' && m.sub && bolTitle()) || (scr === 'aks' && m.sub && aksTitle(m.sub)) || (scr === 'set' && m.sub && setTitle(m.sub) && [setTitle(m.sub), 'Innstillinger'])
    || (scr === 'sub' && SB.tab !== 'home' && [SB.tab === 'ins' ? 'Innsikt' : 'Historikk', 'Faste betalinger · Abonnementer']) || (PAGE[key] ?? PAGE[scr] ?? [cap(scr), '']);
  const kicker = home ? cap(new Date().toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' })) : typeof kick === 'function' ? kick() : kick;
  // Hilsen etter tid på døgnet, alltid på to linjer: «God ettermiddag,» og navnet. Lange hilsener skaleres ned i stedet for å brytes.
  const ttl = home ? `<span class="pp-gl">${esc(greet())},</span><span class="pp-gl">${esc(meName().split(' ')[0])}</span>` : esc(title);
  const [pk, pl] = parentOf(scr);
  const w = hlData()?.weather;
  const backBtn = home ? `<span class="pp-brand">${esc(appName())}</span>` : !pk ? ''
    : ['txback', 'back'].includes(pk) ? `<button class="pp-pill pp-back" data-mact="${pk}">‹ ${esc(pl)}</button>` : `<a class="pp-pill pp-back${pk === 'hl' || pk === '/' || pk === startScr() ? ' to-home' : ''}" href="${pk === '/' ? '/' : `#/${pk}`}">‹ ${esc(pl)}</a>`;
  const failNote = home && P.fail[kind] ? '<button class="pp-pill pp-fail" data-pp="retry">Fikk ikke lastet bildet · trykk for å prøve igjen</button>' : '';
  // Bakgrunnsvelgeren ligger under Innstillinger → Bakgrunn. Profilbildet åpner Innstillinger → Profil.
  // Prompt 30: bare profilbildet (38 px) – ingen @brukernavn-pille i toppen (brukernavnet står under Innstillinger → Konto).
  // Prompt 29: «Planeter ▾» på Hjem og øverst i Innstillinger (claude-code-innst-bakgrunn.md), samme meny begge steder.
  const bgPill = home || (scr === 'set' && !m.sub);
  const own = heroBg(scr), bolK = scr === 'dir' && !m.sub ? P24.bolKicker() : null;
  const mai = home ? globalThis.P41?.heroMai?.() : null; // prompt 41: 17. mai (rød topp, flaggrekke, «Gratulerer med dagen»)
  return `<header class="pp-hero${home ? ' home' : ''}${mai ? ' p41-mai' : ''}${bgPill && P.open ? ' p29-open' : ''}${own ? ' own' : ''}${!own && heroHint(kind) === 'light' ? ' hint-light' : ''}" style="${own ?? ''}">${own ? '' : bgOf(kind)}${scr === 'dir' ? P24.bolFade() : ''}
    <div class="pp-top">${backBtn}<span class="m-grow"></span>
      ${bgPill ? `<button class="p29-bgp" data-pp="photo" aria-haspopup="menu" aria-expanded="${P.open}">${esc(BG_N[kind] ?? 'Gradient')} ▾</button>` : ''}<a class="pp-av${avatarUrl() ? ' img' : ''}" href="#/set" aria-label="Innstillinger">${avInner()}</a></div>
    ${failNote}${bgPill && P.open ? bgMenu(kind) : ''}
    ${mai ? mai.top : ''}<div class="pp-bottom"><div class="m-grow"><div class="pp-kick">${esc(mai?.kicker ?? bolK ?? kicker)}</div><h1 class="pp-title${home ? ' big' : ''}${mai ? ' p41-mait' : ''}">${mai ? mai.title : ttl}</h1></div>${scr === 'dir' ? P24.domPill() : ''}
      ${home && w ? `<a class="pp-temp" href="${esc(yrUrl(w))}" target="_blank" rel="noopener" data-p36temp title="Trykk: Vær · Hold inne: åpne Yr" aria-label="Åpne værvisningen (hold inne for Yr)"><b>${w.temp != null ? Math.round(w.temp) + '°' : '–'}</b><span>${esc(w.text ?? '')}${w.updated ? ` · ${esc(new Date(w.updated).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' }))}` : ''} ›</span></a>` : ''}</div>
  </header>`;
}

// Prompt 29: bakgrunnsmenyen fra pillen (fasit: Mobil Papir App → Hjem/Innstillinger, «Planeter ▾»).
const BG_N = { cur: 'Gradient', oslo: 'Oslo', weather: 'Vær nå', planets: 'Planeter', custom: 'Eget bilde' };
const BG_S = { cur: 'Bare fargeovergang', oslo: 'Oslo fra lufta · skifter gjennom dagen', weather: 'Følger været nå', planets: 'Ny planet hver dag (NASA)' };
function bgMenu(kind) {
  const th = (k) => (P.img[k] ? `background-image:url("${esc(P.img[k])}")` : `background-image:${P.photo[k]?.gradient || FALLBACK[k] || 'linear-gradient(170deg,#4a5a6a,#1d242c)'}`);
  const opt = (k) => `<button class="p29-bo${kind === k ? ' on' : ''}" role="menuitemradio" aria-checked="${kind === k}" data-pp="setphoto" data-k="${k}"><span class="p29-bth" style='${th(k)}'></span><span class="m-grow"><b>${BG_N[k]}</b><small>${P.fail[k] ? 'Fikk ikke lastet bildet · trykk for å prøve igjen' : BG_S[k]}</small></span><span class="p29-bck">${kind === k ? '✓' : P.fail[k] ? '!' : ''}</span></button>`;
  return `<div class="pp-menu p29-bgm open" role="menu" aria-label="Bakgrunn">${['weather', 'planets', 'oslo', 'cur'].map(opt).join('')}<i class="p29-bsep"></i>
    <label class="p29-bo own"><span class="p29-bth plus">+</span><span class="m-grow"><b>Eget bilde</b>${kind === 'custom' ? '<small>Valgt · trykk for å bytte</small>' : ''}</span><span class="p29-bck">${kind === 'custom' ? '✓' : ''}</span><input class="m-file" type="file" accept="image/jpeg,image/png,image/webp" data-ppfile></label></div>`;
}

/** Innstillinger → Bakgrunn: valgene som en liste (samme bilder og feilmeldinger som før). */
export function photoChoices() {
  const kind = photoKind();
  if (!P.choicesLoaded) { P.choicesLoaded = true; Promise.all([...PHOTOS.map(([q]) => photoLoad(q)), photoLoad('custom')]).then(draw).catch(() => {}); }
  const sub = (k) => {
    if (P.fail[k]) return 'Fikk ikke lastet bildet · trykk for å prøve igjen';
    if (k === 'weather') { const sy = WX_NB[P.photo.weather?.symbol] ?? WX_NB[String(P.photo.weather?.symbol ?? '').split('_')[0]]; return `${PHOTO_SUB.weather}${sy ? ` · ${sy}` : ''}`; }
    return PHOTO_SUB[k];
  };
  // Forhåndsvisning av hver type som kort (med samme filtre som fotovinduet), og valgene under.
  const card = (k, n) => `<button class="p19-prev" role="radio" aria-checked="${kind === k}" data-pp="setphoto" data-k="${k}">
      <span class="p19-th">${bgLayers({ img: P.img[k], gradient: P.photo[k]?.gradient || FALLBACK[k], particles: null, papir: true, hint: P.photo[k]?.hint })}<span class="p19-ck">${kind === k ? '✓' : ''}</span></span>
      <span class="p19-n">${n}</span><small class="${P.fail[k] ? 'bad' : ''}">${esc(sub(k))}</small></button>`;
  return `<div class="p19-grid" role="radiogroup" aria-label="Bakgrunn">${PHOTOS.map(([k, n]) => card(k, n)).join('')}
    <label class="p19-prev own" aria-checked="${kind === 'custom'}"><span class="p19-th">${kind === 'custom' && P.img.custom ? bgLayers({ img: P.img.custom, papir: true }) : '<span class="p19-plus">+</span>'}<span class="p19-ck">${kind === 'custom' ? '✓' : ''}</span></span>
      <span class="p19-n">Eget bilde</span><small>${kind === 'custom' ? 'Valgt · trykk for å bytte' : 'Last opp fra Bilder eller Filer'}</small><input class="m-file" type="file" accept="image/jpeg,image/png,image/webp" data-ppfile></label></div>
    ${kind === 'cur' ? '' : bgControls(kind)}
    ${globalThis.P41?.creditLine?.(kind, P.img[kind], P.photo[kind]) ?? (P.photo[kind]?.credit && P.img[kind] ? `<div class="snote">Foto: ${P.photo[kind].creditUrl ? `<a href="${esc(P.photo[kind].creditUrl)}" target="_blank" rel="noopener">${esc(P.photo[kind].credit)}</a>` : esc(P.photo[kind].credit)}</div>` : '')}`; // prompt 41: «Foto: forfatter · lisens · Wikimedia Commons»
}

// Fanelinja: jevnt fordelte faner (aktiv fane har ikon og egen bredde). Hjem vises bare på Hjem; ellers går pila
// øverst til venstre hjem. Finans og Domener har egne faner. Fjerde fane er Domener eller Sporing (automatisk ut fra
// pakker på vei). Med flytende skann (standard) står «⌕ Søk» rett før Mer og skanneknappen flyter over linja; ellers
// ligger + i linja. På Fold (≥ 600 px) blir linja en loddrett skinne til venstre (CSS).
const SCAN_IC = 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 12h8';
export function paperNav(scr) {
  const ctx = ctxOf(scr), flyt = fabStyle() === 'float';
  let tabs, cur, plus;
  if (ctx === 'fin') {
    const fk = finKeys(), FTN = { oversikt: ['hjem', 'Oversikt', '◎'], liste: ['liste', 'Transaksjoner', '≡'], finn: ['finn', 'Finn', '⇄'], sok: ['sok', 'Søk', '⌕'], budsjett: ['budsjett', 'Budsjett', '◔'], kvitteringer: ['kv', 'Kvitteringer', '▢'], aksjer: ['aks', 'Aksjer', '↗'], abonnementer: ['fast', 'Faste betalinger', '↻'], kontoer: ['konto', 'Kontoer', '▤'], boliger: ['dir', 'Boliger', '⌂'], chat: ['chat', 'Chat', '✦'] };
    // Prompt 26: egne navn og ikoner fra «Rediger fanelinjen» (maks 5 faner + Mer).
    tabs = fk.map((k) => P26.finTab(k, FTN[k])).filter(Boolean);
    if (flyt && tabs.length < 4 && !tabs.some(([k]) => k === 'sok')) tabs.push(['sok', 'Glimt', '⌕']); // Glimt ligger ellers i Mer
    tabs.push(['fmer', 'Mer', '⋯']);
    cur = tabs.some(([k]) => k === scr) ? scr : 'fmer'; plus = scanCtx() === 'bol' ? ['Legg kvittering i boligen', 'bol'] : ['Legg til kvittering', 'fin'];
  } else if (ctx === 'dom') {
    // Prompt 32: egne faner (rekkefølge, navn, ikon) fra «Rediger fanelinjen» (hold inne på fanelinja).
    tabs = P32.secTabs('dom').map(([k, n, ic]) => [k === 'dom' ? 'dom' : `dom/${k}`, n, ic]);
    cur = ['pub', 'ytl', 'inf'].includes(m.sub) ? `dom/${m.sub}` : 'dom'; plus = ['Legg til domene', 'dom'];
  } else {
    // Hovedlinja kan redigeres: hold inne på linja, eller Innstillinger → Fanelinje (navn, ikon, rekkefølge, fjern).
    tabs = mainTabs(scr);
    cur = tabs.some(([k]) => k === scr) ? scr : 'mer';
    plus = scr === 'spor' ? ['Ny sending', 'spor'] : [scr === 'mat' ? 'Skann oppskrift' : 'Skann', scr === 'mat' ? 'mat' : 'main'];
  }
  // Abonnementer: Hjem, Innsikt og Historikk i fanelinja, og + som en rød sirkel.
  if (scr === 'sub') {
    return `<div class="pp-navbg" aria-hidden="true"></div><nav class="pp-nav sb-nav" data-ctx="sub" aria-label="Abonnementer (hold inne for å redigere)">${P32.secTabs('abo').map(([k, n, ic]) => `<button data-sb="tab" data-v="${k}" ${SB.tab === k ? 'aria-current="page"' : ''}><i>${ic}</i><span>${n}</span></button>`).join('')}
      <button class="pp-scan sb-red${SB.sheet ? ' on' : ''}" data-sb="sheet" aria-label="${SB.sheet ? 'Lukk' : 'Legg til abonnement'}" aria-expanded="${SB.sheet}">${SB.sheet ? '×' : '+'}</button></nav>`;
  }
  // Familie (prompt 21): Kart, Soner og Helse i fanelinja, pluss Mer (som Abonnementer). Knappene øverst er skjult.
  if (scr === 'fam') {
    return `<div class="pp-navbg" aria-hidden="true"></div><nav class="pp-nav p21-fnav" data-ctx="fam" aria-label="Familie (hold inne for å redigere)">${P32.secTabs('kart').map(([k, n, ic]) => `<a href="#/fam" data-p17="ftab" data-k="${k}" role="tab" aria-selected="${FT.tab === k}" ${FT.tab === k ? 'aria-current="page"' : ''}><i>${FAM_IC46[`${k}${ic}`] ?? ic}</i><span>${n}</span></a>`).join('')}</nav>`;
  }
  if (ctx === 'dom') plus = ['Legg til domene', 'dom'];
  const fabIc = plus[1] === 'spor' || plus[1] === 'dom' ? 'M12 5v14M5 12h14' : SCAN_IC;
  // Aksjer har ingen skanneknapp (prompt 23).
  const noPlus = scr === 'aks' || (scr === 'hl' && globalThis.P41?.scanHome?.() === false); // prompt 41: Skanneknapp på Hjem av
  // Prompt 38: Domener har ingen Skann/+ – den runde knappen er Glimt (fylt ✦) med oppsummering av domenene.
  const domG = ctx === 'dom' && m.sub !== 'admin';
  const gBtn = (cls) => `<button type="button" class="${cls} p38-domg" data-p38="domg" aria-label="Glimt · oppsummering av domenene" title="Glimt · oppsummering av domenene"><svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.3 6.4 6.7.6-5.1 4.4 1.6 6.6L12 17l-5.5 3.5 1.6-6.6L3 9.5l6.7-.6z" fill="currentColor"/></svg></button>`;
  const fab = domG ? (flyt ? gBtn('pp-fab') : '') : flyt && !noPlus ? `<button class="pp-fab${P.press ? ' down' : ''}" data-ppplus="${plus[1]}" aria-label="${plus[0]}${plus[1] === 'spor' || plus[1] === 'dom' ? '' : ' (trykk for kamera, hold inne for valg)'}" title="${esc(plus[0])}"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${fabIc}"/></svg></button>` : '';
  return `<div class="pp-navbg" aria-hidden="true"></div><nav class="pp-nav${flyt ? ' flyt' : ''}" data-ctx="${ctx}" aria-label="Faner${ctx === 'main' || ctx === 'dom' ? ' (hold inne for å redigere)' : ''}">${tabs.map(([k, n, ic]) => `<a href="#/${k}" data-tab="${k}" ${cur === k ? 'aria-current="page"' : ''}><i>${ic}</i><span>${ctx === 'fin' ? String(n).replace('Transaksjoner', 'Trans\u00adaksjoner') : n}</span></a>`).join('')}
    ${domG && !flyt ? gBtn('pp-scan') : flyt || noPlus ? '' : `<button class="pp-scan${P.press ? ' down' : ''}" data-ppplus="${plus[1]}" aria-label="${plus[0]} (trykk for kamera, hold inne for valg)" title="Trykk for kamera · hold inne for valg">+</button>`}</nav>${fab}
    <input class="m-file" id="pp-cam" type="file" accept="image/*" capture="environment" data-ppquick="${['spor', 'dom', 'main'].includes(plus[1]) ? 'fin' : plus[1]}">
    ${P.hint ? `<div class="pp-hint" role="status">${esc(P.hint)}</div>` : ''}`;
}

/* Arket for +: kamera og filer med kø (Finans), skann (hoved) eller oppskrift (Mat). */
export function paperScanSheet() {
  if (!P.scan) return '';
  const ctx = ctxOf(m.screen), mat = m.screen === 'mat';
  const jobs = P.qShow ? (m.jobs ?? []).filter((j) => ACTIVE_JOBS.includes(j.status) || j.status === 'needs_review').slice(0, 5) : [];
  const q = jobs.map((j) => { const run = ACTIVE_JOBS.includes(j.status), pct = run ? Math.max(5, Math.min(99, j.progress ?? 30)) : 100;
    return `<div class="pp-q"><div class="pp-row"><span class="m-ell">${esc(j.merchant || j.name || 'Kvittering')}</span><span class="${run ? 'pp-lab-c' : 'pp-pos'}">${run ? `✦ Leser … ${pct} %` : '✓ Klar til bekreftelse'}</span></div><span class="pp-bar"><i style="width:${pct}%;background:${run ? 'var(--pp-lab)' : 'var(--pp-pos)'}"></i></span></div>`; }).join('');
  // Hold inne på skanneknappen: Kvittering, Oppskrift, Bilder og Fil. I en bolig havner kvitteringen i boligen.
  const bol = scanCtx() === 'bol', qc = bol ? 'bol' : 'fin', bolN = bol ? (bolTitle()?.[0] ?? 'boligen') : '';
  const title = mat ? 'Skann oppskrift' : bol ? `Legg i ${bolN}` : ctx === 'fin' ? 'Legg til kvittering' : 'Skann';
  const sub = bol ? `Kvitteringen legges i ${bolN} med status «til gjennomgang». ✦ AI fyller inn beløp og kategori.` : ctx === 'fin' ? 'Ta bilde, velg filer eller del fra e-post. ✦ Glimt leser lokalt i bakgrunnen og kobler mot transaksjonen.' : mat ? 'Bilde eller PDF av en oppskrift. ✦ AI trekker ut ingredienser og steg.' : 'Kvittering, oppskrift, bilder eller fil. ✦ Glimt leser lokalt i bakgrunnen.';
  const IMG = 'application/pdf,image/jpeg,image/png,image/heic,image/heif,.heic,.heif';
  const opt = (n, s2, attr, ink = false) => `<label class="pp-btn p17-opt${ink ? ' ink' : ''}"><span><b>${n}</b><small>${s2}</small></span><input class="m-file" type="file" ${attr}></label>`;
  return `<div class="sheet-bg" data-pp="scanx"></div><div class="pp-sheet" role="dialog" aria-label="${esc(title)}"><span class="pp-grab"></span>
    <div class="pp-sh">${esc(title)}</div><div class="pp-mut">${esc(sub)}</div>${q}
    ${mat ? opt('Oppskrift', 'Kamera', 'accept="image/*" capture="environment" data-ppscanrec', true) : opt('Kvittering', 'Kamera', `accept="image/*" capture="environment" data-ppquick="${qc}"`, true)}
    ${mat || bol ? '' : opt('Oppskrift', 'Bilde eller PDF til Mat', 'multiple accept="image/*,application/pdf" data-ppscanrec')}
    ${opt('Bilder', 'Fra biblioteket', `multiple accept="image/*" ${mat ? 'data-ppscanrec' : `data-ppquick="${qc}"`}`)}
    ${opt('Fil', 'PDF eller bilde fra Filer', `multiple accept="${mat ? 'image/*,application/pdf' : IMG}" ${mat ? 'data-ppscanrec' : `data-ppquick="${qc}"`}`)}
    <button class="pp-btn ghost" data-pp="scanx">${q ? 'Lukk' : 'Avbryt'}</button></div>`;
}

/* +-knappen: trykk = valgarket, hold inne 450 ms = filvelgeren direkte (med haptisk tikk og en kort hint-boble).
   Filvelgeren åpnes når fingeren slippes, fordi nettleseren bare tillater det i en brukerhandling. */
let plusT = null, plusLong = false, plusEl = null;
export function paperDown(e) {
  const x = e.target.closest?.('[data-ppplus]');
  if (!x) return false;
  plusEl = x; plusLong = false; P.press = true; x.classList.add('down');
  clearTimeout(plusT);
  if (['spor', 'dom'].includes(x.dataset.ppplus)) return true; // Ny sending og Legg til domene har ikke hold inne
  plusT = setTimeout(() => { plusLong = true; haptic('tap'); navigator.vibrate?.(12); P.scan = true; P.scanAt = Date.now(); P.qShow = (m.jobs ?? []).some((j) => ACTIVE_JOBS.includes(j.status)); draw(); }, 450);
  return true;
}
const showHint = () => { const n = document.querySelector('.pp-hint') ?? Object.assign(document.createElement('div'), { className: 'pp-hint' }); n.textContent = P.hint; n.setAttribute('role', 'status'); if (!n.isConnected) document.querySelector('.m.papir')?.appendChild(n); };
export function paperUp(e) {
  if (!plusEl) return false;
  clearTimeout(plusT); P.press = false; plusEl.classList.remove('down');
  const over = e.type === 'pointerup' && plusEl.contains(document.elementFromPoint(e.clientX, e.clientY));
  plusEl = null;
  if (plusLong) plusLong = 'used'; // holdt inne: arket med valg er allerede åpent
  void over;
  return true;
}
export function paperMove(e) { if (plusEl && !plusLong && (Math.abs(e.movementX) > 6 || Math.abs(e.movementY) > 6)) { clearTimeout(plusT); } return false; }

/* Prompt 46 (claude-code-familie-ikoner-soner-helse.md): SVG-ikoner for Soner (nål i sone-ring) og Helse (hjerte med puls)
   i stedet for «◌» og «♡» – bare når brukeren ikke har valgt et eget ikon for fanen. */
const famSvg = (d) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const FAM_IC46 = { 'soner◌': famSvg('M12 15s-3.5-3-3.5-6a3.5 3.5 0 0 1 7 0c0 3-3.5 6-3.5 6zM12 9h.01M5.5 14.2C3.9 14.9 3 15.9 3 17c0 2.2 4 4 9 4s9-1.8 9-4c0-1.1-.9-2.1-2.5-2.8'), 'helse♡': famSvg('M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10zM7.5 12.5h2.4l1.3-2.6 1.8 5 1.3-2.4h2.2') };

/* ---------- Papir-forsiden (Hjem) ---------- */

const lab = (t, r = '') => `<div class="pp-sec"><span>${esc(t)}</span>${r ? `<span>${r}</span>` : ''}</div>`;
const timeOf = (iso) => { if (!iso) return ''; const d = new Date(iso); if (Number.isNaN(+d)) return ''; return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }); };
const srcIni = (s) => { const t = String(s ?? '').trim(); return /^[A-ZÆØÅ0-9]{2,4}$/.test(t) ? t : t.slice(0, 3).toUpperCase(); };

/** Prompt 41: kortene på Hjem som objekt (Fold 1c velger kort per fane). */
export function homeBlocks() {
  const H = hlData(), w = H?.weather;
  const pk = active(TR.data?.items ?? []).sort((a, b) => (a.status === 'ready_for_pickup' ? -1 : 0) - (b.status === 'ready_for_pickup' ? -1 : 0));
  const p0 = pk[0];
  const pkg = p0 ? `<a class="pp-card pp-pkg" href="#/spor">${pkgLogo(p0, 52)}<span class="m-grow" style="min-width:0"><span class="pp-lab">${p0.status === 'ready_for_pickup' ? 'HENT I DAG' : 'PÅ VEI'}</span><b class="pp-serif m-ell" style="display:block">${esc(pkgTitle(p0))}</b><span class="pp-mut m-ell">${esc(p0.pickupPoint || p0.statusText || carName(p0.carrier))}${p0.eta ? ` · ${esc(/^\d{4}-\d\d-\d\d/.test(p0.eta) ? (p0.status === 'ready_for_pickup' ? 'innen ' : '') + new Date(p0.eta.slice(0, 10) + 'T12:00').toLocaleDateString('nb-NO', { day: 'numeric', month: 'numeric' }) : p0.eta)}` : ''}</span></span>${pkgMore(p0, pk.length) ? `<span class="pp-mut p21-more">${pkgMore(p0, pk.length)}</span>` : ''}</a>` : '';
  // Brukerens egne stopp (Entur, prompt 16) går foran stoppene fra Homelab-oppsettet. Et trykk åpner Avganger.
  const src = H?.stops?.length ? H.stops.map((x) => ({ from: x.name, departures: x.departures })) : H?.ruter ?? [];
  const trips = src.flatMap((x) => (x.departures ?? []).slice(0, 2).map((d) => ({ ...d, min: d.min ?? d.minutes, to: d.to ?? x.to, from: x.from }))).sort((a, b) => (a.min ?? 99) - (b.min ?? 99)).slice(0, 3);
  const ruter = trips.length ? `<a class="pp-card pp-ruter" href="#/avg"><div class="pp-row"><span class="pp-lab">AVGANGER${src[0]?.from ? ` · ${esc(src[0].from.toUpperCase())}` : ''}</span><span class="pp-mut">sanntid ›</span></div>
      ${trips.map((d) => `<div class="pp-dep"><span class="pp-line" style="background:${esc(lineBg(d))};color:${esc(lineFg(d))}">${esc(d.line)}</span><span class="m-grow m-ell">${esc(d.to ?? '')}</span><b class="pp-serif">${d.min != null ? (d.min <= 0 ? 'nå' : d.min) : ''}</b><span class="pp-mut pp-min">${d.min > 0 ? 'min' : ''}</span></div>`).join('')}</a>` : '';
  const s = S.summary, rv = (s?.review ?? []).filter((r) => r.status === 'needs_review').length, mt = matToday();
  const dm = hlDom(), dom = dm ? { visitors: dm.visitors, total: dm.n, down: dm.up === false ? 1 : 0 } : null;
  const minis = [
    ['FINANS', s ? neg0(s.left) /* prompt 85: over budsjett sto som et positivt beløp «igjen å bruke» */ : '–', rv ? `${rv} kvittering${rv > 1 ? 'er' : ''}` : 'igjen å bruke', rv ? 'lab' : 'mut', '#/hjem', '20px'],
    ['MAT', mt?.name || 'Ingen rett', mt?.cook ? `${mt.cook} lager` : '', 'mut', '#/mat', '16px'],
    fourth() === 'spor' && domOk() ? ['DOMENER', dom?.visitors != null ? n0(dom.visitors) : dom?.total != null ? String(dom.total) : '–', dom ? (dom.down ? `${dom.down} nede` : 'alle oppe') : '', dom?.down ? 'lab' : 'pos', '#/dom', '20px']
      : ['SPORING', String(onWay() || active(TR.data?.items ?? []).length || 0), onWay() ? 'på vei' : 'ingen på vei', onWay() ? 'lab' : 'mut', '#/spor', '20px'],
  ];
  // Hold inne et kort for å flytte eller skjule det (Søk, Pakker, Avganger, Snarveier, Siste nytt).
  // Prompt 24: Pakker vises alltid, også uten aktive pakker.
  const pkgEmpty = `<a class="pp-card pp-pkg p24-nopkg" href="#/spor"><span class="m-grow" style="min-width:0"><span class="pp-lab">PAKKER</span><b class="pp-serif m-ell" style="display:block">Ingen aktive pakker</b><span class="pp-mut m-ell">Legg til et sporingsnummer ›</span></span></a>`;
  // Prompt 37: «Vis bare når det er pakker» (standard på) og 1–3 pakker (papir_wopt.h2). Skjult uten pakker utenfor redigering.
  P37B.H2.pk = pk.length;
  const pkRows = pk.slice(1, 3).map((p) => `<a class="p37-h2r" href="#/spor">${pkgLogo(p, 30)}<span class="m-grow" style="min-width:0"><b class="m-ell">${esc(pkgTitle(p))}</b><span class="pp-mut m-ell">${esc(p.pickupPoint || p.statusText || carName(p.carrier))}</span></span></a>`);
  const pkgCard = P37B.h2Widget(pkg, pkgEmpty, pk.length, pkRows, edOn('hl'));
  const B = {
    h1: P29.searchCard(), // Prompt 29: søkemotor-valg (System-AI / Google / DuckDuckGo) og timer som gjenkjennes
    h2: pkgCard, h3: P27.ruterCard(ruter),
    h4: `<div class="pp-minis">${minis.map(([k, v, sub, c, href, fs]) => `<a class="pp-card pp-mini" href="${href}"><span class="pp-lab mut">${k}</span><b class="pp-serif m-ell" style="font-size:${fs}">${esc(v)}</b><span class="${c === 'lab' ? 'pp-lab-c' : `pp-${c}`}" style="font-size:11px">${esc(sub)}</span></a>`).join('')}</div>`,
    h5: newsCard(H?.news),
    // Nye kort (prompt 17): Posisjon (familien), Bolig (budsjett, gjennomgang og neste faste utgift) og Huskeliste.
    h6: posCard(), h7: bolWidget(), h8: P37.todoWidget(), h9: BDM.bdWidget(), h10: KAL.kalWidget(), h11: P32.trialsWidget(edOn('hl')), // prompt 46: skjult uten aktive prøveperioder // Prompt 32: Prøveperioder
    h12: P36.briefCard(P35.briefCard(), edOn('hl')), h13: P37B.bibleHome(edOn('hl')), h14: globalThis.P40?.hjemlysHome?.(edOn('hl')) ?? '', // Prompt 40: Vel fremme // Prompt 37: Dagens bibelvers (bare med modulen) // Prompt 34/35/36: sveip mot høyre skjuler kortet til neste brief: Glimt-brief øverst med vertsfiguren
    h15: globalThis.P41?.tripHome?.(edOn('hl')) ?? '', // Prompt 41: Min reise · forlot skolen (bare når relevant)
    h16: globalThis.P43?.mediaHome?.(edOn('hl')) ?? '', // Prompt 43: Media · lastes ned og kommer (h12 er Glimt-brief)
  };
  // Prompt 41: «I stedet» skjuler Avganger mens reisen er aktiv.
  if (B.h15 && globalThis.P41?.tripInstead?.()) B.h3 = '';
  return B;
}
export function paperHome() {
  const B = homeBlocks();
  return `<div class="pp-home">${P30.updBanner('home')}${globalThis.P41?.maiHome?.() ?? ''}${edBlocks('hl', B, { full: ['h12', 'h13', 'h1', 'h4', 'h5', 'h15'] })}</div>`;
}
// Ruters egne linjefarger (fra Entur via serveren), med Ruters standardfarger per transportmiddel som reserve.
const RUTER = { metro: '#EC700C', tram: '#0B91EF', bus: '#E60000', regionbus: '#75A300', water: '#682C88', ferry: '#682C88', rail: '#003087', train: '#003087' };
const lineBgRaw = (d) => d.color || RUTER[d.mode] || (/^\d$/.test(String(d.line)) ? RUTER.metro : /^1[1-9]$/.test(String(d.line)) ? RUTER.tram : /^\d{2,3}[A-Z]?$/.test(String(d.line)) ? RUTER.bus : RUTER.metro);
// Prompt 28: tekstfarge på linjemerket etter luminans (L > 0,4 → mørk tekst, ellers hvit).
const relLum = (hex) => { const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(hex ?? '').trim()); if (!m) return 0; let h = m[1]; if (h.length === 3) h = [...h].map((c) => c + c).join(''); const f = (i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(0) + 0.7152 * f(2) + 0.0722 * f(4); };
// Prompt 51 (A11Y51): hvit tekst på linjemerket skal ha minst 4,5:1 – mørkner Ruter-fargen (samme fargetone) til kravet er nådd.
export const lineBg = (d) => {
  const c = lineBgRaw(d);
  if (relLum(c) > 0.4 || !/^#?[0-9a-f]{6}$/i.test(String(c ?? '').trim())) return c;
  let h = String(c).trim().replace('#', ''), rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const hex = (a) => '#' + a.map((v) => v.toString(16).padStart(2, '0')).join('');
  for (let i = 0; i < 20 && 1.05 / (relLum(hex(rgb)) + 0.05) < 4.55; i++) rgb = rgb.map((v) => Math.round(v * 0.93));
  return hex(rgb);
};
export const lineFg = (d) => (relLum(lineBg(d)) > 0.4 ? '#1b1a17' : '#ffffff');

function newsCard(list) {
  const items = (list ?? P.news?.items ?? []).slice(0, 5);
  const srcs = [...new Set(items.map((x) => x.feed))].slice(0, 3).join(' · ');
  return `<div class="pp-card pp-news"><div class="pp-row pp-rule"><span class="pp-lab">SISTE NYTT</span><span class="pp-mut">${esc(srcs)}</span></div>
    <div class="pp-nlist">${items.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener"><span class="pp-lab">${esc(srcIni(x.feed))}</span><span class="m-grow pp-serif m-ell">${esc(x.title)}</span><span class="pp-mut">${esc(timeOf(x.published))}</span></a>`).join('') || `<div class="pp-mut" style="padding:10px 0">${list === undefined && !P.news ? 'Henter nyheter …' : 'Ingen nyheter ennå. Legg til kilder i nyhetsleseren.'}</div>`}</div>
    <div class="pp-center"><a class="pp-btn ink sm" href="#/nyheter">Åpne nyhetsleser ›</a></div></div>`;
}

/* ---------- Finans-oversikt i Papir ---------- */

export function paperFin() {
  const s = S.summary;
  if (!s) return '<div class="m-spin"></div>';
  const bal = (S.boot?.accounts ?? []).reduce((a, x) => a + (x.balance ?? 0), 0);
  const bud = (s.budgets ?? []).filter((b) => b.budget).sort((a, b) => b.used / b.budget - a.used / a.budget).slice(0, 5);
  const month = new Date(s.month + '-15').toLocaleDateString('nb-NO', { month: 'long' }).toUpperCase();
  const tx = (FX.recent ?? s.recent ?? []).slice(0, 15);
  // Kortene kan flyttes og skjules med hold inne: Saldo, Kvitteringer (f2), Siste transaksjoner (de 15 siste) og Budsjett.
  return edBlocks('hjem', {
    f1: salCard43(s, bal),
    f2: rcBanner(),
    f3: `${lab(`SISTE TRANSAKSJONER · ${tx.length}`, '<a href="#/liste">Vis alle ›</a>')}
      <div class="pp-rows">${tx.map((t) => `<button class="pp-tx" data-tx="${t.id}">${ppTi(t, ini(t.merchant || t.description), t.color)}<span class="m-grow" style="min-width:0"><b class="m-ell">${esc(t.merchant || t.description)}</b><span class="pp-mut">${esc(t.category ?? '')} · ${esc(t.date === today() ? 'I dag' : t.date?.slice(8, 10) + '.' + t.date?.slice(5, 7))}</span></span><span class="pp-serif ${t.amount > 0 ? 'pp-pos' : ''}">${t.amount < 0 ? '−' : '+'}${n0(t.amount)}</span></button>`).join('') || '<div class="pp-mut">Ingen transaksjoner ennå.</div>'}</div>`,
    f4: bud.length ? `${lab(`BUDSJETT · ${month}`, `${n0(s.budgetUsed)} av ${n0(s.budgetTotal)}`)}<div class="pp-rows">${bud.map((b) => { const p = Math.round((b.used / b.budget) * 100); return `<a class="pp-bud" href="#/budsjett"><span>${esc(b.category)}</span><span class="pp-bar"><i style="width:${Math.min(100, p)}%;background:${p > 90 ? 'var(--pp-lab)' : 'var(--pp-ink)'}"></i></span><span class="pp-mut">${p} %</span></a>`; }).join('')}</div>` : '',
  });
}

/** Prompt 43 (claude-code-finans-saldokort.md, fasit 4b i Papir-farger): bare saldo og «Brukt i <måned>» med månedsring.
 *  Hele kortet åpner Kontoer. Skjulte beløp: første trykk viser dem. */
function salCard43(s, bal) {
  const now = new Date(), mon = s.month ?? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const cur = mon === `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [yy, mm] = mon.split('-').map(Number), dim = s.daysInMonth ?? new Date(yy, mm, 0).getDate();
  const day = Math.min(dim, s.day ?? (cur ? now.getDate() : dim)), pc = Math.round((day / dim) * 100);
  const spent = Math.abs(Number(s.spentMonth ?? s.ut ?? s.budgetUsed ?? 0));
  const mn = new Date(yy, mm - 1, 15).toLocaleDateString('nb-NO', { month: 'long' });
  const hid = pref('hideAmt') && !m.reveal, amt = (v) => (hid ? '••••' : `${v < 0 ? '−' : ''}${n0(Math.abs(v))}`);
  const tag = hid ? 'div' : 'a';
  // Prompt 52 (claude-code-saldokort-utseende.md): utseende std | glass | kvitt | farge (papir_salsty, synkes som layout salSty).
  // Hold inne 0,5 s → arket «Utseende på saldokortet» (mobile-saldokort.js). data-p52sal: holdet starter ikke wiggle og åpner ikke Kontoer.
  let sty = 'std'; try { sty = localStorage.getItem('papir_salsty') || 'std'; } catch {}
  if (!['std', 'glass', 'kvitt', 'farge'].includes(sty)) sty = 'std';
  const ring = sty === 'glass' ? `conic-gradient(#f08a76 0 ${pc}%, rgba(255,255,255,.25) ${pc}% 100%)` : sty === 'farge' ? `conic-gradient(var(--pp-on,#fff) 0 ${pc}%, color-mix(in srgb,var(--pp-on,#fff) 30%,transparent) ${pc}% 100%)` : `conic-gradient(var(--pp-lab) 0 ${pc}%, color-mix(in srgb,var(--pp-line) 80%,transparent) ${pc}% 100%)`;
  const head = `<span class="p43-salh"><span class="pp-lab">SALDO · ALLE KONTOER</span><span class="p43-salgo" aria-hidden="true">›</span></span>
    <b class="p43-salv">${amt(bal)} <span>kr</span></b>`;
  const mrow = `<span class="p43-salm"><span class="p43-ring" style="background:${ring}"><span>${day}.</span></span>
      <span class="m-grow"><span class="p43-salt">Brukt i ${esc(mn)} · dag ${day} av ${dim}</span><b>${amt(spent)} kr</b></span></span>`;
  const inner = sty === 'kvitt' ? `<span class="p52-salt">${head}</span><span class="p52-perf" aria-hidden="true"></span>${mrow}`
    : sty === 'farge' ? `<span class="p52-salt">${head}</span>${mrow}` : `${head}${mrow}`;
  return `<${tag} class="pp-card p43-sal p52-sal ${sty}" data-p52sal ${hid ? 'role="button" tabindex="0" data-mact="reveal" aria-label="Saldo alle kontoer (trykk for å vise beløp, hold inne for å velge utseende)"' : 'href="#/konto" aria-label="Saldo alle kontoer – åpne Kontoer. Hold inne for å velge utseende"'}>
    ${inner}</${tag}>`;
}

/* ---------- Mer ---------- */

export function paperMer() {
  // Prompt 24 (claude-code-mer-lik.md): ett kort, rekkefølge og tekster som i designet. Det som allerede ligger i
  // fanelinja tas ut. I profilene Finans + Boliger og Boliger-profil står Hjem øverst.
  const n = onWay(), inBar = new Set(mainTabs('mer').map(([k]) => k)); // inBar: bare for valget Sporing/Domener under
  const mod = inBar.has('spor') ? (domOk() ? ['dom', 'Domener', 'Trafikk, besøk og oppetid'] : null) : ['spor', 'Sporing', n ? `${n} pakke${n === 1 ? '' : 'r'} på vei` : 'Pakker og sendinger'];
  const rows = [...(P24.profRoot() ? [['hl', 'Oversikt', 'Pakker, avganger og widgets']] : []), ['brief', 'Brief', P36.briefMerSub()], ...(P37B.bibleOn() ? [['bibel', 'Bibel', 'Dagens vers, rekke og leseplan']] : []), // prompt 37: bare med bibelvers-modulen // prompt 36: Now Brief øverst i Mer
     ...(mod ? [mod] : []), ['kal', 'Kalender', 'Timeplan, prøver og frister'], ['bd', 'Bursdager', 'Hvem har bursdag snart'], ['huske', 'Gjøremål', 'To-do for hele familien'], ['fam', 'Familie og kart', 'Posisjon, soner og helse'], ['tkart', 'Kart', 'Holdeplasser, sanntid og soner'] /* prompt 46 */,
    ['chat', 'Chat', 'Ollama, Gemini og Groq · historikk'], ['media', 'Media', 'Sonarr, Radarr og nedlastinger'], ['hjem', 'Økonomi', 'Oversikt, transaksjoner, Finn og mer'], ['sub', 'Faste betalinger', 'Abonnementer, faste utgifter og planlagte trekk'], ['nyheter', 'Nyheter', 'RSS med AI-sammendrag'], ['studie', 'Studie', 'Vitnemål, karakterer og snitt med Glimt'], ['avspilling', 'Avspilling', 'Plex og Jellyfin · spilles nå og historikk'] /* prompt 44 */, ['set', 'Innstillinger', 'Tema, bakgrunn og konto']]
    ; // prompt 40 (claude-code-fanelinje-alle-sider.md): faner i fanelinja vises fortsatt i Mer
  // Prompt 25: ikon til venstre (40-boks med strekikon i fargene fra ikonpaletten).
  // Prompt 28: hold inne for å flytte og skjule (lagres per konto), Subscription OS etter Finans.
  return globalThis.P44?.merNew ? globalThis.P44.merNew(rows) : P28.merView(rows); // prompt 44: Mer ny (mobile-mer-og-gjoremal.js)
}

/* ---------- Media (Plex og Jellyfin) ---------- */

export async function mediaLoad() {
  const [now, hist] = await Promise.all([hlApi('/media/now').catch(() => null), hlApi('/media/history').catch(() => null)]);
  P.media = { now: now?.items ?? (Array.isArray(now) ? now : []), hist: hist?.items ?? (Array.isArray(hist) ? hist : []), configured: now?.configured ?? hist?.configured ?? true };
}
const ago = (iso) => { if (!iso) return ''; const s = (Date.now() - new Date(iso)) / 1000; return s < 3600 ? `${Math.max(1, Math.round(s / 60))} min` : s < 86400 ? `${Math.round(s / 3600)} t` : `${Math.round(s / 86400)} d`; };
export function mediaView() {
  const M = P.media;
  if (!M) return '<div class="m-spin"></div>';
  if (!M.configured && !M.now.length && !M.hist.length) return '<div class="pp-card pp-col"><b>Ikke satt opp</b><span class="pp-mut">Koble til din egen Plex eller Jellyfin.</span><a class="pp-btn ink" href="#/set/integ/plex" style="align-self:flex-start">Sett opp under Integrasjoner</a></div>';
  const now = M.now;
  return `<div class="pp-card pp-saldo"><span class="pp-lab">SPILLES NÅ</span><b class="pp-serif pp-huge" style="font-size:40px">${now.length ? `${now.length} ${now.length === 1 ? 'strøm' : 'strømmer'}` : 'Ingenting'}</b>
      <span class="pp-mut">${esc(now.map((x) => `${x.user || 'Ukjent'} · ${x.title}`).join(' · ') || 'Ingen spiller noe akkurat nå')}</span></div>
    ${lab('HISTORIKK')}
    <div class="pp-rows">${M.hist.slice(0, 20).map((x) => `<a class="pp-hist" href="${esc(x.url ?? '#')}" target="_blank" rel="noopener">${x.poster ? `<span class="pp-post" style="background-image:url('${esc(x.poster)}')"></span>` : '<span class="pp-post"></span>'}<span class="m-grow"><b class="m-ell">${esc(x.show || x.title)}${x.kind === 'episode' && x.season != null ? ` · S${x.season}E${x.episode}` : ''}</b><span class="pp-mut m-ell">${esc(x.kind === 'episode' ? x.title : '')}${x.user ? `${x.kind === 'episode' ? ' · ' : ''}<em class="pp-user">${esc(x.user)}</em>` : ''}</span></span><span class="pp-mut">${esc(ago(x.playedAt))}</span></a>`).join('') || '<div class="pp-mut">Ingen historikk ennå.</div>'}</div>`;
}

/* ---------- Nyhetsleser (Nyhetsleser.dc.html, mobil) ---------- */

const CATS = [['siste', 'Siste'], ['norge', 'Norge'], ['verden', 'Verden'], ['okonomi', 'Økonomi'], ['sport', 'Sport'], ['teknologi', 'Teknologi'], ['kultur', 'Kultur']];
const FCOL = ['#c8102e', '#d7263d', '#1a5a8a', '#2a3440', '#e05a2a', '#2f7a4f', '#5b4a8a'];
export async function newsLoad() {
  try { P.news = await hlApi(`/rss?cat=${P.cat}&limit=40`); P.newsErr = ''; }
  catch (e) { P.newsErr = e.status === 404 ? 'Nyheter krever en nyere server.' : e.message; P.news ??= null; }
}
export function newsView() {
  P23.setNewsState(P);
  const N = P.news, items = N?.items ?? [], feeds = N?.feeds ?? [], st = N?.settings ?? { aiSummary: true, aiCategorize: true };
  const cats = N?.categories?.length ? N.categories.map((c) => [c.id, c.name]) : CATS;
  const upd = N?.updatedAt ? new Date(N.updatedAt).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' }) : '';
  const lead = st.aiSummary && N?.digest?.text ? N.digest.text : items[0]?.title ?? '';
  const catName = (id) => cats.find(([k]) => k === id)?.[1] ?? id ?? '';
  return `<div class="pp-reader">
    <div class="pp-rhead"><a class="p30-sb p30-back" href="#/${m.sub === 'hl' ? 'hl' : 'mer'}" data-pp="newsback"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>Tilbake</a><div class="m-grow"><div class="pp-lab">NYHETSLESER · ${feeds.length} KILDER${upd ? ` · OPPDATERT ${upd}` : ''}</div><div class="pp-serif pp-rtitle">Siste nytt</div></div>
      ${globalThis.P46?.newsMenu ? globalThis.P46.newsMenu() /* prompt 46: «…» → Nyhetsinnstillinger (Innstillinger → Nyheter) */ : `<button class="pp-gear" data-pp="newsset" aria-label="Kilder og AI"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4"/></svg></button>`}</div>
    ${P23.newsTabs(P, cats)}
    ${P.newsErr ? `<div class="pp-card pp-mut">${esc(P.newsErr)}</div>` : !N ? '<div class="m-spin"></div>' : `
    ${globalThis.P46?.newsCatDigest?.(P, cats) ?? ''}${(globalThis.P46?.newsCatDigestOn?.(P) ? '' : lead) ? `<button type="button" class="pp-lead p40-nlead" data-p40="ngl"><span class="pp-lab">✦ GLIMT · SAMMENDRAG</span><p>${esc(lead)}</p><span class="p40-nmore">Les hele sammendraget med kilder og bilder ›</span></button>` : '' /* prompt 40: åpner Glimt-siden */}
    <div class="pp-items p27-items">${items.map((x, i) => `<a href="${esc(x.url)}" target="_blank" rel="noopener" data-p27art="${i}"><span class="m-grow">${P.cat === 'siste' ? `<span class="pp-lab pp-cat">${esc(catName(x.category).toUpperCase())}</span>` : ''}<span class="pp-it">${esc(x.title)}</span><span class="pp-mut">${esc(x.feed)} · ${esc(timeOf(x.published))}${x.ai || x.aiCategory ? ' · ✦ AI' : ''}</span></span>${P27.newsThumb(x, i)}</a>`).join('') || '<div class="pp-mut" style="padding:20px 0">Ingen saker i denne kategorien.</div>'}</div>`}
    ${P.set ? newsSheet(feeds, st, cats) : ''}${P.set ? P23.iconPicker(P) : ''}
  </div>${P27.articleView(items, catName)}`;
}
function newsSheet(feeds, st, cats) {
  return `<div class="sheet-bg" data-pp="newssetx"></div><div class="pp-sheet tall" role="dialog" aria-label="Kilder og AI">
    <div class="pp-row"><div><div class="pp-lab">NYHETSLESER</div><div class="pp-sh">Kilder og AI</div></div><button type="button" class="p30-sb p30-pri" data-pp="newssetx">Ferdig</button></div>
    ${newsSetInner(feeds, st, cats)}
  </div>`;
}
/** Prompt 46 (claude-code-nyheter-innstillinger-flytt.md): innholdet brukes nå av Innstillinger → Moduler → Nyheter (#/set/nyheter).
 *  Kategorien per kilde er en ekte nedtrekksmeny (claude-code-nyheter-kilder-favicon-dropdown.md), og nettstedets ikon
 *  vises i stedet for bokstavene når serveren har det (f.favicon / f.icon); feiler bildet, vises bokstavene. */
function newsSetInner(feeds, st, cats) {
  const tog = (k, n, s, on) => `<button class="pp-tog" data-pp="newstog" data-k="${k}" role="switch" aria-checked="${on}"><span class="m-grow"><b>${n}</b><span class="pp-mut">${s}</span></span><span class="pp-sw${on ? ' on' : ''}"><i></i></span></button>`;
  const X = globalThis.P46;
  const fav = (f, i) => { const u = f.favicon ?? f.icon ?? f.iconUrl ?? null, ini = esc(String(f.name).slice(0, 2).toUpperCase()), bg = esc(f.color || FCOL[i % FCOL.length]); return u && !f.favErr ? `<span class="pp-fi p46-fav"><img src="${esc(u)}" alt="" data-p45fb="${ini}" style="--fb:${bg}"></span>` : `<span class="pp-fi" style="background:${bg}">${ini}</span>`; };
  const opts = (f) => [['auto', st.aiCategorize !== false ? '✦ Auto' : 'Auto'], ...cats.filter(([k]) => k !== 'siste' && k !== 'fordeg')].map(([k, n]) => `<option value="${esc(k)}"${f.category === k ? ' selected' : ''}>${esc(n)}</option>`).join('');
  return `<div class="pp-card pp-tight">${tog('aiSummary', '✦ AI-sammendrag', 'Lager en kort ingress over de viktigste sakene øverst.', st.aiSummary !== false)}${tog('aiCategorize', '✦ AI-kategorisering', 'Setter kategori per sak når kilden står på Auto.', st.aiCategorize !== false)}${X?.newsTogExtra ? X.newsTogExtra(st, tog) : ''}</div>
    ${X?.newsCatSection ? X.newsCatSection(cats) : ''}
    ${P23.newsIconSection(P, cats)}
    <div class="pp-row"><span class="pp-lab">ADRESSER · ${feeds.length}</span><span class="pp-mut">Velg kategori per kilde</span></div>
    <div class="pp-card pp-tight">${feeds.map((f, i) => `<div class="pp-feed">${fav(f, i)}<span class="m-grow"><b class="m-ell">${esc(f.name)}</b><span class="pp-mono m-ell">${esc(f.url)}</span>${f.lastError ? `<span class="pp-lab" style="letter-spacing:0">${esc(f.lastError)}</span>` : ''}</span>
      <label class="pp-chip p46-csel"><select data-p46feedcat="${esc(f.id)}" aria-label="Kategori for ${esc(f.name)}">${opts(f)}</select><span aria-hidden="true">▾</span></label><button class="pp-x" data-pp="feeddel" data-id="${f.id}" aria-label="Fjern ${esc(f.name)}">×</button></div>`).join('') || '<div class="pp-mut" style="padding:12px">Ingen kilder.</div>'}</div>
    <form class="pp-col" data-ppform="feed"><input class="pp-in" name="url" value="${esc(P.nf)}" placeholder="https://www.nrk.no/toppsaker.rss" inputmode="url" autocomplete="off" aria-label="RSS- eller Atom-adresse"><button class="pp-btn lab" type="submit" ${P.busy ? 'disabled' : ''}>${P.busy ? 'Sjekker …' : '+ Legg til adresse'}</button><span class="pp-mut">${st.aiCategorize !== false ? '✦ AI finner navnet på kilden og foreslår kategori.' : 'Kategorien settes til Auto.'}</span></form>`;
}
/** Innstillinger → Moduler → Nyheter (prompt 46). */
export function newsSetBody() {
  const N = P.news, feeds = N?.feeds ?? [], st = N?.settings ?? { aiSummary: true, aiCategorize: true };
  const cats0 = N?.categories?.length ? N.categories.map((c) => [c.id, c.name]) : CATS;
  const cats = [...cats0, ...(N?.customCategories ?? []).filter((c) => !cats0.some(([k]) => k === c.id)).map((c) => [c.id, c.name])];
  if (P.newsErr && !N) return `<div class="pp-card pp-mut">${esc(P.newsErr)}</div>`;
  if (!N) return '<div class="m-spin"></div>';
  return `<div class="p46-nset">${newsSetInner(feeds, st, cats)}${P23.iconPicker(P)}<a class="opt-row p17-row p44-hlink" href="#/nyheter"><span class="m-grow p17-rt"><b>Åpne Nyheter</b><small>Siste nytt og Glimt-sammendrag</small></span><span class="p17-chev" aria-hidden="true">›</span></a></div>`;
}

/* ---------- Hendelser ---------- */

async function recipeUpload(files) {
  P.scan = false;
  for (const f of files) { const fd = new FormData(); fd.append('file', f, f.name || 'oppskrift.jpg'); const r = await fetch('/mat/api/recipes/scan', { method: 'POST', body: fd }).catch(() => null); if (!r?.ok) { flash(r?.status === 404 ? 'Serveren støtter ikke skanning av oppskrifter ennå' : 'Kunne ikke laste opp oppskriften'); draw(); return true; } }
  flash('Oppskriften leses i bakgrunnen'); if (location.hash !== '#/mat') location.hash = '#/mat'; else draw(); return true;
}
async function uploadPhoto(f) {
  const fd = new FormData(); fd.append('file', f, f.name || 'bilde.jpg');
  const r = await fetch('/api/me/photo-window', { method: 'POST', body: fd });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.error || (r.status === 404 ? 'Serveren støtter ikke eget bilde ennå' : `Feil ${r.status}`));
  P.photo.custom = { ...d, t: Date.now() };
}

export async function paperBind(e, t) {
  if (!paper() && m.screen !== 'nyheter') return false;
  if (e.type === 'change') {
    if (t.matches?.('[data-ppfile]')) {
      const f = t.files?.[0]; t.value = ''; if (!f) return true;
      try { await uploadPhoto(f); await probe('custom', true); saveDesign({ photo: 'custom', bgType: 'custom' }, false); P.open = false; flash('Bakgrunnen er lagret'); } catch (err) { flash(err.message); }
      draw(); return true;
    }
    if (t.matches?.('[data-ppquick]')) {
      const files = [...t.files]; t.value = ''; if (!files.length) return true;
      if (t.dataset.ppquick === 'mat') return recipeUpload(files);
      if (t.dataset.ppquick === 'bol') { P.scan = false; draw(); await homeUpload(files); return true; }
      P.scan = true; P.qShow = true; draw();
      await upload(files, { stay: true });
      draw(); return true;
    }
    if (t.matches?.('[data-ppscanrec]')) {
      const files = [...t.files]; t.value = ''; return recipeUpload(files);
    }
    return false;
  }
  // Sliderne for uskarphet og mørklegging: tall og fotovindu oppdateres mens man drar, lagres etter en kort pause.
  if (e.type === 'input' && t.matches?.('[data-bgr]')) {
    const key = t.dataset.bgr, v = +t.value;
    saveBg({ [key]: v });
    const lab = document.querySelector(`[data-bgv="${key}"]`); if (lab) lab.textContent = `${v} ${key === 'bgBlur' ? 'px' : '%'}`;
    clearTimeout(P.bgT); P.bgT = setTimeout(draw, 250);
    return true;
  }
  if (e.type === 'input') { if (t.closest?.('[data-ppform=feed]')) { P.nf = t.value; return true; } return false; }
  if (e.type === 'submit') {
    if (t.matches?.('[data-ppsearch]')) { e.preventDefault(); const q = t.q.value.trim(); if (q) { hlApi('/search/history', { method: 'POST', json: { q, engine: 'google', device: 'mobil' } }).catch(() => {}); location.href = /^\S+\.\S+$/.test(q) && !/\s/.test(q) ? (/^https?:/.test(q) ? q : 'https://' + q) : `https://www.google.com/search?q=${encodeURIComponent(q)}`; } return true; }
    if (t.matches?.('[data-ppform=feed]')) {
      e.preventDefault(); const v = String(new FormData(t).get('url') || '').trim(); if (!v) return true;
      P.busy = true; draw();
      try { await hlApi('/rss/feeds', { method: 'POST', json: { url: /^https?:/i.test(v) ? v : 'https://' + v } }); P.nf = ''; await newsLoad(); flash('Kilden er lagt til'); } catch (err) { flash(err.message); }
      P.busy = false; draw(); return true;
    }
    return false;
  }
  if (e.type !== 'click') return false;
  const plus = t.closest?.('[data-ppplus]');
  if (plus) {
    e.preventDefault();
    if (plusLong) { plusLong = false; return true; } // holdt inne: arket med valg er allerede åpent
    if (plus.dataset.ppplus === 'dom') { location.hash = '#/dom/admin'; return true; }
    if (plus.dataset.ppplus === 'spor') { openNewShip(); return true; }
    // Trykk: kameraet med en gang (i Mat som oppskrift, i en bolig rett inn i boligen).
    const cam = document.getElementById('pp-cam');
    if (cam) { if (plus.dataset.ppplus === 'mat') { cam.removeAttribute('data-ppquick'); cam.setAttribute('data-ppscanrec', ''); } cam.click(); return true; }
    P.scan = true; P.qShow = (m.jobs ?? []).some((j) => ACTIVE_JOBS.includes(j.status)); draw(); return true;
  }
  const x = t.closest?.('[data-pp]');
  if (!x) { if (P.open && !t.closest?.('.pp-menu')) { P.open = false; draw(); } return false; }
  if (x.tagName !== 'LABEL') e.preventDefault();
  const k = x.dataset.pp;
  if (k === 'photo') { P.open = !P.open; if (P.open) Promise.all(PHOTOS.map(([q]) => photoLoad(q))).then(draw); draw(); return true; }
  if (k === 'setphoto') { const kk = x.dataset.k, retry = P.fail[kk]; P.open = false; saveDesign({ photo: kk, bgType: kk }, false); draw(); await photoLoad(kk, retry); draw(); return true; }
  if (k === 'retry') { await photoLoad(photoKind(), true); draw(); return true; }
  if (k === 'bgplanet') { saveBg({ bgPlanet: x.dataset.v }); P.photo.planets = null; await photoLoad('planets', true); draw(); return true; }
  if (k === 'bgrot') { saveBg({ bgRotate: x.dataset.v }); draw(); return true; }
  if (k === 'bganim') { saveBg({ bgAnimate: !bgSet().animate }); draw(); return true; }
  if (k === 'scan') { P.scan = true; draw(); return true; }
  if (k === 'scanx') { if (Date.now() - (P.scanAt ?? 0) < 700) return true; P.scan = false; P.qShow = false; draw(); return true; } // fingeren som holdt inne, slippes over bakgrunnen
  if (k === 'newsback') { history.length > 1 ? history.back() : (location.hash = '#/mer'); return true; }
  if (k === 'newsset') { P.set = true; draw(); return true; }
  if (k === 'newssetx') { P.set = false; draw(); return true; }
  if (k === 'cat') { P.cat = x.dataset.k; P.news = P.news ? { ...P.news, items: [] } : null; draw(); await newsLoad(); draw(); return true; }
  if (k === 'newstog') {
    const st = P.news?.settings ?? {}, key = x.dataset.k, v = !(st[key] !== false);
    try { await hlApi('/rss/settings', { method: 'PUT', json: { [key]: v } }); if (P.news) P.news.settings = { ...st, [key]: v }; await newsLoad(); } catch (err) { flash(err.message); }
    draw(); return true;
  }
  if (k === 'feedcat') {
    const L = ['auto', ...CATS.slice(1).map(([c]) => c)], next = L[(L.indexOf(x.dataset.c) + 1) % L.length];
    try { await hlApi(`/rss/feeds/${x.dataset.id}`, { method: 'PATCH', json: { category: next } }); await newsLoad(); } catch (err) { flash(err.message); }
    draw(); return true;
  }
  if (k === 'feeddel') {
    try { await hlApi(`/rss/feeds/${x.dataset.id}`, { method: 'DELETE' }); await newsLoad(); flash('Kilden er fjernet'); } catch (err) { flash(err.message); }
    draw(); return true;
  }
  return false;
}

export const paperState = P;
export { openSheet };
