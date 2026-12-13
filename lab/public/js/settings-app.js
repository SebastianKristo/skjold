// Innstillinger → App: navnet på appen (vises på Hjem, i innloggingen, i varsler og i nettleserfanen) og app-ikonet.
// Lagres for hele serveren (settings.app_name / app_icon via /api/app); bare administratorer kan endre.
import { esc } from './util.js';
import { store } from './store.js';
import { ICONS, iconSvg, appName, appIcon, saveAppIdentity, loadAppIdentity } from './appicon.js';
import { RELEASES, WIDGET_STEPS, WIDGET_NOTE, KAL_APP } from './widget-help.js';
import { widgetsGallery43 } from './widgets.js'; // prompt 43: Widgets-galleriet

const SUGGEST = ['Skjoldlab', 'Torskenes Verden'];
const S = { draft: null, msg: '', err: '', busy: false, loaded: false };
let rerender = () => {};
const admin = () => store.me?.me?.role === 'admin';

export async function loadApp(onChange) {
  if (onChange) rerender = onChange;
  if (!S.loaded) { await loadAppIdentity(); S.loaded = true; }
  rerender();
}

const preview = (k, name) => `<span class="ai-prev">${iconSvg(k, name)}</span>`;

const steps = (l) => `<ol class="wh-steps">${l.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>`;
// Prompt 33: «Slik legger du til widget» (iPhone, Samsung, Android) og «Kalender-appen» (forklaring + lenke til release).
function widgetsView(h) {
  // Prompt 43: galleriet med alle widgets øverst (widgets.js), stegene per plattform under.
  return { title: 'Widgets', sub: 'Enheter og widgets · Alle widgets på iPhone, Android og Samsung', pre: widgetsGallery43(), groups: [
    ...WIDGET_STEPS.map(([, n, l], i) => h.group(n, [steps(l)], i === WIDGET_STEPS.length - 1 ? WIDGET_NOTE : '')),
  ] };
}
function kalAppView(h) {
  return { title: 'Kalender-appen', sub: 'Enheter og widgets · Egen app for kalenderen', groups: [
    h.group('Om appen', [`<div class="sg-row wh-lead">${esc(KAL_APP.lead)}</div>`, steps(KAL_APP.points)]),
    h.group('Last ned', [`<a class="sg-row wh-link" href="${RELEASES}" target="_blank" rel="noopener"><span class="sg-txt"><b>Siste versjon på GitHub</b><span>Kalender-…-unsigned.ipa (iPhone) og Kalender-….apk (Android)</span></span><span class="sg-btn2">Åpne ↗</span></a>`], 'Samme konto og samme server som Skjoldlab. Ingen data lagres bare på telefonen – appen har en kopi for visning uten nett og i widgetene.'),
  ] };
}

/** Navn og ikon på appen (Fase 6: står under Utseende). h = { group, row, note, sub } fra settings.js */
export function appIdentityGroups(h) {
  const name = S.draft ?? appName(), can = admin();
  return [
    h.group('Navn på appen', [
      `<div class="sg-row ai-name"><input data-app-name value="${esc(name)}" maxlength="40" placeholder="Skjoldlab" aria-label="Navn på appen" ${can ? '' : 'disabled'}>
        <button type="button" class="ai-save" data-app-act="save" ${can && !S.busy && name.trim() && name.trim() !== appName() ? '' : 'disabled'}>${S.busy ? 'Lagrer …' : 'Lagre'}</button></div>`,
      `<div class="sg-row ai-sugg">${SUGGEST.map((n) => `<button type="button" class="sg-pill${appName() === n ? ' on' : ''}" data-app-sugg="${esc(n)}" ${can ? '' : 'disabled'}>${esc(n)}</button>`).join('')}</div>`,
    ], S.err ? `<span class="red">${esc(S.err)}</span>` : S.msg ? `<span class="green">${esc(S.msg)}</span>` : can ? 'Vises på Oversikt, i innloggingen, i varsler og i fanen i nettleseren. Gjelder alle brukerne på serveren.' : 'Settes opp av administrator. Gjelder alle brukerne på serveren.'),
    h.group('App-ikon', [
      `<div class="ai-icons">${ICONS.map(([k, n]) => `<button type="button" class="ai-icon${appIcon() === k ? ' on' : ''}" data-app-icon="${k}" aria-pressed="${appIcon() === k}" ${can ? '' : 'disabled'}>${preview(k, name)}<span>${esc(n)}</span></button>`).join('')}</div>`,
    ], 'På iPhone finnes hvert ikon i standard, mørk og tonet variant, og på Android som tematisk (Material You) ikon. Velg ikonet i appens innstillinger på telefonen. Her settes ikonet for nettleseren og PWA-en.'),
  ];
}

