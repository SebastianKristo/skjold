// Skjold Glimt · web-appen. Ingen rammeverk: små funksjoner som tegner hver sin del av siden.
import { markdown, tegnMatte } from './markdown.js';
import { IKON } from './ikoner.js';
import { lagAppvelgerKnapp } from './skjold-appvelger.js';
import { glimt, setGlimt } from './glimt-merke.js';
import { sjekkHvaErNytt, visHvaErNytt } from './hva-er-nytt.js';

// ── hjelpere ─────────────────────────────────────────────────────────────────
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function h(tag, attr = {}, ...barn) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attr || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'class') e.className = v;
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const b of barn.flat()) if (b !== null && b !== undefined && b !== false) e.append(b instanceof Node ? b : document.createTextNode(String(b)));
  return e;
}
const ik = (navn, klasse = 'ik') => h('span', { class: klasse, html: IKON[navn] });

// ── bevegelse (docs/bevegelse.md) ───────────────────────────────────────────
const roligBevegelse = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
/** Legger på en klasse med ut-animasjon og fjerner elementet når den er ferdig (med reserve om animasjonen ikke kjører). */
function lukkMedAnimasjon(el, ms = 260) {
  if (!el || el.classList.contains('lukker')) return;
  el.classList.add('lukker');
  let borte = false;
  const fjern = () => { if (!borte) { borte = true; el.remove(); } };
  el.addEventListener('animationend', (e) => { if (e.target === el) fjern(); });
  setTimeout(fjern, ms);
}
/** Slettede elementer kollapser høyden jevnt i stedet for å hoppe ut av lista. */
function fjernMyk(el) {
  if (!el || !el.isConnected) return Promise.resolve();
  if (roligBevegelse() || !el.animate) { el.remove(); return Promise.resolve(); }
  const høyde = el.getBoundingClientRect().height;
  el.style.overflow = 'hidden';
  const a = el.animate([{ height: høyde + 'px', opacity: 1 }, { height: '0px', opacity: 0, marginTop: '0px', marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px' }],
    { duration: 220, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
  return a.finished.catch(() => {}).then(() => el.remove());
}
// Der brukeren sist trykket: ark og dialoger vokser ut fra det punktet.
let sistTrykk = null;
document.addEventListener('pointerdown', (e) => { sistTrykk = { x: e.clientX, y: e.clientY, t: Date.now() }; }, { capture: true, passive: true });

async function api(metode, sti, kropp) {
  const r = await fetch(sti, { method: metode, headers: kropp !== undefined ? { 'content-type': 'application/json' } : {}, body: kropp !== undefined ? JSON.stringify(kropp) : undefined });
  let data = null;
  try { data = await r.json(); } catch { data = null; }
  if (!r.ok) {
    if (r.status === 401 && !/^\/api\/(logg-inn|oppsett|meg\/passord)/.test(sti)) { visInnlogging(); }
    throw Object.assign(new Error((data && (data.feil || data.error)) || `Feil ${r.status}`), { status: r.status, data });
  }
  return data;
}

// Utklippstavlen virker bare på https og localhost. På http://ip:8686 brukes den gamle måten.
async function kopier(tekst) {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(tekst); return true; } } catch { /* reserve under */ }
  const t = h('textarea', { style: 'position:fixed;opacity:0;top:0;left:0' });
  t.value = tekst; document.body.append(t); t.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
  t.remove();
  return ok;
}

function melding(tekst, type = '') {
  const boks = $('#varsler');
  const v = h('div', { class: 'varsel ' + type, role: 'status' }, type === 'feil' ? ik('info') : null, h('span', {}, tekst));
  boks.append(v);
  setTimeout(() => lukkMedAnimasjon(v, 400), 3800);
}

const gb = (b) => (b >= 1e9 ? (b / 1e9).toFixed(1).replace('.', ',') + ' GB' : Math.round(b / 1e6) + ' MB');
const initialer = (n) => String(n || '?').trim().split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();

// ── tilstanden ───────────────────────────────────────────────────────────────
const S = {
  bruker: null, samtaler: [], søk: '', aktiv: null, samtale: null, meldinger: [], skriver: false,
  modeller: [], servere: [], standard: '', konfigurert: true, evner: {}, personligheter: [],
  ny: { modell: '', personlighetId: null, system: '', valg: {} },   // valgene for en samtale som ikke er laget ennå
  vedlegg: [], strøm: null, panelÅpent: false,
  skjoldlab: null,   // Glimt i Skjoldlab: {tilgjengelig, koblet, aktiv, navn, glimt, feil} (GET /api/skjoldlab)
};
// Svarer Glimt i Skjoldlab i denne samtalen (eller i en ny samtale)? Da styrer Skjoldlab modellen og personligheten.
const iSkjoldlab = () => (S.samtale ? !!S.samtale.skjoldlab : !!(S.skjoldlab && S.skjoldlab.koblet && S.skjoldlab.aktiv));
async function hentSkjoldlab() { try { S.skjoldlab = await api('GET', '/api/skjoldlab'); } catch { S.skjoldlab = null; } tegnModellvelger(); }
const valgtModell = () => (S.samtale ? S.samtale.modell : S.ny.modell) || (S.bruker && S.bruker.valg.modell) || S.standard || (S.modeller.find((m) => !m.innbygging) || {}).navn || '';

// ── oppstart, innlogging og oppsett ──────────────────────────────────────────
async function start() {
  let o;
  try { o = await api('GET', '/api/oppstart'); } catch (e) { return feilside(e.message); }
  if (o.oppsett) return visOppsett(o);
  if (!o.bruker) return visInnlogging(o);
  S.bruker = o.bruker;
  byggApp();
}

function feilside(tekst) {
  document.body.replaceChildren(h('main', { class: 'inn-side' }, h('div', { class: 'inn-glod' }), h('div', { class: 'inn-innhold' }, h('h1', {}, 'Får ikke kontakt'), h('p', { class: 'dempet' }, tekst))));
}

function feltMedIkon(ikon, attr) {
  const inp = h('input', attr);
  return { inp, el: h('label', { class: 'felt' }, ik(ikon), inp) };
}
function skjemaFeil(skjema, tekst) {
  skjema.querySelectorAll('.felt').forEach((f) => f.classList.toggle('feil', !!tekst));
  let l = skjema.querySelector('.feillinje');
  if (!tekst) { l && l.remove(); return; }
  if (!l) { l = h('p', { class: 'feillinje' }); skjema.querySelector('.knapp-hvit').before(l); }
  l.replaceChildren(ik('info'), h('span', {}, tekst));
}

function innSide(tittel, undertekst, skjema, varm) {
  document.title = 'Skjold Glimt';
  document.body.replaceChildren(h('main', { class: 'inn-side' + (varm ? ' varm' : '') },
    h('div', { class: 'inn-glod', 'aria-hidden': 'true' }),
    h('div', { class: 'inn-merke' }, h('img', { src: '/icon.svg', alt: '', width: 40, height: 40 }), h('span', {}, h('small', {}, 'SKJOLD'), h('b', {}, 'Glimt'))),
    h('div', { class: 'inn-innhold' }, h('h1', {}, tittel), h('p', { class: 'dempet' }, undertekst), skjema)));
}

// «Logg inn med Skjold»: den felles knappen i alle Skjold-appene (docs/logg-inn-med-skjold.md). Skjold-kontomerket,
// aldri Glimt-logoen. Stilen (.skjold-knapp) står i app.css.
const SKJOLD_MERKE = '<svg viewBox="0 0 169.12 117.65" aria-hidden="true" focusable="false"><rect x="0" width="22.06" height="58.82" rx="11.03" fill="currentColor"/><rect x="36.76" width="22.06" height="88.24" rx="11.03" fill="currentColor"/><rect class="skjold-midt" x="73.53" width="22.06" height="117.65" rx="11.03" fill="currentColor"/><rect x="110.29" width="22.06" height="88.24" rx="11.03" fill="currentColor"/><rect x="147.06" width="22.06" height="58.82" rx="11.03" fill="currentColor"/></svg>';
function skjoldKnapp(href, { tittel = 'Logg inn med Skjold', sekundaer = false } = {}) {
  return h('a', { class: 'skjold-knapp' + (sekundaer ? ' skjold-knapp--sekundaer' : ''), href, html: SKJOLD_MERKE }, h('span', {}, tittel));
}

function visInnlogging(o = {}) {
  S.bruker = null;
  const navn = feltMedIkon('bruker', { name: 'brukernavn', autocomplete: 'username', placeholder: 'Brukernavn', required: true, autocapitalize: 'none' });
  const pw = feltMedIkon('lås', { name: 'passord', type: 'password', autocomplete: 'current-password', placeholder: 'Passord', required: true });
  // Koblet til Skjold Cloud: én gull hovedknapp øverst. Den ber alltid om den universelle Skjold-passkeyen (passkey=1):
  // er du alt logget inn hos Skjold Cloud, kommer du rett inn; ellers spør Skjold Cloud om passkeyen. Under: lokal innlogging, dempet.
  const knapp = h('button', { class: o.skjold ? 'knapp-kant' : 'knapp-hvit', type: 'submit' }, 'Logg inn');
  const skjema = h('form', { class: 'inn-skjema', onsubmit: async (e) => {
    e.preventDefault(); knapp.disabled = true;
    try { await api('POST', '/api/logg-inn', { brukernavn: navn.inp.value, passord: pw.inp.value }); location.reload(); }
    catch (x) { skjemaFeil(skjema, x.message); knapp.disabled = false; pw.inp.select(); }
  } },
  o.skjold ? skjoldKnapp('/api/auth/skjold/start?til=' + encodeURIComponent(location.pathname)) : null,
  o.skjold ? h('div', { class: 'fjord-valg' },
    ...[['passkey', 'Passkey'], ['qr', 'QR-kode'], ['passord', 'Passord'], ['reset', 'Glemt Skjold-passordet?']].map(([metode, navn]) => h('a', { href: '/api/auth/skjold/start?' + new URLSearchParams({ til: location.pathname, ...(metode === 'passkey' ? { passkey: '1' } : { metode }) }) }, navn))) : null,
  o.skjold ? h('div', { class: 'skjold-eller' }, 'eller med brukernavn og passord') : null,
  navn.el, pw.el, knapp,
  h('p', { class: 'liten dempet' }, 'Glemt passordet? Spør administratoren av serveren.'));
  innSide('Velkommen til Skjold Glimt', 'Chat med dine egne modeller, på din egen server.', skjema, true);
  if (!o.skjold) navn.inp.focus();
}

function visOppsett(o) {
  const navn = feltMedIkon('bruker', { placeholder: 'Ditt navn', autocomplete: 'name' });
  const bn = feltMedIkon('bruker', { placeholder: 'Brukernavn', autocomplete: 'username', autocapitalize: 'none', required: true });
  const pw = feltMedIkon('lås', { type: 'password', placeholder: 'Passord (minst 8 tegn)', autocomplete: 'new-password', required: true, minlength: 8 });
  const ol = feltMedIkon('server', { placeholder: 'Ollama-adresse, f.eks. http://192.168.1.20:11434', inputmode: 'url', autocapitalize: 'none' });
  const knapp = h('button', { class: 'knapp-hvit', type: 'submit' }, 'Fortsett');
  const skjema = h('form', { class: 'inn-skjema', onsubmit: async (e) => {
    e.preventDefault(); knapp.disabled = true;
    try { await api('POST', '/api/oppsett', { navn: navn.inp.value, brukernavn: bn.inp.value, passord: pw.inp.value, ollamaUrl: ol.inp.value }); location.reload(); }
    catch (x) { skjemaFeil(skjema, x.message); knapp.disabled = false; }
  } }, navn.el, bn.el, pw.el, ol.el, h('p', { class: 'liten dempet' }, 'Står OLLAMA_URL i miljøet, kan Ollama-adressen stå tom. Du blir administrator.'), knapp,
  o.skjold ? skjoldKnapp('/api/auth/skjold/start', { tittel: 'Sett opp med Skjold', sekundaer: true }) : null);
  innSide('Sett opp Skjold Glimt', 'Lag administratoren. Andre brukere legger du til etterpå.', skjema, false);
  bn.inp.focus();
}

// ── skallet ──────────────────────────────────────────────────────────────────
function byggApp() {
  document.body.replaceChildren(
    h('div', { class: 'app', id: 'app' },
      h('aside', { class: 'sidepanel', id: 'sidepanel' },
        h('div', { class: 'side-topp' },
          h('a', { class: 'logo', href: '/', onclick: (e) => { e.preventDefault(); nySamtale(); } }, h('img', { src: '/icon.svg', alt: '', width: 30, height: 30 }), h('span', {}, 'Glimt')),
          h('button', { class: 'ikonknapp', title: 'Skjul sidepanelet', 'aria-label': 'Skjul sidepanelet', onclick: () => panel(false) }, ik('panel'))),
        h('button', { class: 'ny-knapp', onclick: () => nySamtale() }, ik('ny'), h('span', {}, 'Ny samtale'), h('kbd', {}, /Mac|iPhone|iPad/.test(navigator.platform) ? '⇧⌘O' : 'Ctrl+⇧+O')),
        h('label', { class: 'søk' }, ik('søk'), h('input', { id: 'søk', type: 'search', placeholder: 'Søk i samtaler', autocomplete: 'off', oninput: (e) => søk(e.target.value) })),
        h('nav', { class: 'liste', id: 'liste', 'aria-label': 'Samtaler' }),
        h('div', { class: 'side-bunn' }, h('button', { class: 'meg', id: 'meg', onclick: menyMeg }))),
      h('div', { class: 'skygge', onclick: () => panel(false) }),
      h('main', { class: 'hoved', id: 'hoved' },
        h('header', { class: 'topp' },
          h('button', { class: 'ikonknapp vis-panel', 'aria-label': 'Vis sidepanelet', title: 'Vis sidepanelet', onclick: () => panel(true) }, ik('panel')),
          h('button', { class: 'modellvelger', id: 'modellvelger', 'aria-haspopup': 'listbox', onclick: modellMeny }),
          h('div', { class: 'topp-høyre' },
            h('button', { class: 'ikonknapp', id: 'samtalevalg', title: 'Valg for samtalen', 'aria-label': 'Valg for samtalen', onclick: samtaleValg }, ik('glidere')),
            h('button', { class: 'ikonknapp mobil-ny', title: 'Ny samtale', 'aria-label': 'Ny samtale', onclick: () => nySamtale() }, ik('ny')),
            h('span', { id: 'appvelger' }))),
        h('section', { class: 'samtale', id: 'samtale', 'aria-live': 'polite' }),
        h('button', { class: 'til-bunnen', id: 'til-bunnen', 'aria-label': 'Til bunnen', onclick: () => tilBunnen(true, true) }, ik('pilNed')),
        h('div', { class: 'skriv-omraade', id: 'skriv-omraade' }))),
    h('div', { id: 'varsler', class: 'varsler' }));
  try { $('#appvelger').append(lagAppvelgerKnapp({ endepunkt: '/api/apps', tema: 'mork' })); } catch { /* appvelgeren er valgfri */ }
  if (window.innerWidth >= 900 && localStorage.getItem('glimt-panel') !== 'skjult') panel(true, false);
  tegnMeg();
  byggSkrivefelt();
  const hoved = $('#samtale');
  hoved.addEventListener('scroll', () => { $('#til-bunnen').classList.toggle('synlig', !nærBunnen()); });
  hoved.addEventListener('click', klikkISamtale);
  oppsettDra();
  oppsettPanelSveip();
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'o') { e.preventDefault(); nySamtale(); }
    if (e.key === 'Escape') lukkMenyer();
  });
  window.addEventListener('popstate', () => rute(false));
  Promise.all([hentSamtaler(), hentModeller(), hentPersonligheter(), hentSkjoldlab()]).then(() => rute(false));
  rute(false);
  // «Hva er nytt» (hva-er-nytt.js): én gang etter en oppdatering, bare i selve appen (ikke på innlogging eller oppsett).
  setTimeout(() => sjekkHvaErNytt(() => !!$('#app') && !document.querySelector('.meny, .dialog-bak')).catch(() => {}), 1200);
}

function panel(vis, husk = true) {
  S.panelÅpent = vis;
  $('#app').classList.toggle('panel-åpent', vis);
  if (husk && window.innerWidth >= 900) { try { localStorage.setItem('glimt-panel', vis ? 'vist' : 'skjult'); } catch { /* privat modus */ } }
}
const mobil = () => window.innerWidth < 900;

/** Mobil: sidepanelet følger fingeren. Dra fra venstre kant for å åpne, dra mot venstre for å lukke. Slipp: terskel på avstand eller fart. */
function oppsettPanelSveip() {
  const app = $('#app'), sp = $('#sidepanel'), skygge = app.querySelector('.skygge');
  let drag = null;
  const bredde = () => sp.getBoundingClientRect().width || 300;
  const start = (e, fraKant) => {
    if (!mobil() || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (fraKant && (S.panelÅpent || t.clientX > 24)) return;
    if (!fraKant && !S.panelÅpent) return;
    drag = { x0: t.clientX, y0: t.clientY, x: t.clientX, t: performance.now(), v: 0, åpen: S.panelÅpent, låst: null };
  };
  const flytt = (e) => {
    if (!drag) return;
    const t = e.touches[0], dx = t.clientX - drag.x0, dy = t.clientY - drag.y0;
    if (drag.låst === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      drag.låst = Math.abs(dx) > Math.abs(dy) * 1.2;
      if (!drag.låst) { drag = null; return; }
      app.classList.add('drar-panel');
    }
    const nå = performance.now(), dt = Math.max(1, nå - drag.t);
    drag.v = 0.8 * ((t.clientX - drag.x) / dt) + 0.2 * drag.v; drag.x = t.clientX; drag.t = nå;
    const b = bredde();
    let pos = (drag.åpen ? 0 : -b) + dx; // 0 = åpent, -b = lukket
    if (pos > 0) pos = pos * 0.25; // motstand forbi kanten
    pos = Math.max(-b, pos);
    sp.style.transform = `translateX(${pos}px)`;
    skygge.style.opacity = String(Math.min(1, 1 + pos / b));
  };
  const slipp = () => {
    if (!drag) return;
    const d = drag; drag = null;
    if (!d.låst) return;
    const b = bredde(), dx = d.x - d.x0;
    const pos = (d.åpen ? 0 : -b) + dx;
    // Fart over 0,4 px/ms bestemmer retningen; ellers avgjør halvveis.
    const åpne = Math.abs(d.v) > 0.4 ? d.v > 0 : pos > -b / 2;
    app.classList.remove('drar-panel');
    sp.style.transform = ''; skygge.style.opacity = '';
    if (åpne !== S.panelÅpent) panel(åpne, false);
  };
  sp.addEventListener('touchstart', (e) => start(e, false), { passive: true });
  skygge.addEventListener('touchstart', (e) => start(e, false), { passive: true });
  $('#hoved').addEventListener('touchstart', (e) => start(e, true), { passive: true });
  document.addEventListener('touchmove', flytt, { passive: true });
  document.addEventListener('touchend', slipp, { passive: true });
  document.addEventListener('touchcancel', slipp, { passive: true });
}

function tegnMeg() {
  const b = S.bruker;
  $('#meg').replaceChildren(
    b.bilde ? h('img', { class: 'avatar' + (b.via === 'skjold' ? ' ring' : ''), src: b.bilde, alt: '' }) : h('span', { class: 'avatar' + (b.via === 'skjold' ? ' ring' : '') }, initialer(b.navn)),
    h('span', { class: 'meg-tekst' }, h('b', {}, b.navn), h('small', {}, b.rolle === 'admin' ? 'Administrator' : b.brukernavn)),
    ik('prikker'));
}

// ── adresser: / og /s/<id> ───────────────────────────────────────────────────
function rute(push = true) {
  const m = /^\/s\/([\w-]+)/.exec(location.pathname);
  if (m) { if (S.aktiv !== m[1]) åpneSamtale(m[1], false); }
  else if (S.aktiv || !$('#samtale').childElementCount) nySamtale(false);
  if (push) { /* gjort av den som kaller */ }
}
function gåTil(sti) { if (location.pathname !== sti) history.pushState({}, '', sti); }

// ── sidepanelet: samtalene gruppert etter tid ───────────────────────────────
async function hentSamtaler() {
  try { S.samtaler = (await api('GET', '/api/samtaler' + (S.søk ? '?q=' + encodeURIComponent(S.søk) : ''))).samtaler; } catch { S.samtaler = []; }
  tegnListe();
}
let søkTid = null;
function søk(v) { S.søk = v.trim(); clearTimeout(søkTid); søkTid = setTimeout(hentSamtaler, 180); }

function grupper(liste) {
  const nå = new Date(), dag = new Date(nå.getFullYear(), nå.getMonth(), nå.getDate()).getTime(), D = 864e5;
  const g = [['Festet', []], ['I dag', []], ['I går', []], ['Forrige 7 dager', []], ['Forrige 30 dager', []], ['Eldre', []]];
  for (const s of liste) {
    const i = s.festet ? 0 : s.endret >= dag ? 1 : s.endret >= dag - D ? 2 : s.endret >= dag - 7 * D ? 3 : s.endret >= dag - 30 * D ? 4 : 5;
    g[i][1].push(s);
  }
  return g.filter(([, l]) => l.length);
}

function tegnListe() {
  const l = $('#liste');
  if (!l) return;
  if (!S.samtaler.length) {
    l.replaceChildren(h('p', { class: 'tom-liste' }, S.søk ? `Ingen samtaler med «${S.søk}».` : 'Samtalene dine kommer her.'));
    return;
  }
  l.replaceChildren(...grupper(S.samtaler).map(([navn, liste]) => h('div', { class: 'gruppe' }, h('h3', {}, navn),
    ...liste.map((s) => h('div', { class: 'rad' + (s.id === S.aktiv ? ' aktiv' : ''), 'data-id': s.id },
      h('a', { href: '/s/' + s.id, title: s.skjoldlab ? `${s.tittel || 'Ny samtale'} · i Skjoldlab` : s.tittel, onclick: (e) => { e.preventDefault(); åpneSamtale(s.id); } }, s.festet ? ik('nål', 'ik liten') : null, h('span', {}, s.tittel || 'Ny samtale'), s.skjoldlab ? h('small', { class: 'rad-kilde' }, 'Skjoldlab') : null),
      h('button', { class: 'rad-meny', 'aria-label': 'Valg for ' + (s.tittel || 'samtalen'), onclick: (e) => radMeny(e, s) }, ik('prikker')))))));
}

function radMeny(e, s) {
  e.stopPropagation();
  åpneMeny(e.currentTarget, [
    { ikon: 'blyant', tekst: 'Gi nytt navn', gjør: () => giNyttNavn(s) },
    { ikon: 'nål', tekst: s.festet ? 'Løsne' : 'Fest', gjør: async () => { await api('PATCH', '/api/samtaler/' + s.id, { festet: !s.festet }); hentSamtaler(); } },
    { ikon: 'søppel', tekst: 'Slett', fare: true, gjør: () => slettSamtale(s) },
  ]);
}

function giNyttNavn(s) {
  const rad = $(`.rad[data-id="${s.id}"]`);
  if (!rad) return;
  const inp = h('input', { class: 'navn-felt', value: s.tittel, 'aria-label': 'Nytt navn' });
  let ferdig = false;
  const lagre = async (ok) => {
    if (ferdig) return; ferdig = true;
    const t = inp.value.trim();
    if (ok && t && t !== s.tittel) {
      try { await api('PATCH', '/api/samtaler/' + s.id, { tittel: t }); if (S.samtale && S.samtale.id === s.id) { S.samtale.tittel = t; settTittel(); } } catch (x) { melding(x.message, 'feil'); }
    }
    hentSamtaler();
  };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') lagre(true); if (e.key === 'Escape') lagre(false); });
  inp.addEventListener('blur', () => lagre(true));
  rad.replaceChildren(inp);
  inp.focus(); inp.select();
}

async function slettSamtale(s) {
  if (!(await bekreft(`Slette «${s.tittel || 'samtalen'}»?`, 'Samtalen og vedleggene i den slettes for godt.', 'Slett'))) return;
  try {
    await api('DELETE', '/api/samtaler/' + s.id);
    await fjernMyk($(`.rad[data-id="${s.id}"]`));
    if (S.aktiv === s.id) nySamtale();
    hentSamtaler();
  } catch (x) { melding(x.message, 'feil'); }
}

// ── menyer og dialoger ──────────────────────────────────────────────────────
function lukkMenyer() { document.querySelectorAll('.meny:not(.lukker), .nedtrekk:not(.lukker)').forEach((m) => lukkMedAnimasjon(m, 200)); }
function åpneMeny(anker, valg, klasse = '') {
  lukkMenyer();
  const m = h('div', { class: 'meny ' + klasse, role: 'menu' }, ...valg.map((v) => v === '-' ? h('hr') : h('button', { role: 'menuitem', class: v.fare ? 'fare' : '', onclick: () => { lukkMenyer(); v.gjør(); } }, v.ikon ? ik(v.ikon) : null, h('span', {}, v.tekst))));
  document.body.append(m);
  plasser(m, anker);
  setTimeout(() => document.addEventListener('click', function borte(ev) { if (!m.contains(ev.target)) { lukkMedAnimasjon(m, 200); document.removeEventListener('click', borte); } }), 0);
  m.querySelector('button')?.focus();
  return m;
}
function plasser(m, anker, under = true) {
  const r = anker.getBoundingClientRect(), mr = m.getBoundingClientRect();
  let x = Math.min(r.left, window.innerWidth - mr.width - 8), y = under ? r.bottom + 6 : r.top - mr.height - 6;
  if (y + mr.height > window.innerHeight - 8) y = Math.max(8, r.top - mr.height - 6);
  x = Math.max(8, x); y = Math.max(8, y);
  m.style.left = x + 'px'; m.style.top = y + 'px';
  // Menyen vokser ut fra knappen den hører til.
  const ox = Math.min(Math.max(r.left + r.width / 2 - x, 0), mr.width), oy = y >= r.bottom ? 0 : y + mr.height <= r.top ? mr.height : mr.height / 2;
  m.style.setProperty('--anker', `${Math.round(ox)}px ${Math.round(oy)}px`);
}

function dialog(tittel, innhold, { bred = false } = {}) {
  const lukk = () => { document.removeEventListener('keydown', tast); lukkMedAnimasjon(d, 320); };
  const tast = (e) => { if (e.key === 'Escape') lukk(); };
  const d = h('div', { class: 'dialog-bak', onmousedown: (e) => { if (e.target === d) lukk(); } },
    h('div', { class: 'dialog' + (bred ? ' bred' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': tittel },
      h('header', {}, h('h2', {}, tittel), h('button', { class: 'ikonknapp', 'aria-label': 'Lukk', onclick: () => lukk() }, ik('lukk'))), innhold));
  document.body.append(d);
  // Vokser ut fra der brukeren trykket (om det var nettopp), ellers fra midten.
  if (sistTrykk && Date.now() - sistTrykk.t < 800) {
    const r = d.firstElementChild.getBoundingClientRect();
    if (r.width) d.firstElementChild.style.setProperty('--anker', `${Math.round(Math.min(Math.max(sistTrykk.x - r.left, 0), r.width))}px ${Math.round(Math.min(Math.max(sistTrykk.y - r.top, 0), r.height))}px`);
  }
  document.addEventListener('keydown', tast);
  d.lukk = lukk;
  return d;
}
function bekreft(tittel, tekst, knappTekst = 'OK') {
  return new Promise((ok) => {
    let svart = false;
    const svar = (v) => { if (!svart) { svart = true; ok(v); d.lukk(); } };
    const d = dialog(tittel, h('div', { class: 'dialog-innhold' }, h('p', { class: 'dempet' }, tekst),
      h('div', { class: 'knapper' }, h('button', { class: 'knapp', onclick: () => svar(false) }, 'Avbryt'), h('button', { class: 'knapp fare', onclick: () => svar(true) }, knappTekst))));
    const gammel = d.lukk; d.lukk = () => { gammel(); if (!svart) { svart = true; ok(false); } };
    d.querySelector('.fare').focus();
  });
}

function menyMeg(e) {
  e.stopPropagation();
  const valg = [{ ikon: 'innstillinger', tekst: 'Innstillinger', gjør: () => innstillinger() }, { ikon: 'maske', tekst: 'Personligheter', gjør: () => innstillinger('personligheter') }];
  if (S.bruker.rolle === 'admin') valg.push({ ikon: 'server', tekst: 'Ollama og brukere', gjør: () => innstillinger('ollama') });
  valg.push({ ikon: 'stjerne', tekst: 'Hva er nytt', gjør: () => visHvaErNytt() });
  valg.push('-', { ikon: 'ut', tekst: 'Logg ut', gjør: async () => { await api('POST', '/api/logg-ut', {}).catch(() => {}); location.href = '/'; } });
  const m = åpneMeny(e.currentTarget, valg, 'meg-meny');
  plasser(m, e.currentTarget, false);
}

// ── modellene ───────────────────────────────────────────────────────────────
async function hentModeller(tving = false) {
  try {
    const r = await api('GET', '/api/modeller' + (tving ? '?tving=1' : ''));
    S.modeller = r.modeller; S.servere = r.servere; S.standard = r.standard; S.konfigurert = r.konfigurert;
  } catch (x) { S.modeller = []; S.servere = [{ ok: false, feil: x.message, url: '' }]; }
  tegnModellvelger();
  tegnTom();
}
async function evnerFor(navn) {
  if (!navn) return [];
  if (!S.evner[navn]) S.evner[navn] = api('GET', '/api/modeller/' + encodeURIComponent(navn) + '/evner').then((r) => r.evner).catch(() => ['completion']);
  return S.evner[navn];
}

function tegnModellvelger() {
  const k = $('#modellvelger');
  if (!k) return;
  if (iSkjoldlab()) {
    const g = S.skjoldlab && S.skjoldlab.glimt;
    k.replaceChildren(h('span', { class: 'modellnavn' }, `${g ? g.navn : 'Glimt'} i Skjoldlab`), S.skjoldlab && S.skjoldlab.feil ? h('span', { class: 'prikk rød', title: S.skjoldlab.feil }) : '', ik('ned', 'ik liten'));
    k.title = 'Svarene kommer fra Glimt i Skjoldlab, med minnet og personligheten derfra';
    oppdaterSkrivefelt();
    return;
  }
  const m = valgtModell();
  const nede = S.servere.length && S.servere.every((s) => !s.ok);
  k.replaceChildren(h('span', { class: 'modellnavn' }, m ? m.replace(/:latest$/, '') : 'Velg modell'), nede ? h('span', { class: 'prikk rød', title: 'Ingen kontakt med Ollama' }) : '', ik('ned', 'ik liten'));
  k.title = nede ? 'Får ikke kontakt med Ollama' : 'Bytt modell';
  oppdaterSkrivefelt();
}

async function modellMeny(e) {
  e.stopPropagation();
  if ($('.nedtrekk.modeller:not(.lukker)')) return lukkMenyer();
  lukkMenyer();
  if (iSkjoldlab()) return innstillinger('skjoldlab');
  const liste = h('div', { class: 'modell-liste', role: 'listbox' });
  const søkefelt = h('input', { type: 'search', placeholder: 'Finn en modell', 'aria-label': 'Finn en modell', autocomplete: 'off' });
  const m = h('div', { class: 'nedtrekk modeller' }, S.modeller.filter((x) => !x.innbygging).length > 6 ? h('label', { class: 'søk' }, ik('søk'), søkefelt) : null, liste,
    h('div', { class: 'modell-fot' }, ...S.servere.map((s) => h('span', { class: 'server-status' }, h('span', { class: 'prikk ' + (s.ok ? 'grønn' : 'rød') }), s.ok ? `${s.url} · ${s.antall} modeller` : s.feil || 'Ingen kontakt')),
      !S.servere.length ? h('span', { class: 'server-status' }, h('span', { class: 'prikk rød' }), 'Ingen Ollama-adresse er satt') : null,
      h('button', { class: 'lenkeknapp', onclick: async (ev) => { ev.stopPropagation(); await hentModeller(true); lukkMenyer(); modellMeny({ stopPropagation() {}, currentTarget: $('#modellvelger') }); } }, ik('gjenta', 'ik liten'), 'Oppdater')));
  const valgt = valgtModell();
  const tegn = () => {
    const q = søkefelt.value.toLowerCase();
    const l = S.modeller.filter((x) => !x.innbygging && (!q || x.navn.toLowerCase().includes(q)));
    if (!l.length) { liste.replaceChildren(h('p', { class: 'tom-liste' }, S.modeller.length ? 'Ingen treff.' : 'Ingen modeller. Hent en med «ollama pull llama3.2» på Ollama-serveren.')); return; }
    liste.replaceChildren(...l.map((x) => {
      const merker = h('span', { class: 'merker' });
      evnerFor(x.navn).then((ev) => {
        if (ev.includes('vision')) merker.append(h('span', { class: 'merke', title: 'Kan lese bilder' }, ik('øye', 'ik liten'), 'Syn'));
        if (ev.includes('thinking')) merker.append(h('span', { class: 'merke', title: 'Viser tenkingen' }, ik('hjerne', 'ik liten'), 'Tenker'));
      });
      return h('button', { role: 'option', 'aria-selected': x.navn === valgt ? 'true' : 'false', class: 'modell' + (x.navn === valgt ? ' valgt' : ''), onclick: () => { velgModell(x.navn); lukkMenyer(); } },
        h('span', { class: 'modell-topp' }, h('b', {}, x.navn.replace(/:latest$/, '')), x.navn === S.standard ? h('span', { class: 'merke gull' }, 'Standard') : null, merker),
        h('small', {}, [x.parametre, x.kvantisering, gb(x.storrelse)].filter(Boolean).join(' · ')),
        x.navn === valgt ? ik('hake', 'ik hake') : null);
    }));
  };
  søkefelt.addEventListener('input', tegn);
  tegn();
  document.body.append(m);
  plasser(m, $('#modellvelger'));
  setTimeout(() => document.addEventListener('click', function borte(ev) { if (!m.contains(ev.target)) { lukkMedAnimasjon(m, 200); document.removeEventListener('click', borte); } }), 0);
  (søkefelt.isConnected ? søkefelt : liste.querySelector('.valgt') || liste.querySelector('button'))?.focus();
}

async function velgModell(navn) {
  if (S.samtale) {
    S.samtale.modell = navn;
    api('PATCH', '/api/samtaler/' + S.samtale.id, { modell: navn }).catch((x) => melding(x.message, 'feil'));
  } else S.ny.modell = navn;
  // Den sist valgte modellen blir standard for nye samtaler for denne brukeren.
  S.bruker.valg.modell = navn;
  api('PATCH', '/api/meg', { valg: { modell: navn } }).catch(() => {});
  tegnModellvelger();
}

// ── samtalen ────────────────────────────────────────────────────────────────
function nySamtale(push = true) {
  if (S.strøm) S.strøm.løsne = true;
  S.aktiv = null; S.samtale = null; S.meldinger = [];
  S.ny = { modell: S.ny.modell, personlighetId: null, system: '', valg: {} };
  if (push) gåTil('/');
  settTittel();
  tegnListe();
  tegnModellvelger();
  tegnTom();
  if (mobil()) panel(false);
  $('#skrivefelt')?.focus();
}

function tegnTom() {
  if (S.aktiv || !$('#samtale')) return;
  const t = new Date().getHours();
  const hilsen = t < 5 ? 'God natt' : t < 10 ? 'God morgen' : t < 17 ? 'Hei' : 'God kveld';
  const forslag = [['Forklar', 'Forklar hvordan en transformer-modell fungerer, kort og enkelt.'], ['Kode', 'Skriv en Python-funksjon som fjerner duplikater fra en liste, og behold rekkefølgen.'],
    ['Oppsummer', 'Oppsummer denne teksten i fem punkter:\n\n'], ['Planlegg', 'Lag en plan for en helg på hytta med fire personer: mat, turer og pakkeliste.']];
  const nede = S.servere.length && S.servere.every((s) => !s.ok);
  $('#samtale').replaceChildren(h('div', { class: 'tom' },
    h('span', { class: 'tom-merke', html: glimt(64, 'klar', { dark: true }) }),
    h('h1', {}, `${hilsen}, ${S.bruker.navn.split(' ')[0]}.`),
    h('p', { class: 'dempet' }, 'Hva kan jeg hjelpe med i dag?'),
    nede || !S.konfigurert ? h('div', { class: 'feilboks' }, ik('info'), h('div', {}, h('b', {}, S.konfigurert ? 'Får ikke kontakt med Ollama' : 'Ollama er ikke satt opp'),
      h('p', {}, S.konfigurert ? (S.servere[0].feil || '') : 'Sett OLLAMA_URL, eller legg inn adressen under Innstillinger → Ollama.'),
      S.bruker.rolle === 'admin' ? h('button', { class: 'knapp liten', onclick: () => innstillinger('ollama') }, 'Åpne Ollama-innstillingene') : null)) : null,
    h('div', { class: 'forslag' }, ...forslag.map(([navn, tekst]) => h('button', { class: 'forslag-knapp', onclick: () => { const f = $('#skrivefelt'); f.value = tekst; f.focus(); f.setSelectionRange(f.value.length, f.value.length); vokst(); } }, navn)))));
  $('#hoved').classList.add('er-tom');
}

async function åpneSamtale(id, push = true) {
  if (S.strøm && S.strøm.id !== id) S.strøm.løsne = true;
  S.aktiv = id;
  if (push) gåTil('/s/' + id);
  if (mobil()) panel(false);
  tegnListe();
  let r;
  try { r = await api('GET', '/api/samtaler/' + id); } catch (x) { melding(x.status === 404 ? 'Fant ikke samtalen.' : x.message, 'feil'); return nySamtale(); }
  if (S.aktiv !== id) return;
  S.samtale = r.samtale; S.meldinger = r.meldinger;
  $('#hoved').classList.remove('er-tom');
  settTittel();
  tegnModellvelger();
  tegnMeldinger();
  tilBunnen(true);
  // Skrives det fortsatt et svar (fra en annen fane), hentes samtalen igjen om litt.
  if (r.skriver && !S.strøm) setTimeout(() => { if (S.aktiv === id && !S.strøm) åpneSamtale(id, false); }, 1500);
}

function settTittel() { document.title = (S.samtale && S.samtale.tittel ? S.samtale.tittel + ' · ' : '') + 'Skjold Glimt'; }

function tegnMeldinger() {
  const boks = $('#samtale');
  const kolonne = h('div', { class: 'kolonne' });
  S.meldinger.forEach((m, i) => kolonne.append(meldingEl(m, i === S.meldinger.length - 1)));
  if (S.meldinger.length) kolonne.classList.add('toner-inn');
  boks.replaceChildren(kolonne);
  tegnMatte(kolonne);
}

function vedleggEl(v) {
  if (v.type === 'bilde') return h('a', { class: 'vedlegg-bilde', href: '/api/vedlegg/' + v.id, target: '_blank', rel: 'noopener' }, h('img', { src: '/api/vedlegg/' + v.id, alt: v.navn, loading: 'lazy' }));
  return h('span', { class: 'vedlegg-fil' }, ik('fil'), h('span', {}, h('b', {}, v.navn), h('small', {}, /pdf/.test(v.mime) ? 'PDF' : 'Tekst')));
}

function meldingEl(m, sist) {
  if (m.rolle === 'bruker') {
    return h('article', { class: 'melding bruker', 'data-id': m.id },
      m.vedlegg && m.vedlegg.length ? h('div', { class: 'vedlegg-rad' }, ...m.vedlegg.map(vedleggEl)) : null,
      m.innhold ? h('div', { class: 'boble' }, m.innhold) : null,
      h('div', { class: 'handlinger' },
        h('button', { class: 'ikonknapp liten', title: 'Kopier', 'aria-label': 'Kopier', 'data-handling': 'kopier' }, ik('kopier')),
        h('button', { class: 'ikonknapp liten', title: 'Rediger', 'aria-label': 'Rediger', 'data-handling': 'rediger' }, ik('blyant'))));
  }
  const el = h('article', { class: 'melding assistent', 'data-id': m.id },
    h('div', { class: 'avsender' }, h('span', { class: 'glimt-prikk' }, h('img', { src: '/merke.svg', alt: '', width: 24, height: 24 })), h('span', {}, (m.modell || '').replace(/:latest$/, ''))),
    h('details', { class: 'tenking', hidden: !m.tenking }, h('summary', {}, ik('hjerne', 'ik liten'), h('span', { class: 'tenk-tittel' }, 'Tenkte'), ik('ned', 'ik liten pil')), h('div', { class: 'tenk-tekst' }, m.tenking || '')),
    h('div', { class: 'innhold md', html: markdown(m.innhold) }),
    m.feil ? feilEl(m.feil) : null,
    m.info && m.info.stoppet ? h('p', { class: 'stoppet' }, 'Stoppet') : null,
    h('div', { class: 'handlinger' },
      h('button', { class: 'ikonknapp liten', title: 'Kopier', 'aria-label': 'Kopier', 'data-handling': 'kopier' }, ik('kopier')),
      sist ? h('button', { class: 'ikonknapp liten', title: 'Generer på nytt', 'aria-label': 'Generer på nytt', 'data-handling': 'pa-nytt' }, ik('gjenta')) : null,
      m.info && m.info.tokPerS ? h('span', { class: 'statistikk', title: `${m.info.tokensInn} tokens inn, ${m.info.tokensUt} ut` }, `${String(m.info.tokPerS).replace('.', ',')} tokens/s`) : null));
  return el;
}

function feilEl(tekst) {
  return h('div', { class: 'feilboks' }, ik('info'), h('div', {}, h('p', {}, tekst),
    h('div', { class: 'knapper venstre' }, h('button', { class: 'knapp liten', 'data-handling': 'pa-nytt' }, ik('gjenta', 'ik liten'), 'Prøv igjen'),
      S.bruker.rolle === 'admin' && /Ollama/.test(tekst) ? h('button', { class: 'knapp liten', onclick: () => innstillinger('ollama') }, 'Ollama-innstillingene') : null)));
}

async function klikkISamtale(e) {
  const kk = e.target.closest('.kopier-kode');
  if (kk) {
    const kode = document.getElementById(kk.dataset.kopier);
    if (kode && await kopier(kode.textContent)) { kk.classList.remove('kopiert'); void kk.offsetWidth; kk.classList.add('kopiert'); kk.querySelector('span').textContent = 'Kopiert'; setTimeout(() => { kk.classList.remove('kopiert'); kk.querySelector('span').textContent = 'Kopier'; }, 1600); }
    return;
  }
  const b = e.target.closest('[data-handling]');
  if (!b) return;
  const el = b.closest('.melding'), m = S.meldinger.find((x) => x.id === el?.dataset.id);
  const h0 = b.dataset.handling;
  if (h0 === 'kopier' && m) { if (await kopier(m.innhold)) { b.innerHTML = IKON.hake; b.classList.add('kopiert'); setTimeout(() => { b.innerHTML = IKON.kopier; b.classList.remove('kopiert'); }, 1400); } }
  if (h0 === 'pa-nytt' && !S.skriver) send({ handling: 'pa-nytt' });
  if (h0 === 'rediger' && m && !S.skriver) rediger(el, m);
}

function rediger(el, m) {
  const felt = h('textarea', { class: 'rediger-felt', rows: 3 });
  felt.value = m.innhold;
  const avbryt = () => el.replaceWith(meldingEl(m, false));
  const ok = () => { const t = felt.value.trim(); if (!t && !(m.vedlegg || []).length) return; send({ handling: 'rediger', meldingId: m.id, innhold: t }); };
  felt.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ok(); } if (e.key === 'Escape') avbryt(); });
  el.replaceChildren(h('div', { class: 'rediger' }, felt, h('div', { class: 'knapper' }, h('button', { class: 'knapp', onclick: avbryt }, 'Avbryt'), h('button', { class: 'knapp gull', onclick: ok }, 'Send'))));
  felt.focus(); felt.style.height = Math.min(felt.scrollHeight, 400) + 'px';
}