/** Innstillinger → Enheter og widgets (Fase 6, O4): widgets på telefonen, Kalender-appen, logg inn på en annen enhet og API-tokens. */
export function appView(h) {
  if (h.sub === 'widgets') return widgetsView(h);
  if (h.sub === 'kalapp') return kalAppView(h);
  return { groups: [
    // Fase 6 (O4): «Widgets» er telefonens widgets. Kortene på Oversikt tilpasses fra profilmenyen («Tilpass Oversikt»).
    h.group('Widgets og apper', [
      h.row({ t: 'Widgets', k: 'widget hjem låseskjerm iphone samsung android prøveperioder kalender media avganger pakker glimt galleri', s: 'Media, Avganger, Kalender og 3 til', btn: 'Vis', go: 'app|widgets' }),
      h.row({ t: 'Kalender-appen', k: 'kalender app ipa apk last ned installer', s: 'Egen app med samme konto og data. Last ned IPA eller APK.', btn: 'Vis', go: 'app|kalapp' }),
      // «Hva er nytt» (js/hva-er-nytt.js): hele lista igjen, også det du har sett.
      h.row({ t: 'Hva er nytt', k: 'hva er nytt nyheter oppdatering versjon endringer', s: 'Det nye i Skjoldlab, også det du har sett', btn: 'Vis', act: 'data-app-act="hva-er-nytt"' }),
    ]),
    h.group('Enheter', [
      h.row({ t: 'Logg inn på en annen enhet', k: 'qr kode logg inn ny enhet mobil skann', s: 'Velg «Logg inn med QR-kode fra mobilen» på den nye enheten, og skann koden med en telefon som er logget inn.' }),
      h.row({ t: 'Pålitelige enheter', k: 'enhet enheter pålitelig lokalt nett passord', s: 'Enheter som slipper passord på lokalt nett.', btn: 'Åpne', go: 'konto|devices' }),
      `<a class="sg-row" href="/finans/#/inn"><span class="sg-txt"><b>API-tokens</b><span>For apper, skript og snarveier · Økonomi → Innstillinger → Mobil og tilgang</span></span><span class="sg-btn2">Åpne ›</span></a>`,
    ]),
  ] };
}

export async function appClick(e) {
  const b = e.target.closest('[data-app-act],[data-app-sugg],[data-app-icon]');
  if (!b) return false;
  if (b.dataset.appAct === 'hva-er-nytt') { import('./hva-er-nytt.js').then((m) => m.visHvaErNytt()).catch(() => {}); return true; }
  if (!admin()) return true;
  const patch = b.dataset.appSugg ? { name: b.dataset.appSugg } : b.dataset.appIcon ? { icon: b.dataset.appIcon } : { name: (S.draft ?? appName()).trim() };
  S.busy = true; S.err = ''; S.msg = ''; rerender();
  try { await saveAppIdentity(patch); S.draft = null; S.msg = patch.icon ? 'Ikonet er byttet' : `Appen heter nå «${appName()}»`; }
  catch (er) { S.err = er.message; }
  S.busy = false; rerender();
  return true;
}

export function appInput(e) {
  if (!e.target.matches?.('[data-app-name]')) return false;
  S.draft = e.target.value;
  const btn = e.target.parentElement.querySelector('[data-app-act="save"]');
  if (btn) btn.disabled = !e.target.value.trim() || e.target.value.trim() === appName();
  return true;
}

export async function appKey(e) {
  if (e.key !== 'Enter' || !e.target.matches?.('[data-app-name]')) return false;
  e.preventDefault();
  e.target.parentElement.querySelector('[data-app-act="save"]')?.click();
  return true;
}