// ── skrivefeltet ────────────────────────────────────────────────────────────
function byggSkrivefelt() {
  const felt = h('textarea', { id: 'skrivefelt', rows: 1, placeholder: 'Spør Glimt om hva som helst', 'aria-label': 'Melding',
    oninput: vokst,
    onkeydown: (e) => {
      const medEnter = S.bruker.valg.sendMedEnter !== false;
      if (e.key === 'Enter' && !e.isComposing && ((medEnter && !e.shiftKey) || (!medEnter && (e.metaKey || e.ctrlKey)))) { e.preventDefault(); sendFraFelt(); }
    },
    onpaste: (e) => { const filer = [...(e.clipboardData?.files || [])]; if (filer.length) { e.preventDefault(); lastOppFiler(filer); } } });
  const fil = h('input', { type: 'file', multiple: true, hidden: true, accept: 'image/*,.pdf,.txt,.md,.csv,.json,.xml,.html,.css,.js,.ts,.py,.go,.rs,.java,.kt,.swift,.c,.h,.cpp,.sh,.sql,.yaml,.yml,.toml,.ini,.log,.tex',
    onchange: (e) => { lastOppFiler([...e.target.files]); e.target.value = ''; } });
  $('#skriv-omraade').replaceChildren(
    h('form', { class: 'skriveboks', id: 'skriveboks', onsubmit: (e) => { e.preventDefault(); sendFraFelt(); } },
      h('div', { class: 'vedlegg-liste', id: 'vedlegg-liste' }),
      felt,
      h('div', { class: 'skrive-rad' },
        h('button', { type: 'button', class: 'ikonknapp', title: 'Legg ved bilder eller filer', 'aria-label': 'Legg ved bilder eller filer', onclick: () => fil.click() }, ik('binders')),
        h('button', { type: 'button', class: 'brikke', id: 'tenk-brikke', hidden: true, onclick: byttTenk }, ik('hjerne', 'ik liten'), h('span', {}, 'Tenk')),
        h('span', { class: 'fyll' }),
        h('button', { type: 'submit', class: 'send', id: 'send', 'aria-label': 'Send' }, ik('send'))),
      fil),
    h('p', { class: 'fot' }, 'Glimt kjører på din egen Ollama. Svarene kan være feil, så sjekk det som er viktig.'));
}
function vokst() { const f = $('#skrivefelt'); f.style.height = 'auto'; f.style.height = Math.min(f.scrollHeight, window.innerHeight * 0.4) + 'px'; oppdaterSkrivefelt(); }

async function oppdaterSkrivefelt() {
  const send = $('#send');
  if (!send) return;
  const klar = S.vedlegg.every((v) => v.id || v.feil) && ($('#skrivefelt').value.trim() || S.vedlegg.some((v) => v.id));
  // Ikonet byttes bare når tilstanden endres, så det kan tone over uten å blafre for hvert tastetrykk.
  const tilstand = S.skriver ? 'stopp' : 'send';
  if (send.dataset.tilstand !== tilstand) {
    if (send.dataset.tilstand) { send.classList.remove('bytter'); void send.offsetWidth; send.classList.add('bytter'); }
    send.dataset.tilstand = tilstand;
    send.classList.toggle('stopp', S.skriver);
    send.innerHTML = S.skriver ? IKON.stopp : IKON.send;
  }
  send.setAttribute('aria-label', S.skriver ? 'Stopp' : 'Send');
  send.title = S.skriver ? 'Stopp svaret' : 'Send';
  send.disabled = !S.skriver && !klar;
  const modell = valgtModell(), ev = await evnerFor(modell);
  const brikke = $('#tenk-brikke');
  if (modell !== valgtModell()) return;
  brikke.hidden = !ev.includes('thinking') || iSkjoldlab();
  const valg = S.samtale ? S.samtale.valg : S.ny.valg;
  const på = (valg.tenk ?? S.bruker.valg.tenk) !== false;
  brikke.classList.toggle('på', på);
  brikke.setAttribute('aria-pressed', på ? 'true' : 'false');
  brikke.title = på ? 'Modellen tenker før den svarer (trykk for å slå av)' : 'Tenking er av (trykk for å slå på)';
}
async function byttTenk() {
  const valg = S.samtale ? S.samtale.valg : S.ny.valg;
  const ny = !((valg.tenk ?? S.bruker.valg.tenk) !== false);
  valg.tenk = ny;
  if (S.samtale) api('PATCH', '/api/samtaler/' + S.samtale.id, { valg: { tenk: ny } }).catch((x) => melding(x.message, 'feil'));
  oppdaterSkrivefelt();
}

// Vedlegg: bilder til modeller med syn, tekst og PDF som kontekst.
async function lastOppFiler(filer) {
  for (const f of filer.slice(0, 10)) {
    const v = { navn: f.name, type: f.type.startsWith('image/') ? 'bilde' : 'tekst', mime: f.type, url: f.type.startsWith('image/') ? URL.createObjectURL(f) : '', laster: true };
    S.vedlegg.push(v); tegnVedlegg();
    if (f.size > 20 * 1024 * 1024) { v.laster = false; v.feil = 'Større enn 20 MB'; tegnVedlegg(); continue; }
    try {
      const data = await new Promise((ok, nei) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => nei(new Error('Kunne ikke lese fila')); r.readAsDataURL(f); });
      const r = await api('POST', '/api/vedlegg', { navn: f.name, mime: f.type, data });
      Object.assign(v, r.vedlegg, { laster: false });
      if (v.type === 'bilde') {
        const ev = await evnerFor(valgtModell());
        if (!ev.includes('vision')) melding(`«${valgtModell()}» kan ikke lese bilder. Velg en modell med «Syn» før du sender.`);
      }
    } catch (x) { v.laster = false; v.feil = x.message; melding(x.message, 'feil'); }
    tegnVedlegg();
  }
}
function tegnVedlegg() {
  const l = $('#vedlegg-liste');
  l.replaceChildren(...S.vedlegg.map((v, i) => h('div', { class: 'vedlegg-brikke' + (v.vist ? '' : ' ny') + (v.feil ? ' feil' : '') + (v.laster ? ' laster' : ''), title: v.feil || v.navn },
    v.url ? h('img', { src: v.url, alt: '' }) : h('span', { class: 'fil-ik' }, ik('fil')),
    h('span', { class: 'vedlegg-navn' }, h('b', {}, v.navn), h('small', {}, v.feil ? v.feil : v.laster ? 'Laster opp …' : v.type === 'bilde' ? 'Bilde' : v.tegn ? `${v.tegn.toLocaleString('nb-NO')} tegn` : 'Tekst')),
    h('button', { type: 'button', class: 'fjern', 'aria-label': 'Fjern ' + v.navn, onclick: (e) => {
      const brikke = e.currentTarget.closest('.vedlegg-brikke');
      S.vedlegg.splice(S.vedlegg.indexOf(v), 1); if (v.url) URL.revokeObjectURL(v.url);
      if (!brikke || roligBevegelse() || !brikke.animate) return tegnVedlegg();
      brikke.style.pointerEvents = 'none';
      brikke.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.96)' }], { duration: 150, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' }).finished.catch(() => {}).then(tegnVedlegg);
    } }, ik('lukk')))));
  S.vedlegg.forEach((v) => { v.vist = true; });
  l.hidden = !S.vedlegg.length;
  oppdaterSkrivefelt();
}
function oppsettDra() {
  const hoved = $('#hoved');
  let teller = 0;
  hoved.addEventListener('dragenter', (e) => { if ([...e.dataTransfer.types].includes('Files')) { teller++; hoved.classList.add('drar'); } });
  hoved.addEventListener('dragleave', () => { if (--teller <= 0) { teller = 0; hoved.classList.remove('drar'); } });
  hoved.addEventListener('dragover', (e) => e.preventDefault());
  hoved.addEventListener('drop', (e) => { e.preventDefault(); teller = 0; hoved.classList.remove('drar'); lastOppFiler([...e.dataTransfer.files]); });
}

function sendFraFelt() {
  if (S.skriver) return stopp();
  const f = $('#skrivefelt');
  const tekst = f.value.trim();
  if (S.vedlegg.some((v) => v.laster)) return melding('Vent til vedleggene er lastet opp.');
  const vedlegg = S.vedlegg.filter((v) => v.id);
  if (!tekst && !vedlegg.length) return;
  send({ handling: 'ny', innhold: tekst, vedlegg: vedlegg.map((v) => v.id) }, () => {
    f.value = ''; vokst();
    S.vedlegg.forEach((v) => v.url && URL.revokeObjectURL(v.url)); S.vedlegg = []; tegnVedlegg();
  });
}

// ── strømmingen ──────────────────────────────────────────────────────────────
function nærBunnen() { const s = $('#samtale'); return s.scrollHeight - s.scrollTop - s.clientHeight < 120; }
function tilBunnen(tving = false, mykt = false) {
  const s = $('#samtale');
  if (!(tving || nærBunnen())) return;
  // Knappen «Til bunnen» ruller mykt; under strømmingen hopper vi rett ned, så rullingen ikke kjemper mot teksten.
  if (mykt && !roligBevegelse()) s.scrollTo({ top: s.scrollHeight, behavior: 'smooth' }); else s.scrollTop = s.scrollHeight;
}

async function stopp() {
  const st = S.strøm;
  if (!st) return;
  st.stoppet = true;
  // Serveren stopper og sender det som er skrevet; virker ikke det, brytes forbindelsen.
  api('POST', `/api/samtaler/${st.id}/stopp`, {}).catch(() => {});
  setTimeout(() => { if (S.strøm === st) st.ac.abort(); }, 2000);
}

async function send(kropp, tømFelt = () => {}) {
  if (S.skriver) return;
  // Ny samtale: lag den først, med valgene som er gjort på den tomme siden.
  if (!S.samtale) {
    try {
      const r = await api('POST', '/api/samtaler', { modell: valgtModell(), personlighetId: S.ny.personlighetId, system: S.ny.system, valg: S.ny.valg });
      S.samtale = r.samtale; S.aktiv = r.samtale.id; S.meldinger = [];
      gåTil('/s/' + S.aktiv);
      $('#hoved').classList.remove('er-tom');
      tegnMeldinger();
    } catch (x) { return melding(x.message, 'feil'); }
  }
  const id = S.samtale.id;
  const kolonne = $('#samtale .kolonne') || (() => { tegnMeldinger(); return $('#samtale .kolonne'); })();
  // Generer på nytt: det siste svaret fjernes. Rediger: alt etter meldingen fjernes.
  if (kropp.handling === 'pa-nytt') {
    const sist = S.meldinger[S.meldinger.length - 1];
    if (sist && sist.rolle === 'assistent') { S.meldinger.pop(); fjernMyk(kolonne.lastElementChild); }
  }
  if (kropp.handling === 'rediger') {
    const i = S.meldinger.findIndex((m) => m.id === kropp.meldingId);
    S.meldinger = S.meldinger.slice(0, i);
    [...kolonne.children].slice(i).forEach((e) => e.remove());
  }
  kolonne.querySelectorAll('[data-handling="pa-nytt"].ikonknapp').forEach((b) => b.remove());

  const st = { id, ac: new AbortController(), løsne: false, stoppet: false };
  S.strøm = st; S.skriver = true; oppdaterSkrivefelt();
  let r;
  try {
    r = await fetch(`/api/samtaler/${id}/svar`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...kropp, modell: S.samtale.modell || valgtModell() }), signal: st.ac.signal });
  } catch (x) {
    S.strøm = null; S.skriver = false; oppdaterSkrivefelt();
    return melding('Fikk ikke kontakt med Skjold Glimt. Sjekk nettet og prøv igjen.', 'feil');
  }
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    S.strøm = null; S.skriver = false; oppdaterSkrivefelt();
    if (kropp.handling !== 'ny') åpneSamtale(id, false);
    if (r.status === 401) return visInnlogging();
    return melding(d.feil || `Feil ${r.status}`, 'feil');
  }
  tømFelt();

  let el = null, m = null, tegnPlanlagt = false, tenkStart = 0, tenkSlutt = 0;
  const tegn = () => {
    tegnPlanlagt = false;
    if (!el || st.løsne) return;
    const inn = el.querySelector('.innhold');
    inn.innerHTML = markdown(m.innhold) + (S.skriver ? '<span class="markør"></span>' : '');
    tegnMatte(inn);
    const tk = el.querySelector('.tenking');
    if (m.tenking) {
      tk.hidden = false;
      tk.querySelector('.tenk-tekst').textContent = m.tenking;
      const tenker = S.skriver && !m.innhold;
      tk.classList.toggle('pågår', tenker);
      tk.querySelector('.tenk-tittel').textContent = tenker ? 'Tenker …' : `Tenkte${tenkSlutt && tenkStart ? ` i ${Math.max(1, Math.round((tenkSlutt - tenkStart) / 1000))} s` : ''}`;
    }
    tilBunnen();
  };
  const planlegg = () => { if (!tegnPlanlagt) { tegnPlanlagt = true; requestAnimationFrame(tegn); } };

  // Teller sekundene mens modellen lastes inn, til teksten kommer (da forsvinner .ko-tid).
  let lasterUr = null;
  const lasterTid = (boks) => {
    clearInterval(lasterUr);
    const fra = Date.now();
    lasterUr = setInterval(() => {
      const t = boks.isConnected && boks.querySelector('.ko-tid');
      if (!t) { clearInterval(lasterUr); lasterUr = null; return; }
      const s = Math.round((Date.now() - fra) / 1000);
      t.textContent = s >= 3 ? `${s} s` : '';
    }, 1000);
  };

  const behandle = (hd) => {
    if (st.løsne) return;
    if (hd.t === 'bruker') {
      S.meldinger.push(hd.melding);
      const ny = meldingEl(hd.melding, false); ny.classList.add('ny');
      kolonne.append(ny);
      tilBunnen(true);
    } else if (hd.t === 'start') {
      m = { ...hd.melding };
      S.meldinger.push(m);
      el = meldingEl(m, true);
      el.classList.add('skriver', 'ny');
      // Mens svaret lages: det levende Glimt-merket, som i Skjoldlab (tenker til teksten kommer, så svarer).
      el.querySelector('.glimt-prikk').innerHTML = glimt(22, 'tenker', { dark: true, label: 'Glimt tenker' });
      el.querySelector('.innhold').innerHTML = '<span class="venter"><i></i><i></i><i></i></span>';
      kolonne.append(el);
      tilBunnen(true);
    } else if (hd.t === 'ko') {
      // Skjoldlab bruker modellen: kallet står i kø der. Vis det, så det ikke ser ut som Glimt henger.
      if (el && !m.innhold && !m.tenking) {
        const prikker = '<span class="venter"><i></i><i></i><i></i></span>';
        el.querySelector('.innhold').innerHTML = hd.status === 'venter'
          ? `<span class="ko-status">${prikker} Venter på tur hos Skjoldlab …${hd.plass > 1 ? ` (${hd.plass - 1} foran)` : ''}</span>`
          : hd.kald
            // Modellen må lastes inn i minnet først. Det kan ta et minutt eller to for store modeller.
            ? `<span class="ko-status">${prikker} Laster inn modellen${m.modell ? ` ${esc(m.modell)}` : ''} … <span class="ko-tid"></span></span>`
            : prikker;
        lasterTid(el);
        tilBunnen();
      }
    } else if (hd.t === 'tenk') {
      if (!tenkStart) { tenkStart = Date.now(); el.querySelector('.tenking').open = true; }
      m.tenking += hd.d; planlegg();
    } else if (hd.t === 'tekst') {
      if (tenkStart && !tenkSlutt) { tenkSlutt = Date.now(); el.querySelector('.tenking').open = false; }
      if (!m.innhold) { setGlimt(el, 'svarer'); el.querySelector('.innhold').classList.add('tekst-inn'); }
      m.innhold += hd.d; planlegg();
    } else if (hd.t === 'ferdig' || hd.t === 'feil') {
      Object.assign(m, hd.melding);
      if (hd.t === 'feil') m.feil = hd.feil;
      if (tenkStart && !tenkSlutt) tenkSlutt = Date.now();
      S.skriver = false;
      const nytt = meldingEl(m, true);
      nytt.classList.add('ferdig-inn');
      if (hd.t === 'ferdig') ferdigMerke(nytt);
      if (m.tenking) { nytt.querySelector('.tenk-tittel').textContent = `Tenkte${tenkSlutt ? ` i ${Math.max(1, Math.round((tenkSlutt - tenkStart) / 1000))} s` : ''}`; }
      el.replaceWith(nytt); el = nytt;
      tegnMatte(nytt);
      tilBunnen();
    } else if (hd.t === 'tittel') {
      if (S.samtale && S.samtale.id === id) { S.samtale.tittel = hd.tittel; settTittel(); }
      hentSamtaler();
    }
  };

  const dek = new TextDecoder(); let buf = '';
  try {
    for await (const bit of r.body) {
      buf += dek.decode(bit, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { const linje = buf.slice(0, i); buf = buf.slice(i + 1); if (linje.trim()) behandle(JSON.parse(linje)); }
    }
  } catch (x) {
    if (!st.løsne && m && S.skriver) {
      // Forbindelsen ble brutt (eller stoppet): vis det vi har.
      S.skriver = false;
      m.info = { ...(m.info || {}), stoppet: true };
      const nytt = meldingEl(m, true); el.replaceWith(nytt); tegnMatte(nytt);
    }
  } finally {
    if (S.strøm === st) { S.strøm = null; S.skriver = false; }
    oppdaterSkrivefelt();
    if (!st.løsne) hentSamtaler();
  }
}

/** Svaret er ferdig: grønn ring og hake en liten stund, så det stille merket igjen. */
function ferdigMerke(el) {
  const p = el.querySelector('.glimt-prikk');
  if (!p) return;
  const img = p.firstChild;
  p.innerHTML = glimt(22, 'svarer', { dark: true });
  requestAnimationFrame(() => setGlimt(p, 'ferdig'));
  setTimeout(() => { if (p.isConnected) p.replaceChildren(img); }, 1600);
}

// ── valg for samtalen: personlighet, systemprompt, temperatur og kontekst ────
const KONTEKSTER = [0, 2048, 4096, 8192, 16384, 32768, 65536, 131072];
function temperaturFelt(verdi, endret) {
  const på = verdi !== null && verdi !== undefined;
  const tall = h('output', {}, på ? String(verdi).replace('.', ',') : 'Standard');
  const glid = h('input', { type: 'range', min: 0, max: 2, step: 0.05, value: på ? verdi : 0.8, 'aria-label': 'Temperatur', disabled: !på,
    oninput: (e) => { tall.textContent = String(e.target.value).replace('.', ','); endret(+e.target.value); } });
  const av = h('input', { type: 'checkbox', checked: på, onchange: (e) => { glid.disabled = !e.target.checked; tall.textContent = e.target.checked ? String(glid.value).replace('.', ',') : 'Standard'; endret(e.target.checked ? +glid.value : null); } });
  return h('div', { class: 'rad-felt' }, h('label', { class: 'bryter-tekst' }, av, h('span', {}, 'Egen temperatur')), glid, tall);
}
function kontekstFelt(verdi, endret) {
  const s = h('select', { 'aria-label': 'Kontekstlengde', onchange: (e) => endret(+e.target.value || null) },
    ...KONTEKSTER.map((k) => h('option', { value: k, selected: (verdi || 0) === k }, k ? k.toLocaleString('nb-NO') + ' tokens' : 'Standard (modellens)')));
  return s;
}

function samtaleValg() {
  const s = S.samtale, valg = { ...(s ? s.valg : S.ny.valg) };
  let pid = s ? s.personlighetId : S.ny.personlighetId, system = s ? s.system : S.ny.system;
  const lagre = async () => {
    if (s) {
      try {
        const r = await api('PATCH', '/api/samtaler/' + s.id, { personlighetId: pid, system, valg: { temperatur: valg.temperatur ?? null, kontekst: valg.kontekst ?? null } });
        S.samtale = r.samtale;
      } catch (x) { return melding(x.message, 'feil'); }
    } else S.ny = { ...S.ny, personlighetId: pid, system, valg };
    d.lukk();
    melding('Lagret for denne samtalen.');
  };
  const ta = h('textarea', { rows: 5, placeholder: 'F.eks. «Svar kort, og bruk punktlister.»', oninput: (e) => { system = e.target.value; } });
  ta.value = system || '';
  const d = dialog('Valg for samtalen', h('div', { class: 'dialog-innhold skjema' },
    h('label', {}, h('span', {}, 'Personlighet'), h('select', { onchange: (e) => { pid = e.target.value || null; } }, h('option', { value: '' }, 'Ingen'),
      ...S.personligheter.map((p) => h('option', { value: p.id, selected: p.id === pid }, p.navn)))),
    h('label', {}, h('span', {}, 'Instruksjoner for denne samtalen'), ta),
    h('details', { class: 'avansert', open: valg.temperatur != null || valg.kontekst != null }, h('summary', {}, 'Avansert'),
      h('div', { class: 'skjema' },
        h('div', {}, h('span', { class: 'etikett' }, 'Temperatur'), temperaturFelt(valg.temperatur ?? null, (v) => { valg.temperatur = v; }), h('small', { class: 'dempet' }, 'Lav gir mer presise svar, høy mer kreative.')),
        h('label', {}, h('span', {}, 'Kontekstlengde'), kontekstFelt(valg.kontekst, (v) => { valg.kontekst = v; }), h('small', { class: 'dempet' }, 'Hvor mye av samtalen modellen husker. Mer bruker mer minne på Ollama-serveren.')))),
    h('p', { class: 'liten dempet' }, 'Dine egne instruksjoner (Innstillinger) gjelder alle samtaler og kommer først.'),
    h('div', { class: 'knapper' }, h('button', { class: 'knapp', onclick: () => d.lukk() }, 'Avbryt'), h('button', { class: 'knapp gull', onclick: lagre }, 'Lagre'))));
}

// ── innstillinger ───────────────────────────────────────────────────────────
async function hentPersonligheter() { try { S.personligheter = (await api('GET', '/api/personligheter')).personligheter; } catch { S.personligheter = []; } }

function innstillinger(side = 'generelt') {
  const admin = S.bruker.rolle === 'admin';
  const sider = [['generelt', 'Generelt', 'innstillinger'], ['personligheter', 'Personligheter', 'maske'], ['skjoldlab', 'Glimt i Skjoldlab', 'stjerne'], ['minne', 'Minne', 'hjerne'], ['konto', 'Konto', 'bruker'],
    ...(admin ? [['ollama', 'Ollama', 'server'], ['brukere', 'Brukere', 'personer'], ['nokler', 'Tjenestenøkler', 'nøkkel'], ['cloud', 'Skjold Cloud', 'sky']] : [])];
  const innhold = h('div', { class: 'innst-innhold' });
  const nav = h('nav', { class: 'innst-nav' }, ...sider.map(([id, navn, ikon], i) => [admin && i === 5 ? h('h4', {}, 'Administrasjon') : null,
    h('button', { 'data-side': id, onclick: () => vis(id) }, ik(ikon), h('span', {}, navn))]).flat());
  const d = dialog('Innstillinger', h('div', { class: 'innst' }, nav, innhold), { bred: true });
  const vis = async (id) => {
    nav.querySelectorAll('button').forEach((b) => b.classList.toggle('aktiv', b.dataset.side === id));
    innhold.replaceChildren(h('p', { class: 'dempet' }, 'Henter …'));
    try { innhold.replaceChildren(await SIDER[id](d)); } catch (x) { innhold.replaceChildren(h('div', { class: 'feilboks' }, ik('info'), h('p', {}, x.message))); }
  };
  vis(sider.some(([id]) => id === side) ? side : 'generelt');
}

const lagreKnapp = (tekst, gjør) => {
  const b = h('button', { class: 'knapp gull', type: 'button', onclick: async () => {
    b.disabled = true;
    try { await gjør(); b.textContent = 'Lagret'; setTimeout(() => { b.textContent = tekst; }, 1500); } catch (x) { melding(x.message, 'feil'); } finally { b.disabled = false; }
  } }, tekst);
  return b;
};
const modellValg = (verdi, tomTekst = 'Ingen valgt') => h('select', {}, h('option', { value: '' }, tomTekst),
  ...S.modeller.filter((m) => !m.innbygging).map((m) => h('option', { value: m.navn, selected: m.navn === verdi }, m.navn)),
  verdi && !S.modeller.some((m) => m.navn === verdi) ? h('option', { value: verdi, selected: true }, verdi + ' (finnes ikke)') : null);

const SIDER = {
  async generelt() {
    const b = S.bruker, valg = { ...b.valg };
    const navn = h('input', { value: b.navn, maxlength: 80 });
    const instr = h('textarea', { rows: 6, placeholder: 'Hva skal Glimt vite om deg, og hvordan vil du ha svarene? F.eks. «Jeg heter Kari og driver med elektronikk. Svar kort, på norsk.»' });
    instr.value = b.instruksjoner || '';
    const modell = modellValg(valg.modell, `Serverens standard${S.standard ? ' (' + S.standard + ')' : ''}`);
    const enter = h('input', { type: 'checkbox', checked: valg.sendMedEnter !== false });
    const tenk = h('input', { type: 'checkbox', checked: valg.tenk !== false });
    return h('div', { class: 'skjema' }, h('h3', {}, 'Generelt'),
      h('label', {}, h('span', {}, 'Navnet ditt'), navn),
      h('label', {}, h('span', {}, 'Egne instruksjoner'), instr, h('small', { class: 'dempet' }, 'Sendes med i alle samtalene dine, før personligheten og instruksjonene for samtalen.')),
      h('label', {}, h('span', {}, 'Modell for nye samtaler'), modell),
      h('label', { class: 'bryter-tekst' }, tenk, h('span', {}, 'La modeller som kan tenke, tenke før de svarer')),
      h('label', { class: 'bryter-tekst' }, enter, h('span', {}, 'Send med Enter (Shift+Enter gir ny linje). Av: send med ⌘/Ctrl+Enter')),
      h('details', { class: 'avansert' }, h('summary', {}, 'Avansert'), h('div', { class: 'skjema' },
        h('div', {}, h('span', { class: 'etikett' }, 'Temperatur'), temperaturFelt(valg.temperatur ?? null, (v) => { valg.temperatur = v; })),
        h('label', {}, h('span', {}, 'Kontekstlengde'), kontekstFelt(valg.kontekst, (v) => { valg.kontekst = v; })))),
      h('div', { class: 'knapper' }, lagreKnapp('Lagre', async () => {
        const r = await api('PATCH', '/api/meg', { navn: navn.value, instruksjoner: instr.value, valg: { modell: modell.value, sendMedEnter: enter.checked, tenk: tenk.checked, temperatur: valg.temperatur ?? null, kontekst: valg.kontekst ?? null } });
        S.bruker = { ...S.bruker, ...r.bruker }; tegnMeg(); tegnModellvelger();
      })));
  },

  async personligheter() {
    await hentPersonligheter();
    const boks = h('div', { class: 'skjema' });
    const skjema = (p = { navn: '', prompt: '' }) => {
      const navn = h('input', { value: p.navn, placeholder: 'Navn, f.eks. «Kodehjelper»', maxlength: 60 });
      const prompt = h('textarea', { rows: 6, placeholder: 'Du er en erfaren utvikler. Svar med korte forklaringer og kode.' });
      prompt.value = p.prompt;
      return h('div', { class: 'kort' }, navn, prompt, h('div', { class: 'knapper' },
        p.id ? h('button', { class: 'knapp', onclick: async () => { if (await bekreft(`Slette «${p.navn}»?`, 'Samtalene som bruker den, beholder innholdet sitt.', 'Slett')) { await api('DELETE', '/api/personligheter/' + p.id); tegn(); } } }, 'Slett') : null,
        lagreKnapp(p.id ? 'Lagre' : 'Legg til', async () => {
          if (p.id) await api('PATCH', '/api/personligheter/' + p.id, { navn: navn.value, prompt: prompt.value });
          else await api('POST', '/api/personligheter', { navn: navn.value, prompt: prompt.value });
          tegn();
        })));
    };
    const tegn = async () => {
      await hentPersonligheter();
      boks.replaceChildren(h('h3', {}, 'Personligheter'), h('p', { class: 'dempet' }, 'Lagrede instruksjoner du kan velge for en samtale (knappen med glidebrytere øverst).'),
        ...S.personligheter.map((p) => h('details', { class: 'avansert' }, h('summary', {}, p.navn), skjema(p))),
        h('h4', {}, 'Ny personlighet'), skjema());
    };
    await tegn();
    return boks;
  },

  async skjoldlab() {
    const boks = h('div', { class: 'skjema' });
    const tegn = async () => {
      const st = S.skjoldlab = await api('GET', '/api/skjoldlab');
      tegnModellvelger();
      const tittel = h('h3', {}, 'Glimt i Skjoldlab');
      const intro = h('p', { class: 'dempet' }, 'Samme Glimt her og i Skjoldlab: samme minne, samme samtaler og samme personlighet. Samtalene og minnet bor i Skjoldlab. Økonomi og helse forlater aldri Skjoldlab, og svarene lages uten verktøy.');
      if (!st.tilgjengelig) return boks.replaceChildren(tittel, intro, h('div', { class: 'feilboks' }, ik('info'), h('div', {}, h('b', {}, 'Ikke satt opp'),
        h('p', {}, 'Admin peker Ollama-adressen på Skjoldlab (…/api/ai/ollama) med en tjenestenøkkel, og gir nøkkelen rettigheten «Glimt for brukere» i Skjoldlab.'),
        S.bruker.rolle === 'admin' ? h('button', { class: 'knapp liten', onclick: () => innstillinger('ollama') }, 'Åpne Ollama-innstillingene') : null)));
      if (!st.koblet) {
        const kode = h('input', { placeholder: 'ABCD-EFGH', autocapitalize: 'characters', autocomplete: 'one-time-code', maxlength: 9, 'aria-label': 'Kode fra Skjoldlab' });
        return boks.replaceChildren(tittel, intro,
          h('div', { class: 'status-rad' }, h('span', { class: 'prikk grå' }), h('div', {}, h('b', {}, 'Ikke koblet'), h('small', { class: 'dempet' }, 'Slå på «La Skjold Glimt bruke Glimt-minnet og samtalene mine» i Skjoldlab først: Innstillinger → Konto og sikkerhet → Skjold Glimt.'))),
          st.skjoldKonto ? h('div', { class: 'knapper venstre' }, lagreKnapp('Koble til med Skjold-kontoen', async () => { await api('POST', '/api/skjoldlab/koble', {}); await tegn(); oppdaterAlt(); })) : null,
          h('label', {}, h('span', {}, st.skjoldKonto ? 'Eller bruk en kode fra Skjoldlab' : 'Kode fra Skjoldlab (Konto og sikkerhet → Skjold Glimt → Lag kode)'), kode),
          h('div', { class: 'knapper venstre' }, lagreKnapp('Koble til med kode', async () => { await api('POST', '/api/skjoldlab/koble', { kode: kode.value }); await tegn(); oppdaterAlt(); })));
      }
      const g = st.glimt || {};
      const aktiv = h('input', { type: 'checkbox', checked: st.aktiv });
      aktiv.addEventListener('change', async () => { try { await api('PATCH', '/api/skjoldlab', { aktiv: aktiv.checked }); await tegn(); oppdaterAlt(); } catch (x) { melding(x.message, 'feil'); } });
      const figur = h('select', { 'aria-label': 'Figur' }, ...(st.figurer || []).map((f) => h('option', { value: f.id, selected: f.id === g.figur }, f.navn)));
      const tone = h('select', { 'aria-label': 'Tone' }, ...(st.toner || []).map((t) => h('option', { value: t.id, selected: t.id === g.tone }, t.navn)));
      boks.replaceChildren(tittel, intro,
        h('div', { class: 'status-rad' }, h('span', { class: 'prikk ' + (st.feil ? 'rød' : st.aktiv ? 'grønn' : 'grå') }),
          h('div', {}, h('b', {}, `Koblet til Glimt i Skjoldlab som ${st.navn || 'deg'}`), h('small', { class: 'dempet' }, st.feil || `${st.via === 'skjold' ? 'Med Skjold-kontoen' : 'Med kode'}${st.aktiv ? '' : ' · slått av her'}`))),
        h('label', { class: 'bryter-tekst' }, aktiv, h('span', {}, 'Bruk Glimt i Skjoldlab. Av: nye samtaler er bare her i Skjold Glimt, som før.')),
        ...(st.glimt ? [h('h4', {}, 'Personligheten'), h('div', { class: 'to-kol' }, h('label', {}, h('span', {}, 'Figur'), figur), h('label', {}, h('span', {}, 'Tone'), tone)),
          h('small', { class: 'dempet' }, 'Lagres i Skjoldlab, så Glimt er lik begge steder.'),
          h('div', { class: 'knapper venstre' }, lagreKnapp('Lagre', async () => { await api('PATCH', '/api/skjoldlab', { figur: figur.value, tone: tone.value }); await tegn(); }))] : []),
        h('div', { class: 'knapper venstre' }, h('button', { class: 'knapp fare', onclick: async () => { if (await bekreft('Koble fra Glimt i Skjoldlab?', 'Samtalene og minnet blir i Skjoldlab. Her ser du bare de lokale samtalene igjen.', 'Koble fra')) { try { await api('DELETE', '/api/skjoldlab'); } catch (x) { melding(x.message, 'feil'); } await tegn(); oppdaterAlt(); } } }, 'Koble fra')));
    };
    const oppdaterAlt = () => { hentSamtaler(); if (S.aktiv && S.aktiv.startsWith('sl-') && !(S.skjoldlab && S.skjoldlab.aktiv)) nySamtale(); };
    await tegn();
    return boks;
  },

  async minne() {
    const boks = h('div', { class: 'skjema' });
    const tegn = async () => {
      let m;
      try { m = await api('GET', '/api/minne'); } catch (x) {
        return boks.replaceChildren(h('h3', {}, 'Minne'), h('div', { class: 'feilboks' }, ik('info'), h('div', {}, h('b', {}, 'Minnet er i Skjoldlab'), h('p', {}, x.message),
          h('button', { class: 'knapp liten', onclick: () => innstillinger('skjoldlab') }, 'Åpne Glimt i Skjoldlab'))));
      }
      const ny = h('input', { placeholder: 'F.eks. «Hunden heter Bamse»', maxlength: 1000, 'aria-label': 'Nytt minne' });
      const rad = (p) => {
        const felt = h('input', { value: p.tekst, maxlength: 1000, 'aria-label': 'Minne', disabled: p.bareLes });
        return h('div', { class: 'bruker-rad' }, h('div', { class: 'fyll' }, felt, h('small', { class: 'dempet' }, p.kilde + (p.bareLes ? ' · endres i Skjoldlab' : ''))),
          p.bareLes ? null : lagreKnapp('Lagre', async () => { await api('PATCH', '/api/minne/' + p.id, { tekst: felt.value }); }),
          h('button', { class: 'ikonknapp', 'aria-label': 'Glem ' + p.tekst, title: 'Glem', onclick: async () => { if (await bekreft('Glemme dette?', p.tekst, 'Glem')) { try { await api('DELETE', '/api/minne/' + p.id); } catch (x) { melding(x.message, 'feil'); } tegn(); } } }, ik('søppel')));
      };
      boks.replaceChildren(h('h3', {}, 'Minne'),
        h('p', { class: 'dempet' }, 'Det Glimt husker om deg. Det er det samme minnet som i Skjoldlab, og endringer her gjelder begge steder. Skriv «husk at …» i en samtale, så havner det her.'),
        h('div', { class: 'tabell-liste' }, ...(m.punkter.length ? m.punkter.map(rad) : [h('p', { class: 'dempet' }, 'Glimt husker ingenting om deg ennå.')])),
        m.holdtTilbake ? h('p', { class: 'liten dempet' }, `${m.holdtTilbake} ${m.holdtTilbake === 1 ? 'punkt' : 'punkter'} om økonomi, helse eller hemmeligheter vises bare i Skjoldlab.`) : null,
        h('h4', {}, 'Husk noe nytt'), h('div', { class: 'to-kol' }, ny, lagreKnapp('Husk', async () => {
          const r = await api('POST', '/api/minne', { tekst: ny.value });
          if (r.holdtTilbake) melding('Lagret i Skjoldlab. Det vises ikke her, fordi det handler om økonomi, helse eller hemmeligheter.');
          ny.value = ''; tegn();
        })));
    };
    await tegn();
    return boks;
  },

  async konto() {
    const b = S.bruker;
    const gammel = h('input', { type: 'password', autocomplete: 'current-password' });
    const ny = h('input', { type: 'password', autocomplete: 'new-password', minlength: 8 });
    return h('div', { class: 'skjema' }, h('h3', {}, 'Konto'),
      h('dl', { class: 'fakta' }, h('dt', {}, 'Brukernavn'), h('dd', {}, b.brukernavn), h('dt', {}, 'Rolle'), h('dd', {}, b.rolle === 'admin' ? 'Administrator' : 'Bruker'),
        h('dt', {}, 'Innlogget med'), h('dd', {}, b.via === 'skjold' ? 'Skjold' : 'Passord'), b.epost ? [h('dt', {}, 'E-post'), h('dd', {}, b.epost)] : null),
      h('h4', {}, b.harPassord ? 'Bytt passord' : 'Sett et passord'),
      b.harPassord ? h('label', {}, h('span', {}, 'Nåværende passord'), gammel) : null,
      h('label', {}, h('span', {}, 'Nytt passord (minst 8 tegn)'), ny),
      h('div', { class: 'knapper' }, lagreKnapp('Lagre passordet', async () => { await api('POST', '/api/meg/passord', { gammelt: gammel.value, nytt: ny.value }); gammel.value = ny.value = ''; S.bruker.harPassord = true; })));
  },

  async ollama() {
    const [i, st] = await Promise.all([api('GET', '/api/admin/innstillinger'), api('GET', '/api/admin/status')]);
    const urler = h('textarea', { rows: 2, placeholder: i.ollamaUrlerMiljo.join(', ') || 'http://192.168.1.20:11434' });
    urler.value = i.ollamaUrler.join(', ');
    const standard = modellValg(i.standardModell, i.standardModellMiljo ? `Fra miljøet (${i.standardModellMiljo})` : 'Den første modellen');
    const tittel = modellValg(i.tittelModell, 'Samme som samtalen');
    const keep = h('input', { value: i.keepAlive, placeholder: 'Ollamas standard (5m)' });
    // Nøkkelen vises aldri: feltet er tomt, og «SATT» sier at en er lagret. Tomt felt ved lagring beholder den.
    const nokkel = h('input', { type: 'password', autocomplete: 'new-password', spellcheck: 'false', placeholder: i.ollamaNokkelSatt ? 'Lagret – skriv en ny for å bytte' : i.ollamaNokkelMiljo ? 'Fra miljøet (OLLAMA_NOKKEL)' : 'skl_… (tjenestenøkkel fra Skjoldlab)' });
    let fjernNokkel = false;
    const status = h('div', { class: 'statusliste' });
    const viaTekst = (x) => (x.via === 'skjoldlab' ? 'Via Skjoldlab (kø, Skjoldlab går foran)' : 'Rett til Ollama');
    const tegnStatus = (s) => status.replaceChildren(...(s.servere.length ? s.servere.map((x) => h('div', { class: 'status-rad' }, h('span', { class: 'prikk ' + (x.ok ? 'grønn' : 'rød') }),
      h('div', {}, h('b', {}, x.url), h('small', { class: 'dempet' }, x.ok ? `${viaTekst(x)} · Ollama ${x.versjon} · ${x.antall} modeller · ${x.ms} ms` : `${viaTekst(x)} · ${x.feil}`)))) : [h('p', { class: 'dempet' }, 'Ingen adresse er satt.')]));
    tegnStatus(st);
    return h('div', { class: 'skjema' }, h('h3', {}, 'Ollama'),
      h('div', {}, h('span', { class: 'etikett' }, 'Status'), status),
      h('label', {}, h('span', {}, 'Adresser (flere skilles med komma)'), urler,
        h('small', { class: 'dempet' }, i.ollamaUrlerMiljo.length ? `Tom: bruker OLLAMA_URL fra miljøet (${i.ollamaUrlerMiljo.join(', ')}).` : 'OLLAMA_URL er ikke satt i miljøet.',
          ' Svarer ikke den første, prøves neste. Husk OLLAMA_HOST=0.0.0.0 på Ollama-serveren.')),
      h('label', {}, h('span', {}, 'Nøkkel til Ollama', i.ollamaNokkelSatt ? h('i', { class: 'merke-satt' }, ' SATT') : null), nokkel,
        h('small', { class: 'dempet' }, 'Anbefalt: pek adressen på Skjoldlab (f.eks. http://192.168.1.20:3000/api/ai/ollama) og lim inn en tjenestenøkkel derfra ',
          '(Skjoldlab: Innstillinger → Glimt og AI → AI → Tjenester). Da går Glimt i samme kø som Skjoldlab, og Skjoldlab får modellen først. ',
          'Rett mot Ollama trengs ingen nøkkel. Nøkkelen lagres på serveren og sendes aldri til nettleseren.'),
        i.ollamaNokkelSatt ? h('button', { class: 'knapp liten', type: 'button', onclick: (e) => { fjernNokkel = true; nokkel.value = ''; nokkel.placeholder = 'Fjernes når du lagrer'; e.target.disabled = true; } }, 'Fjern nøkkelen') : null),
      h('label', {}, h('span', {}, 'Standardmodell'), standard),
      h('label', {}, h('span', {}, 'Modell for titler'), tittel, h('small', { class: 'dempet' }, 'En liten, rask modell gir titler fortere.')),
      h('label', {}, h('span', {}, 'Hold modellen i minnet'), keep, h('small', { class: 'dempet' }, 'F.eks. 30m, 2h eller -1 (alltid). Tom: Ollamas standard.')),
      h('div', { class: 'knapper' },
        h('button', { class: 'knapp', onclick: async () => { status.replaceChildren(h('p', { class: 'dempet' }, 'Tester …')); tegnStatus(await api('GET', '/api/admin/status')); } }, 'Test tilkoblingen'),
        lagreKnapp('Lagre', async () => {
          const ny = { ollamaUrler: urler.value, standardModell: standard.value, tittelModell: tittel.value, keepAlive: keep.value };
          if (nokkel.value.trim()) ny.ollamaNokkel = nokkel.value.trim(); else if (fjernNokkel) ny.ollamaNokkel = '';
          await api('PUT', '/api/admin/innstillinger', ny);
          nokkel.value = '';
          tegnStatus(await api('GET', '/api/admin/status'));
          S.evner = {}; await hentModeller(true);
        })));
  },

  async brukere() {
    const boks = h('div', { class: 'skjema' });
    const tegn = async () => {
      const { brukere } = await api('GET', '/api/admin/brukere');
      const bn = h('input', { placeholder: 'Brukernavn', autocapitalize: 'none' }), nv = h('input', { placeholder: 'Navn' }), pw = h('input', { type: 'password', placeholder: 'Passord (minst 8 tegn)', autocomplete: 'new-password' });
      const rolle = h('select', {}, h('option', { value: 'bruker' }, 'Bruker'), h('option', { value: 'admin' }, 'Administrator'));
      boks.replaceChildren(h('h3', {}, 'Brukere'), h('p', { class: 'dempet' }, 'Hver bruker har sine egne samtaler. Med Skjold Cloud kan de du deler serveren med, logge inn med Skjold.'),
        h('div', { class: 'tabell-liste' }, ...brukere.map((u) => h('div', { class: 'bruker-rad' },
          u.bilde ? h('img', { class: 'avatar', src: u.bilde, alt: '' }) : h('span', { class: 'avatar' }, initialer(u.navn)),
          h('div', { class: 'fyll' }, h('b', {}, u.navn), h('small', { class: 'dempet' }, `${u.brukernavn}${u.skjold ? ' · Skjold' : ''}${u.rolle === 'admin' ? ' · Administrator' : ''}`)),
          h('button', { class: 'ikonknapp', 'aria-label': 'Valg for ' + u.navn, onclick: (e) => åpneMeny(e.currentTarget, [
            { ikon: 'personer', tekst: u.rolle === 'admin' ? 'Gjør til vanlig bruker' : 'Gjør til administrator', gjør: async () => { try { await api('PATCH', '/api/admin/brukere/' + u.id, { rolle: u.rolle === 'admin' ? 'bruker' : 'admin' }); tegn(); } catch (x) { melding(x.message, 'feil'); } } },
            { ikon: 'lås', tekst: 'Sett nytt passord', gjør: () => nyttPassord(u) },
            ...(u.id !== S.bruker.id ? [{ ikon: 'søppel', tekst: 'Slett', fare: true, gjør: async () => { if (await bekreft(`Slette ${u.navn}?`, 'Alle samtalene til brukeren slettes også.', 'Slett')) { try { await api('DELETE', '/api/admin/brukere/' + u.id); tegn(); } catch (x) { melding(x.message, 'feil'); } } } }] : []),
          ]) }, ik('prikker'))))),
        h('h4', {}, 'Ny bruker'), h('div', { class: 'to-kol' }, bn, nv), h('div', { class: 'to-kol' }, pw, rolle),
        h('div', { class: 'knapper' }, lagreKnapp('Legg til', async () => { await api('POST', '/api/admin/brukere', { brukernavn: bn.value, navn: nv.value, passord: pw.value, rolle: rolle.value }); tegn(); })));
    };
    const nyttPassord = (u) => {
      const pw = h('input', { type: 'password', autocomplete: 'new-password' });
      const d = dialog('Nytt passord for ' + u.navn, h('div', { class: 'dialog-innhold skjema' }, h('label', {}, h('span', {}, 'Passord (minst 8 tegn)'), pw), h('p', { class: 'liten dempet' }, 'Brukeren logges ut overalt.'),
        h('div', { class: 'knapper' }, h('button', { class: 'knapp', onclick: () => d.lukk() }, 'Avbryt'), lagreKnapp('Lagre', async () => { await api('PATCH', '/api/admin/brukere/' + u.id, { passord: pw.value }); d.lukk(); }))));
      pw.focus();
    };
    await tegn();
    return boks;
  },

  async nokler() {
    const boks = h('div', { class: 'skjema' });
    const tegn = async (ny) => {
      const { nokler, fraMiljo } = await api('GET', '/api/admin/nokler');
      const navn = h('input', { placeholder: 'Navn, f.eks. «Skjold Notat»' });
      boks.replaceChildren(h('h3', {}, 'Tjenestenøkler'),
        h('p', { class: 'dempet' }, 'Andre Skjold-tjenester (som Skjold Notat) kan bruke Glimt i stedet for å snakke med Ollama direkte. De sender nøkkelen som «Authorization: Bearer …» til /api/v1/chat eller det OpenAI-kompatible /v1/chat/completions. Se glimt/docs/KONTRAKT.md.'),
        ny ? h('div', { class: 'ny-nokkel' }, h('b', {}, 'Kopier nøkkelen nå. Den vises bare denne ene gangen.'), h('code', {}, ny.nøkkel),
          h('button', { class: 'knapp liten', onclick: async (e) => { if (await kopier(ny.nøkkel)) e.target.textContent = 'Kopiert'; } }, 'Kopier')) : null,
        fraMiljo ? h('p', { class: 'liten dempet' }, 'GLIMT_TJENESTENOKKEL er også satt i miljøet.') : null,
        h('div', { class: 'tabell-liste' }, ...(nokler.length ? nokler.map((k) => h('div', { class: 'bruker-rad' }, ik('nøkkel'),
          h('div', { class: 'fyll' }, h('b', {}, k.navn), h('small', { class: 'dempet' }, `${k.start}… · ${k.sistBrukt ? 'sist brukt ' + new Date(k.sistBrukt).toLocaleString('nb-NO') + ` (${k.bruk} ganger)` : 'ikke brukt ennå'}`)),
          h('button', { class: 'knapp liten', onclick: async () => { if (await bekreft(`Slette «${k.navn}»?`, 'Tjenesten som bruker nøkkelen, mister tilgangen med en gang.', 'Slett')) { await api('DELETE', '/api/admin/nokler/' + k.id); tegn(); } } }, 'Slett')))
          : [h('p', { class: 'dempet' }, 'Ingen nøkler ennå.')])),
        h('h4', {}, 'Ny nøkkel'), h('div', { class: 'to-kol' }, navn, lagreKnapp('Lag nøkkel', async () => { const r = await api('POST', '/api/admin/nokler', { navn: navn.value }); tegn(r); })));
    };
    await tegn();
    return boks;
  },

  async cloud() {
    const boks = h('div', { class: 'skjema' });
    let tidtaker = null;
    const tegn = async () => {
      clearTimeout(tidtaker);
      if (!boks.isConnected && boks.dataset.vist) return;
      boks.dataset.vist = '1';
      const s = await api('GET', '/api/cloud');
      const nøkkel = h('input', { type: 'password', placeholder: 'skk_…', autocomplete: 'off' });
      boks.replaceChildren(h('h3', {}, 'Skjold Cloud'),
        h('p', { class: 'dempet' }, 'Koble Glimt til Skjold Cloud for «Logg inn med Skjold», appvelgeren med de andre Skjold-tjenestene og Skjold-adressen (https://glimt.skjold-lab.com) uten åpne porter.'),
        h('div', { class: 'status-rad' }, h('span', { class: 'prikk ' + (s.connected ? 'grønn' : s.state === 'venter' || s.state === 'kobler' ? 'gul' : 'grå') }),
          h('div', {}, h('b', {}, s.connected ? 'Koblet til' + (s.account && s.account.email ? ' som ' + s.account.email : '') : { av: 'Ikke koblet til', venter: 'Venter på Skjold Cloud', kobler: 'Kobler til …', ugyldig: 'Ugyldig nøkkel', feil: 'Feil' }[s.state] || s.state),
            h('small', { class: 'dempet' }, s.error || (s.remote && s.remote.url ? 'Skjold-adressen: ' + s.remote.url : s.connected ? 'Uten Skjold-adresse' : '')))),
        s.code && s.code.state === 'pending' ? h('div', { class: 'ny-nokkel' }, h('b', {}, 'Godkjenn koden i Skjold Cloud'), h('code', {}, s.code.user_code),
          s.code.verification_uri_complete ? h('a', { class: 'knapp liten', href: s.code.verification_uri_complete, target: '_blank', rel: 'noopener' }, 'Åpne Skjold Cloud') : null) : null,
        s.connected ? h('div', { class: 'knapper venstre' }, h('button', { class: 'knapp fare', onclick: async () => { if (await bekreft('Koble fra Skjold Cloud?', '«Logg inn med Skjold» og Skjold-adressen slutter å virke.', 'Koble fra')) { try { await api('DELETE', '/api/cloud'); } catch (x) { melding(x.message, 'feil'); } tegn(); } } }, 'Koble fra'))
          : [h('label', {}, h('span', {}, 'Koblingsnøkkel (fra hjem.skjold-lab.com/cloud → «Koble servere automatisk»)'), nøkkel),
            h('div', { class: 'knapper venstre' }, lagreKnapp('Koble til med nøkkel', async () => { await api('PUT', '/api/cloud/nokkel', { nokkel: nøkkel.value }); tegn(); }),
              h('button', { class: 'knapp', onclick: async () => { try { await api('POST', '/api/cloud/kode', {}); } catch (x) { melding(x.message, 'feil'); } tegn(); } }, 'Koble med kode'))]);
      if (s.code && s.code.state === 'pending' || s.state === 'kobler') tidtaker = setTimeout(tegn, 3000);
    };
    await tegn();
    return boks;
  },
};

// ── i gang ──────────────────────────────────────────────────────────────────
start();
