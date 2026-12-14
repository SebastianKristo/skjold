// Skjold Torden · web-appen. Ingen byggesteg og ingen avhengigheter.
// Fanene: Nå, Varsel (tabell og graf), Langtid (10 og 21 dager), Forhold, Kart og Sammenlign.
import { IKON, ik } from './ikoner.js';
import { symbol, dagKode } from './symboler.js';
import { værGraf, vindGraf, linjer, nowcastGraf, vindpil, klokke } from './graf.js';
import { lagKart, SKALA } from './kart.js';
import { lagAppvelgerKnapp } from './skjold-appvelger.js';
import { startHimmel, settHimmel, forhåndsvisHimmel, forhåndsvisning, VÆRTYPER, harTid } from './himmel.js';

// ── hjelpere ─────────────────────────────────────────────────────────────────
const $ = (s, r = document) => r.querySelector(s);
function h(tag, attr = {}, ...barn) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attr || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const b of barn.flat(Infinity)) if (b !== null && b !== undefined && b !== false) el.append(b instanceof Node ? b : document.createTextNode(String(b)));
  return el;
}
async function api(metode, sti, kropp) {
  const r = await fetch(sti, { method: metode, headers: kropp ? { 'content-type': 'application/json' } : {}, body: kropp ? JSON.stringify(kropp) : undefined, credentials: 'same-origin' });
  let j = {};
  try { j = await r.json(); } catch { /* tomt svar */ }
  if (!r.ok) { const e = new Error(j.feil || 'Noe gikk galt (' + r.status + ').'); e.status = r.status; throw e; }
  return j;
}
const grad = (v) => (v === null || v === undefined ? '–' : (Math.round(v) === 0 ? 0 : Math.round(v)) + '°');
const tempKlasse = (v) => (v < 0 ? 'kald' : 'varm');
const komma = (v, d = 1) => (v === null || v === undefined ? '–' : (Math.round(v * 10 ** d) / 10 ** d).toString().replace('.', ','));
const initialer = (n) => String(n || '?').trim().split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
const dato = (ms, tz, valg) => klokke(ms, tz, valg);
const tidHM = (ms, tz) => klokke(ms, tz, { hour: '2-digit', minute: '2-digit' });
const fraIso = (d, tz) => { const [å, m, dd] = d.split('-').map(Number); return Date.UTC(å, m - 1, dd, 12); };
const ukedag = (d) => new Intl.DateTimeFormat('nb-NO', { weekday: 'long', timeZone: 'UTC' }).format(fraIso(d));
const kortUkedag = (d) => new Intl.DateTimeFormat('nb-NO', { weekday: 'short', timeZone: 'UTC' }).format(fraIso(d)).replace('.', '');
const dagMnd = (d) => new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(fraIso(d));
const stor = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function ukenr(d) { const t = new Date(fraIso(d)); const dag = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - dag); const s = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - s) / 864e5 + 1) / 7); }
function dagNavn(d, tz) {
  const iDag = dato(Date.now(), tz, { year: 'numeric', month: '2-digit', day: '2-digit' }).split('.').reverse().join('-');
  if (d === iDag) return 'I dag';
  const iMorgen = new Date(fraIso(iDag) + 864e5).toISOString().slice(0, 10);
  if (d === iMorgen) return 'I morgen';
  return stor(ukedag(d));
}
function melding(tekst) {
  const v = h('div', { class: 'varsel', role: 'status' }, tekst);
  $('#varsler').append(v);
  setTimeout(() => v.remove(), 3500);
}

// ── tilstanden ───────────────────────────────────────────────────────────────
const STANDARD_STED = { id: '59.9133,10.7389', navn: 'Oslo', beskrivelse: 'By, Norge', land: 'NO', lat: 59.9133, lon: 10.7389, tz: 'Europe/Oslo' };
const FANER = [['nå', 'Nå', '/'], ['varsel', 'Varsel', '/varsel'], ['langtid', 'Langtid', '/langtid'], ['forhold', 'Forhold', '/forhold'], ['kart', 'Kart', '/kart'], ['sammenlign', 'Sammenlign', '/sammenlign']];
const S = { oppstart: null, bruker: null, sted: null, mine: [], data: {}, fane: 'nå', visning: 'tabell', langtid: 10, grafFelt: 'temp', obsFelt: 'temp', kart: null, kreditering: {} };
const KILDEFARGE = { met: 'var(--gull-lys)', ecmwf: '#7a8cff', icon: '#5fb3a1', gfs: '#e0705a', storm: '#b04a9a' };
const nøkkel = () => S.sted.lat + ',' + S.sted.lon;
const q = () => `lat=${S.sted.lat}&lon=${S.sted.lon}&tz=${encodeURIComponent(S.sted.tz || 'Europe/Oslo')}`;
async function hent(navn, sti) {
  const k = nøkkel() + ':' + navn;
  if (!S.data[k]) S.data[k] = api('GET', sti + '?' + q()).catch((e) => { delete S.data[k]; throw e; });
  return S.data[k];
}
const erFavoritt = () => S.mine.some((s) => s.id === S.sted.id);

// ── tema ─────────────────────────────────────────────────────────────────────
const mørkMedia = matchMedia('(prefers-color-scheme: light)');
function settTema() {
  const valg = (S.bruker && S.bruker.valg.tema) || 'auto';
  const lys = valg === 'lys' || (valg === 'auto' && mørkMedia.matches);
  document.documentElement.dataset.tema = lys ? 'lys' : 'mork';
  $('meta[name="theme-color"]').setAttribute('content', lys ? '#f4f3ef' : '#0b0b0c');
}
mørkMedia.addEventListener('change', settTema);

// ── oppstart, innlogging og oppsett ──────────────────────────────────────────
async function start() {
  let o;
  try { o = await api('GET', '/api/oppstart'); } catch (e) { return innSide('Får ikke kontakt', e.message, null); }
  S.oppstart = o; S.kreditering = o.kreditering || {};
  if (o.oppsett) return visOppsett(o);
  if (!o.bruker) return visInnlogging(o);
  S.bruker = o.bruker;
  settTema();
  try { S.mine = (await api('GET', '/api/steder/mine')).steder; } catch { S.mine = []; }
  S.sted = S.bruker.valg.sisteSted || S.mine[0] || STANDARD_STED;
  if (!S.sted.tz) S.sted.tz = 'Europe/Oslo';
  byggApp();
}

function feltMedIkon(ikon, attr) { const inp = h('input', attr); return { inp, el: h('label', { class: 'felt' }, ik(ikon), inp) }; }
function skjemaFeil(skjema, tekst) {
  skjema.querySelectorAll('.felt').forEach((f) => f.classList.toggle('feil', !!tekst));
  let l = skjema.querySelector('.feillinje');
  if (!l) { l = h('p', { class: 'feillinje' }); skjema.querySelector('.knapp-hvit, .knapp-kant').before(l); }
  l.replaceChildren(ik('info'), h('span', {}, tekst));
}
function innSide(tittel, undertekst, skjema, varm) {
  document.documentElement.dataset.tema = 'mork';
  document.body.replaceChildren(h('main', { class: 'inn-side' + (varm ? ' varm' : '') },
    h('div', { class: 'inn-glod', 'aria-hidden': 'true' }),
    h('div', { class: 'inn-merke' }, h('img', { src: '/icon.svg', alt: '', width: 40, height: 40 }), h('span', {}, h('small', {}, 'SKJOLD'), h('b', {}, 'Torden'))),
    h('div', { class: 'inn-innhold' }, h('h1', {}, tittel), h('p', {}, undertekst), skjema)));
}
const SKJOLD_MERKE = '<svg viewBox="0 0 169.12 117.65" aria-hidden="true"><rect x="0" width="22.06" height="58.82" rx="11.03" fill="currentColor"/><rect x="36.76" width="22.06" height="88.24" rx="11.03" fill="currentColor"/><rect x="73.53" width="22.06" height="117.65" rx="11.03" fill="currentColor"/><rect x="110.29" width="22.06" height="88.24" rx="11.03" fill="currentColor"/><rect x="147.06" width="22.06" height="58.82" rx="11.03" fill="currentColor"/></svg>';
const skjoldKnapp = (href, tittel = 'Logg inn med Skjold', sek = false) => h('a', { class: 'skjold-knapp' + (sek ? ' skjold-knapp--sekundaer' : ''), href, html: SKJOLD_MERKE }, h('span', {}, tittel));

function visInnlogging(o) {
  const navn = feltMedIkon('bruker', { autocomplete: 'username', placeholder: 'Brukernavn', required: true, autocapitalize: 'none' });
  const pw = feltMedIkon('lås', { type: 'password', autocomplete: 'current-password', placeholder: 'Passord', required: true });
  const knapp = h('button', { class: o.skjold ? 'knapp-kant' : 'knapp-hvit', type: 'submit' }, 'Logg inn');
  const skjema = h('form', { class: 'inn-skjema', onsubmit: async (e) => {
    e.preventDefault(); knapp.disabled = true;
    try { await api('POST', '/api/logg-inn', { brukernavn: navn.inp.value, passord: pw.inp.value }); location.reload(); }
    catch (x) { skjemaFeil(skjema, x.message); knapp.disabled = false; pw.inp.select(); }
  } },
  o.skjold ? skjoldKnapp('/api/auth/skjold/start?passkey=1&til=' + encodeURIComponent(location.pathname)) : null,
  o.skjold ? h('div', { class: 'skjold-eller' }, 'eller med brukernavn og passord') : null,
  navn.el, pw.el, knapp, h('p', { class: 'liten', style: 'color:#9a978f' }, 'Glemt passordet? Spør administratoren av serveren.'));
  innSide('Logg inn', 'Været for stedene dine, fra din egen server.', skjema, true);
  if (!o.skjold) navn.inp.focus();
}
// Førstegangsoppsettet. Med Skjold Cloud i installasjonen er «Sett opp med Skjold» øverst: er serveren allerede koblet
// (SKJOLD_CLOUD_KEY), går knappen rett til «Logg inn med Skjold». Ellers kobler den serveren til med kode først.
function visOppsett(o) {
  stoppKodeSjekk();
  if (!o.skjold && !o.skjoldOppsett) return visOppsettPassord(o, false);
  const skjema = h('div', { class: 'inn-skjema' },
    o.skjold ? skjoldKnapp('/api/auth/skjold/start?til=%2F', 'Sett opp med Skjold')
      : h('button', { class: 'skjold-knapp', type: 'button', html: SKJOLD_MERKE, onclick: () => visOppsettKode(o) }, h('span', {}, 'Sett opp med Skjold')),
    h('div', { class: 'skjold-eller' }, 'eller'),
    h('button', { class: 'knapp-kant', type: 'button', onclick: () => visOppsettPassord(o, true) }, 'Lag konto med passord'),
    h('p', { class: 'liten oppsett-hint' }, 'Med Skjold blir du administrator med Skjold-kontoen din, og «Logg inn med Skjold» settes opp av seg selv. Ingen nøkkel å lime inn.'));
  innSide('Sett opp Skjold Torden', 'Serveren er ny. Koble den til Skjold-kontoen din.', skjema, false);
}

let kodeSjekk = null;
function stoppKodeSjekk() { clearTimeout(kodeSjekk); kodeSjekk = null; }

/** «Sett opp med Skjold» uten nøkkel: serveren får en kode fra Skjold Cloud, eieren godkjenner den, og så logger eieren inn med Skjold. */
async function visOppsettKode(o) {
  stoppKodeSjekk();
  const boks = h('div', { class: 'kode-boks', 'aria-live': 'polite' }, h('span', { class: 'spinner liten-spinner' }));
  const åpne = h('a', { class: 'skjold-knapp', target: '_blank', rel: 'noopener', html: SKJOLD_MERKE, hidden: true }, h('span', {}, 'Godkjenn i Skjold Cloud'));
  const hjelp = h('p', { class: 'liten oppsett-hint' }, 'Henter en kode fra Skjold Cloud …');
  const status = h('p', { class: 'oppsett-status', role: 'status' });
  const avbryt = h('button', { class: 'knapp-kant', type: 'button', onclick: async () => {
    stoppKodeSjekk();
    try { await api('DELETE', '/api/oppsett/skjold', {}); } catch { /* serveren rydder selv */ }
    visOppsett(o);
  } }, 'Tilbake');
  const skjema = h('div', { class: 'inn-skjema' }, boks, åpne, hjelp, status, avbryt);
  innSide('Sett opp med Skjold', 'Godkjenn serveren med Skjold-kontoen din. Du blir administrator her.', skjema, true);

  const feil = (tekst, nyKode = true) => {
    stoppKodeSjekk();
    boks.replaceChildren(h('span', { class: 'kode-av' }, '— — —'));
    åpne.hidden = true;
    status.replaceChildren(h('span', { class: 'feillinje' }, ik('info'), h('span', {}, tekst)));
    if (nyKode) hjelp.replaceChildren(h('button', { class: 'lenkeknapp', type: 'button', onclick: () => visOppsettKode(o) }, 'Lag en ny kode'));
  };
  const vis = (k) => {
    if (k.tilstand === 'koblet') {
      boks.replaceChildren(h('span', { class: 'kode-ok' }, 'Koblet'));
      åpne.hidden = true;
      avbryt.hidden = true;
      if (k.klar) {
        stoppKodeSjekk();
        hjelp.textContent = 'Serveren er koblet til Skjold Cloud.';
        status.replaceChildren(h('span', { class: 'spinner liten-spinner' }), h('span', {}, 'Sender deg videre til «Logg inn med Skjold» …'));
        setTimeout(() => { location.href = '/api/auth/skjold/start?til=%2F'; }, 700);
        return true;
      }
      status.replaceChildren(h('span', { class: 'spinner liten-spinner' }), h('span', {}, 'Koblet. Venter på at innloggingen blir klar …'));
      return false;
    }
    if (k.tilstand === 'pending') {
      boks.replaceChildren(h('span', { class: 'kode' }, k.kode));
      åpne.href = k.lenkeMedKode || k.lenke; åpne.hidden = !åpne.href;
      const vert = (() => { try { const u = new URL(k.lenke); return u.host + u.pathname; } catch { return 'hjem.skjold-lab.com/koble'; } })();
      hjelp.replaceChildren('Åpne ', h('b', {}, vert), ' og skriv inn koden, eller trykk på knappen. Koden er fylt ut der.');
      status.replaceChildren(h('span', { class: 'spinner liten-spinner' }), h('span', {}, 'Venter på godkjenning …'));
      return false;
    }
    if (k.tilstand === 'expired') return feil('Koden gikk ut før den ble godkjent.'), true;
    if (k.tilstand === 'denied') return feil('Koblingen ble avvist i Skjold Cloud.'), true;
    if (k.tilstand === 'error') return feil(k.feil || 'Skjold Cloud avviste koden.'), true;
    return feil('Koden er borte.'), true;
  };
  const sjekk = async () => {
    try { if (vis(await api('GET', '/api/oppsett/skjold'))) return; }
    catch (e) { if (e.status === 409) { stoppKodeSjekk(); return start(); } }
    kodeSjekk = setTimeout(sjekk, 2500);
  };
  try {
    const k = await api('POST', '/api/oppsett/skjold', {});
    if (!vis(k)) kodeSjekk = setTimeout(sjekk, 2500);
  } catch (e) {
    if (e.status === 409) return start();
    feil(e.message);
  }
}

function visOppsettPassord(o, tilbake) {
  stoppKodeSjekk();
  const navn = feltMedIkon('bruker', { placeholder: 'Ditt navn', autocomplete: 'name' });
  const bn = feltMedIkon('bruker', { placeholder: 'Brukernavn', autocomplete: 'username', autocapitalize: 'none', required: true });
  const pw = feltMedIkon('lås', { type: 'password', placeholder: 'Passord (minst 8 tegn)', autocomplete: 'new-password', required: true, minlength: 8 });
  const knapp = h('button', { class: 'knapp-hvit', type: 'submit' }, 'Lag kontoen');
  const skjema = h('form', { class: 'inn-skjema', onsubmit: async (e) => {
    e.preventDefault(); knapp.disabled = true;
    try { await api('POST', '/api/oppsett', { navn: navn.inp.value, brukernavn: bn.inp.value, passord: pw.inp.value }); location.reload(); }
    catch (x) { skjemaFeil(skjema, x.message); knapp.disabled = false; }
  } }, navn.el, bn.el, pw.el, h('p', { class: 'liten oppsett-hint' }, 'Du blir administrator. Andre brukere legger du til etterpå.'), knapp,
  tilbake ? h('button', { class: 'lenkeknapp', type: 'button', style: 'align-self:center', onclick: () => visOppsett(o) }, 'Sett opp med Skjold i stedet') : null);
  innSide('Lag administratoren', 'Med brukernavn og passord. Du kan koble til Skjold Cloud senere under Innstillinger.', skjema, false);
  bn.inp.focus();
}

// ── skallet ──────────────────────────────────────────────────────────────────
function byggApp() {
  document.body.replaceChildren(
    h('div', { class: 'app', id: 'app' },
      h('header', { class: 'topp', id: 'topp' },
        h('a', { class: 'merke', href: '/', onclick: (e) => { e.preventDefault(); gåTil('nå'); } }, h('img', { src: '/icon.svg', alt: '' }), h('span', {}, h('small', {}, 'SKJOLD'), h('b', {}, 'Torden'))),
        h('div', { class: 'sted-rad' },
          h('button', { class: 'ikonknapp', id: 'stjerne', onclick: byttFavoritt }),
          h('button', { class: 'sted-knapp', id: 'sted-knapp', onclick: visStedsark, 'aria-haspopup': 'dialog' })),
        h('div', { class: 'topp-høyre' },
          h('button', { class: 'ikonknapp', 'aria-label': 'Søk etter sted', title: 'Søk etter sted', onclick: visSteder, html: IKON.søk }),
          h('button', { class: 'profilknapp', id: 'profil', 'aria-label': 'Profil og innstillinger', onclick: visProfil }),
          h('span', { id: 'appvelger' }))),
      h('nav', { class: 'faner', id: 'faner', 'aria-label': 'Visninger' }, FANER.map(([id, navn]) => h('button', { 'data-fane': id, onclick: () => gåTil(id) }, ik(id), h('span', {}, navn)))),
      h('main', { class: 'innhold', id: 'innhold' })),
    h('div', { id: 'varsler', class: 'varsler' }));
  startHimmel();
  startForhåndsvisning();
  try { $('#appvelger').append(lagAppvelgerKnapp({ endepunkt: '/api/apps', tema: document.documentElement.dataset.tema === 'lys' ? 'lys' : 'mork' })); } catch { /* valgfri */ }
  addEventListener('scroll', () => $('#topp').classList.toggle('skygget', scrollY > 4), { passive: true });
  addEventListener('popstate', () => visFane(fraSti(), false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') lukkArk(); if (e.key === '/' && !e.target.closest('input')) { e.preventDefault(); visSteder(); } });
  tegnTopp();
  visFane(fraSti(), false);
}
const fraSti = () => (FANER.find(([, , sti]) => sti === location.pathname) || FANER[0])[0];
function gåTil(fane) { const sti = FANER.find(([id]) => id === fane)[2]; if (location.pathname !== sti) history.pushState({}, '', sti); visFane(fane); }
function tegnTopp() {
  const fav = erFavoritt();
  const st = $('#stjerne');
  st.innerHTML = fav ? IKON.stjerneFylt : IKON.stjerne;
  st.classList.toggle('på', fav);
  st.setAttribute('aria-label', fav ? 'Fjern fra Mine steder' : 'Legg til i Mine steder');
  st.title = st.getAttribute('aria-label');
  st.setAttribute('aria-pressed', String(fav));
  $('#sted-knapp').replaceChildren(ik('posisjon'), h('span', { class: 'navn' }, S.sted.navn), ik('pilNed'));
  const b = S.bruker;
  $('#profil').replaceChildren(b.bilde ? h('img', { class: 'avatar' + (b.via === 'skjold' ? ' ring' : ''), src: b.bilde, alt: '' }) : h('span', { class: 'avatar' + (b.via === 'skjold' ? ' ring' : '') }, initialer(b.navn)));
  document.title = S.sted.navn + ' · Skjold Torden';
}
function visFane(fane, rull = true) {
  S.fane = fane;
  for (const b of document.querySelectorAll('#faner button')) b.toggleAttribute('aria-current', b.dataset.fane === fane), b.dataset.fane === fane ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  if (S.kart) { S.kart.fjern(); S.kart = null; }
  if (rull) scrollTo(0, 0);
  ({ nå: visNå, varsel: visVarsel, langtid: visLangtid, forhold: visForhold, kart: visKart, sammenlign: visSammenlign })[fane]();
}
async function velgSted(sted) {
  S.sted = { ...sted, tz: sted.tz || 'Europe/Oslo' };
  lukkArk();
  tegnTopp();
  visFane(S.fane);
  api('POST', '/api/steder/nylige', S.sted).then(() => { S.bruker.valg.sisteSted = S.sted; }).catch(() => {});
}
async function byttFavoritt() {
  try {
    if (erFavoritt()) { await api('DELETE', '/api/steder/mine/' + S.sted.id, {}); S.mine = S.mine.filter((s) => s.id !== S.sted.id); melding('Fjernet fra Mine steder'); }
    else { const r = await api('POST', '/api/steder/mine', S.sted); S.mine.push(r.sted); S.sted = { ...S.sted, ...r.sted, navn: r.sted.navn }; melding('Lagt til i Mine steder'); }
    tegnTopp();
  } catch (e) { melding(e.message); }
}

/** Innhold med lasting og feil. */
async function vis(bygg, ...løfter) {
  const mål = $('#innhold');
  const fane = S.fane, sted = nøkkel();
  mål.replaceChildren(h('div', { class: 'laster' }, h('div', { class: 'spinner', role: 'status', 'aria-label': 'Laster' })));
  try {
    const data = await Promise.all(løfter);
    if (S.fane !== fane || nøkkel() !== sted) return;
    mål.replaceChildren(...[bygg(...data)].flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  } catch (e) {
    if (S.fane !== fane) return;
    mål.replaceChildren(h('div', { class: 'kort feilkort' }, h('h2', {}, ik('varseltrekant'), 'Får ikke hentet været'), h('p', {}, e.message),
      h('button', { class: 'knapp liten', onclick: () => { S.data = {}; visFane(S.fane); } }, 'Prøv igjen')));
  }
}
function kreditt(liste) {
  const k = S.kreditering;
  return h('footer', { class: 'kreditt' }, [...new Set(['met', ...liste])].filter((id) => k[id]).map((id) => h('a', { href: k[id].lenke, target: '_blank', rel: 'noopener' }, `${k[id].tekst} (${k[id].lisens})`)),
    S.oppstart.falsk ? h('span', {}, 'Fiktive testdata (TORDEN_DATA=falsk)') : null);
}

// ── Nå ───────────────────────────────────────────────────────────────────────
function visNå() {
  vis((v, n) => {
    const nå = v.nå, tz = v.tz;
    const neste = Object.values(v.timer).flat().filter((t) => t.timer === 1 && t.tid + 3600e3 > Date.now()).slice(0, 18);
    settHimmel(v);
    // Nordlys på himmelen: Kp fra Forhold (hentes i bakgrunnen, svaret er bufret).
    hent('forhold', '/api/forhold').then((f) => settHimmel(v, { kp: kpNå(f) })).catch(() => {});
    const døgn = Object.values(v.timer).flat().filter((t) => t.timer === 1 && t.tid >= Date.now() - 3600e3 && t.tid < Date.now() + 24 * 3600e3).map((t) => t.temp).filter((t) => t !== null && t !== undefined);
    const hero = h('section', { class: 'nå-kort' },
      h('div', { class: 'nå-etikett' }, 'Nå · kl. ' + tidHM(Date.now(), tz)),
      h('div', { class: 'nå-topp' },
        h('div', {}, h('div', { class: 'nå-temp' }, grad(nå.temp)), h('div', { class: 'nå-føles' }, 'Føles som ' + grad(nå.følesSom))),
        h('div', { class: 'nå-vind' },
          h('div', { class: 'vindskive', title: 'Vindretning' }, h('span', { html: skivepil(nå.retning) }), h('b', {}, Math.round(nå.vind ?? 0)), h('small', {}, 'm/s')),
          h('b', {}, nå.vindNavn), h('div', { class: 'dempet' }, 'fra ' + nå.fra + (nå.kast ? `, kast ${Math.round(nå.kast)}` : '')))),
      h('div', { class: 'nå-symbolrad' }, animert(symbol(nå.symbol, 56, nå.tekst)), h('p', { class: 'nå-tekst' }, v.beskrivelse || nå.tekst)),
      døgn.length ? h('div', { class: 'nå-lavhøy' }, h('span', {}, 'Neste døgn:'), h('span', {}, 'maks ', h('b', {}, grad(Math.max(...døgn)))), h('span', {}, 'min ', h('b', {}, grad(Math.min(...døgn))))) : null,
      solRad(v.sol, tz));
    const nowcast = n.nedbor ? h('section', { class: 'kort' }, h('h2', {}, ik('drapper'), 'Nedbør de neste 90 minuttene'), h('p', { class: 'nowcast-tekst' }, n.nedbor.tekst),
      n.nedbor.dekning && n.nedbor.punkter.length ? h('div', { html: nowcastGraf(n.nedbor.punkter, { nå: Date.now(), bredde: 520 }) }) : null) : null;
    const timer = h('section', { class: 'kort' }, h('div', { class: 'kort-topp' }, h('h2', {}, ik('klokke'), 'De neste timene'), h('button', { class: 'lenkeknapp', onclick: () => gåTil('varsel') }, 'Hele varselet')),
      h('div', { class: 'timestripe' }, neste.map((t, i) => h('div', {}, h('span', { class: 't' }, i === 0 ? 'Nå' : klokke(t.tid, tz)), i === 0 ? animert(symbol(t.symbol, 34)) : symbol(t.symbol, 34), h('b', { class: tempKlasse(t.temp) }, grad(t.temp)),
        h('span', { class: 'n' }, t.nedbør > 0 ? komma(t.nedbør) : '')))));
    const dager = h('section', { class: 'kort dagliste-kort' }, h('div', { class: 'kort-topp' }, h('h2', {}, ik('langtid'), 'Dagene framover'), h('button', { class: 'lenkeknapp', onclick: () => gåTil('langtid') }, '10 og 21 dager')),
      dagListe(v.dager.slice(0, 6), tz, { kompakt: true }));
    return [
      ...v.farevarsler.map(farevarsel),
      h('div', { class: 'nå-oppsett' }, h('div', { class: 'stabel' }, hero, nowcast), h('div', { class: 'stabel' }, timer, dager)),
      kreditt([]),
    ];
  }, hent('vaer', '/api/vaer'), hent('nedbor', '/api/nedbor'));
}
// Pilen i vindskiva: en spiss på ringen som peker dit vinden blåser, så tallet i midten synes.
const skivepil = (retning) => `<svg class="vindpil" viewBox="0 0 64 64" width="64" height="64" aria-hidden="true" style="transform:rotate(${retning ?? 0}deg)"><path d="M32 63 24.5 51.5h15z" fill="currentColor"/></svg>`;
function solRad(sol, tz) {
  if (!sol) return null;
  if (sol.tilstand === 'mørketid') return h('div', { class: 'sol-rad' }, ik('sol'), 'Mørketid: sola står ikke opp i dag.');
  if (sol.tilstand === 'midnattssol') return h('div', { class: 'sol-rad' }, ik('sol'), 'Midnattssol: sola går ikke ned i dag.');
  const l = sol.lengdeMin;
  return h('div', { class: 'sol-rad' }, ik('sol'), h('span', {}, 'Sola opp ', h('b', {}, sol.opp ? tidHM(sol.opp, tz) : '–'), ' · ned ', h('b', {}, sol.ned ? tidHM(sol.ned, tz) : '–')),
    l ? h('span', {}, `· ${Math.floor(l / 60)} t ${l % 60} min dagslys`) : null);
}
function farevarsel(f) {
  const tz = S.sted.tz;
  const el = h('button', { class: 'farevarsel ' + f.nivå, 'aria-expanded': 'false', onclick: () => { const p = el.querySelector('.mer'); const åpen = p.hidden; p.hidden = !åpen; el.setAttribute('aria-expanded', String(åpen)); } },
    ik('varseltrekant'),
    h('div', {}, h('b', {}, f.tittel), h('span', { class: 'liten dempet' }, [f.område, f.til ? 'til ' + dato(f.til, tz, { weekday: 'long', hour: '2-digit', minute: '2-digit' }) : ''].filter(Boolean).join(' · ')),
      h('div', { class: 'mer', hidden: true }, f.beskrivelse ? h('p', {}, f.beskrivelse) : null, f.råd ? h('p', {}, h('b', {}, 'Råd: '), f.råd) : null, h('p', { class: 'liten' }, 'Farevarsel fra MET Norway.'))));
  return el;
}

// ── Varsel: tabell og graf ───────────────────────────────────────────────────
function visVarsel() {
  S.visning = (S.bruker.valg.varselvisning) || S.visning;
  vis((v) => {
    const velger = h('div', { class: 'segment', role: 'group', 'aria-label': 'Visning' }, [['tabell', 'Tabell'], ['graf', 'Graf']].map(([id, navn]) =>
      h('button', { 'aria-pressed': String(S.visning === id), onclick: () => { S.visning = id; S.bruker.valg.varselvisning = id; api('PATCH', '/api/meg', { valg: { varselvisning: id } }).catch(() => {}); visVarsel(); } }, navn)));
    const innhold = S.visning === 'graf' ? varselGraf(v) : varselTabell(v);
    return [h('div', { class: 'verktøy' }, velger, h('span', { class: 'under' }, 'Oppdatert ' + (v.oppdatert ? tidHM(v.oppdatert, v.tz) : '–'))), innhold, kreditt([])];
  }, hent('vaer', '/api/vaer'));
}
function varselTabell(v) {
  const tz = v.tz;
  return h('div', { class: 'rutenett to' }, v.perioder.map((d) => {
    const detaljer = h('div', { hidden: true });
    const knapp = h('button', { class: 'detaljer-knapp', 'aria-expanded': 'false', onclick: () => {
      const åpne = detaljer.hidden;
      if (åpne && !detaljer.childElementCount) detaljer.append(timeTabell(v.timer[d.dato] || [], tz));
      detaljer.hidden = !åpne; knapp.setAttribute('aria-expanded', String(åpne));
      knapp.firstChild.textContent = åpne ? 'Skjul time for time' : 'Time for time';
    } }, h('span', {}, 'Time for time'), ik('pilNed'));
    return h('section', { class: 'kort dag-kort' },
      h('h3', {}, dagNavn(d.dato, tz), h('small', {}, dagMnd(d.dato))),
      h('table', { class: 'tabell' }, h('thead', {}, h('tr', {}, h('th', {}, 'Tid'), h('th', {}, h('span', { class: 'ik', hidden: true })), h('th', {}, 'Temp.'), h('th', {}, 'Nedbør mm'), h('th', {}, 'Vind (kast) m/s'))),
        h('tbody', {}, d.perioder.map((p) => h('tr', {},
          h('td', { class: 'tid' }, p.navn), h('td', { class: 'sym' }, symbol(p.symbol, 36, p.tekst)), h('td', { class: 'temp ' + tempKlasse(p.temp) }, grad(p.temp)),
          h('td', { class: 'ned' }, nedbørTekst(p.nedbørMin, p.nedbørMaks, p.nedbør)),
          h('td', { class: 'vind' }, `${p.vind ?? '–'} `, h('small', {}, `(${p.kast ?? '–'})`), ' ', h('span', { html: vindpil(p.retning) })))))),
      knapp, detaljer);
  }));
}
const nedbørTekst = (min, maks, ventet) => (maks > 0 ? (min === maks || min === null ? komma(ventet ?? maks) : `${komma(min)}–${komma(maks)}`) : '');
function timeTabell(timer, tz) {
  return h('table', { class: 'tabell timetabell' }, h('tbody', {}, timer.map((t) => h('tr', {},
    h('td', { class: 'tid' }, klokke(t.tid, tz) + (t.timer === 6 ? '–' + klokke(t.tid + 6 * 3600e3, tz) : '')), h('td', { class: 'sym' }, symbol(t.symbol, 30)),
    h('td', { class: 'temp ' + tempKlasse(t.temp) }, grad(t.temp)), h('td', { class: 'ned' }, nedbørTekst(t.nedbørMin, t.nedbørMaks, t.nedbør)),
    h('td', { class: 'vind' }, `${t.vind ?? '–'} `, h('small', {}, `(${t.kast ?? '–'})`), ' ', h('span', { html: vindpil(t.retning) }))))));
}
function varselGraf(v) {
  const tz = v.tz;
  const timer = Object.values(v.timer).flat().filter((t) => t.timer === 1 && t.tid + 3600e3 > Date.now());
  return h('div', { class: 'stabel' },
    h('section', { class: 'kort' }, h('h2', {}, ik('temperatur'), 'Temperatur og nedbør'), h('div', { class: 'graf-rull', html: værGraf(timer, { tz }) }),
      h('div', { class: 'forklaring' }, h('span', {}, h('i', { style: 'background:var(--varm)' }), 'Over null'), h('span', {}, h('i', { style: 'background:var(--kald)' }), 'Under null'),
        h('span', {}, h('i', { style: 'background:var(--regn)' }), 'Ventet nedbør'), h('span', {}, h('i', { style: 'background:var(--regn-lys)' }), 'Mulig nedbør'))),
    h('section', { class: 'kort' }, h('h2', {}, ik('vind'), 'Vind'), h('div', { class: 'graf-rull', html: vindGraf(timer, { tz }) }),
      h('div', { class: 'forklaring' }, h('span', {}, h('i', { style: 'background:var(--tekst)' }), 'Middelvind m/s'), h('span', {}, h('i', { style: 'background:var(--dempet)' }), 'Vindkast m/s'), h('span', {}, 'Pilene viser hvor vinden blåser'))),
    h('p', { class: 'under' }, 'Time for time så langt MET har timeverdier (omtrent to og et halvt døgn). Etter det: se tabellen.'));
}

// ── Langtid: 10 og 21 dager ──────────────────────────────────────────────────
function visLangtid() {
  vis((l) => {
    const tz = l.tz;
    const dager = l.dager.slice(0, S.langtid);
    const velger = h('div', { class: 'segment', role: 'group', 'aria-label': 'Antall dager' }, [[10, '10 dager'], [21, '21 dager']].map(([n, navn]) =>
      h('button', { 'aria-pressed': String(S.langtid === n), onclick: () => { S.langtid = n; visLangtid(); } }, navn)));
    // Gruppert etter uke
    const uker = [];
    for (const d of dager) { const u = ukenr(d.dato); if (!uker.length || uker[uker.length - 1].u !== u) uker.push({ u, dager: [] }); uker[uker.length - 1].dager.push(d); }
    const skala = { lo: Math.min(...dager.map((d) => d.tmin)), hi: Math.max(...dager.map((d) => d.tmaks)) };
    const første = dager.find((d) => d.kilde === 'ensemble');
    return [h('div', { class: 'verktøy' }, velger, h('span', { class: 'under' }, 'Laveste og høyeste temperatur, og sannsynlighet for nedbør')),
      ...uker.map((u) => [h('div', { class: 'uke' }, 'Uke ' + u.u), h('section', { class: 'kort dagliste', style: 'padding:0' }, dagListe(u.dager, tz, { skala, ensembleFra: første && første.dato }))]),
      første && S.langtid === 21 ? h('p', { class: 'under', style: 'margin-top:12px' }, `Fra og med ${dagMnd(første.dato)}: langtidsvarsel fra ensemblet til NOAA GFS (31 kjøringer) via Open-Meteo. Usikkert: bruk det som en pekepinn.`) : null,
      kreditt(l.kreditering)];
  }, hent('langtid', '/api/langtid'));
}
function dagListe(dager, tz, { skala, kompakt = false, ensembleFra = null } = {}) {
  const lo = skala ? skala.lo : Math.min(...dager.map((d) => d.tmin)), hi = skala ? skala.hi : Math.max(...dager.map((d) => d.tmaks));
  const pos = (v) => ((v - lo) / Math.max(1, hi - lo)) * 100;
  const rader = [];
  for (const d of dager) {
    if (ensembleFra && d.dato === ensembleFra) rader.push(h('div', { class: 'ens-skille' }, ik('info'), 'Herfra: langtidsvarsel (ensemble). Ingen symboler, og mer usikkert.'));
    const farge = `linear-gradient(90deg, ${tempCss(d.tmin)}, ${tempCss(d.tmaks)})`;
    rader.push(h('div', { class: 'dagrad' + (d.kilde === 'ensemble' ? ' ens' : '') },
      h('div', { class: 'dag' }, h('b', {}, kompakt ? (dagNavn(d.dato, tz) === 'I dag' ? 'I dag' : stor(kortUkedag(d.dato))) : stor(kortUkedag(d.dato))), h('small', {}, d.dato.slice(8, 10) + '.' + d.dato.slice(5, 7))),
      d.symbol ? symbol(dagKode(d.symbol), 38, d.tekst) : h('span'),
      h('div', { class: 'tempstolpe' }, h('span', { class: tempKlasse(d.tmin) }, grad(d.tmin)),
        h('div', { class: 'bane' }, h('i', { style: `left:${pos(d.tmin)}%;right:${100 - pos(d.tmaks)}%;background:${farge}` })), h('span', { class: tempKlasse(d.tmaks) }, grad(d.tmaks))),
      h('div', { class: 'sjanse', title: 'Sannsynlighet for nedbør' + (d.nedbør ? `, ${komma(d.nedbør)} mm` : '') }, h('span', {}, d.sjanse === null ? '–' : d.sjanse + ' %'), h('div', { class: 'bane' }, h('i', { style: `width:${d.sjanse ?? 0}%` })))));
  }
  return rader;
}
const tempCss = (t) => { const c = SKALA.reduce((a, [g, f]) => (t >= g ? f : a), SKALA[0][1]); return `rgb(${c.join(',')})`; };

// ── Andre forhold ────────────────────────────────────────────────────────────
function visForhold() {
  vis((f) => {
    const tz = S.sted.tz;
    const obs = f.observasjoner ? observasjoner(f.observasjoner, tz) : h('section', { class: 'kort av-kort' }, h('h2', {}, ik('stasjon'), 'Observasjoner'),
      h('p', { class: 'dempet' }, 'Målinger fra nærmeste værstasjon vises når administratoren har satt ', h('code', {}, 'FROST_CLIENT_ID'), '. Klient-ID-en er gratis på frost.met.no.'));
    const uv = f.uv;
    const uvKort = h('section', { class: 'kort' }, h('h2', {}, ik('sol'), 'UV-indeks'),
      h('div', { class: 'stor-verdi' }, komma(uv.nå ?? 0), h('small', {}, 'nå')), nivå(uv.nåNivå, uvFarge(uv.nå)),
      h('p', { class: 'under' }, uv.maks ? `Høyest de neste 24 timene: ${komma(uv.maks)} (${(uv.maksNivå || '').toLowerCase()}) kl. ${klokke(uv.maksTid, tz)}. Uten skyer.` : 'Ingen UV de neste 24 timene.'),
      h('div', { html: linjer([{ navn: 'UV', farge: 'var(--gull-lys)', punkter: uv.timer.map((t) => ({ tid: t.tid, v: t.uv })) }], { bredde: 420, høyde: 120, tz, minSpenn: 3, søyler: true }) }));
    const nl = f.nordlys;
    const nordlysKort = nl ? h('section', { class: 'kort' }, h('h2', {}, ik('nordlys'), 'Nordlys'),
      nivå(nl.beste ? nl.beste.sjanse + ' sjanse' : 'Ingen data', ['var(--svak)', '#5fb3a1', '#9ad67a', '#f0c46a'][nl.beste ? nl.beste.nivå : 0]),
      h('p', { class: 'under' }, `Her må Kp være omtrent ${komma(nl.krav)} eller mer. Overslag ut fra Kp-varselet, mørket og skydekket.`),
      h('div', { class: 'netter' }, nl.perioder.filter((p) => p.mørkt).slice(0, 10).map((p) => h('div', {}, h('b', {}, stor(dato(p.tid, tz, { weekday: 'short' }).replace('.', '')) + ' ' + klokke(p.tid, tz)),
        h('span', { class: 'mono' }, 'Kp ' + komma(p.kp)), h('div', {}, p.sjanse), p.sky !== null ? h('span', { class: 'mono' }, Math.round(p.sky) + ' % skyer') : null)))) : null;
    const luft = f.luft;
    const luftKort = luft && luft.nå ? h('section', { class: 'kort' }, h('h2', {}, ik('luft'), 'Luftkvalitet'),
      h('div', { class: 'stor-verdi' }, komma(luft.nå.aqi), h('small', {}, 'indeks')), nivå(luft.nå.nivå, luftFarge(luft.nå.aqi)),
      h('p', { class: 'under' }, [luft.stasjon, luft.nå.pm25 !== null ? `PM2,5 ${komma(luft.nå.pm25)} µg/m³` : '', luft.nå.no2 !== null ? `NO₂ ${komma(luft.nå.no2)} µg/m³` : ''].filter(Boolean).join(' · ')),
      h('div', { html: linjer([{ navn: 'Indeks', farge: 'var(--grønn)', punkter: luft.neste.map((t) => ({ tid: t.tid, v: t.aqi })) }], { bredde: 420, høyde: 120, tz, minSpenn: 2 }) }))
      : h('section', { class: 'kort av-kort' }, h('h2', {}, ik('luft'), 'Luftkvalitet'), h('p', { class: 'dempet' }, 'Luftkvalitetsvarselet fra MET finnes bare for steder i Norge.'));
    const solKort = f.sol ? h('section', { class: 'kort' }, h('h2', {}, ik('sol'), 'Sola'), solRad(f.sol, tz)) : null;
    return [h('h2', { class: 'seksjon-tittel', style: 'margin-top:8px' }, 'Målt i nærheten'), obs,
      h('h2', { class: 'seksjon-tittel' }, 'I lufta'), h('div', { class: 'rutenett to' }, uvKort, nordlysKort, luftKort, solKort), kreditt(f.kreditering)];
  }, hent('forhold', '/api/forhold'));
}
const nivå = (tekst, farge) => h('div', { class: 'nivå' }, h('i', { style: 'background:' + farge }), tekst || '–');
const uvFarge = (uv) => (uv < 3 ? '#5fb3a1' : uv < 6 ? '#f0c46a' : uv < 8 ? '#f2954b' : uv < 11 ? '#e0503f' : '#b04a9a');
const luftFarge = (a) => (a < 2 ? '#5fb3a1' : a < 3 ? '#f0c46a' : a < 4 ? '#f2954b' : '#e0503f');
function observasjoner(o, tz) {
  const felt = { temp: ['Temperatur', '°', 'var(--varm)'], nedbør: ['Nedbør', ' mm', 'var(--regn)'], vind: ['Vind', ' m/s', 'var(--tekst)'] };
  const siste = [...o.punkter].reverse().find((p) => p.temp !== null) || {};
  const graf = h('div');
  const tegn = () => {
    const [navn, enhet, farge] = felt[S.obsFelt];
    graf.innerHTML = linjer([{ navn, farge, punkter: o.punkter.map((p) => ({ tid: p.tid, v: p[S.obsFelt] })) }], { bredde: graf.clientWidth || 700, høyde: 190, tz, enhet: enhet.trim() === '°' ? '°' : enhet, nullLinje: S.obsFelt === 'temp', søyler: S.obsFelt === 'nedbør', minSpenn: S.obsFelt === 'nedbør' ? 2 : 4 });
  };
  const velger = h('div', { class: 'segment' }, Object.entries(felt).map(([id, [navn]]) => h('button', { 'aria-pressed': String(S.obsFelt === id), onclick: (e) => { S.obsFelt = id; velger.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); tegn(); } }, navn)));
  const kort = h('section', { class: 'kort' }, h('h2', {}, ik('stasjon'), o.stasjon.navn),
    h('div', { class: 'stasjon' }, o.stasjon.moh !== null ? h('span', {}, `${o.stasjon.moh} moh.`) : null, o.stasjon.avstandKm !== null ? h('span', {}, `${komma(o.stasjon.avstandKm)} km unna`) : null, h('span', { class: 'mono' }, o.stasjon.id)),
    h('div', { class: 'kort-topp' }, velger, siste.tid ? h('span', { class: 'under' }, `Målt kl. ${tidHM(siste.tid, tz)}: `, h('b', { class: tempKlasse(siste.temp) }, komma(siste.temp) + '°')) : null), graf);
  requestAnimationFrame(tegn);
  return kort;
}

// ── Kart ─────────────────────────────────────────────────────────────────────
function visKart() {
  const ramme = h('div', { class: 'kart-ramme' });
  const lagKnapp = h('button', { 'aria-label': 'Skjul temperaturlaget', title: 'Temperaturlaget', 'aria-pressed': 'true', html: IKON.temperatur, onclick: () => { const på = lagKnapp.getAttribute('aria-pressed') !== 'true'; lagKnapp.setAttribute('aria-pressed', String(på)); S.kart.visLag(på); } });
  const skalaTall = [30, 20, 10, 0, -10, -20];
  const k = S.oppstart.kart;
  ramme.append(
    h('div', { class: 'kart-skala', 'aria-label': 'Fargeskala for temperatur' }, h('div', { class: 'bar', style: `background:linear-gradient(${SKALA.slice().reverse().map(([, c]) => `rgb(${c.join(',')})`).join(',')})` }),
      h('div', { class: 'tall' }, h('span', {}, '°C'), skalaTall.map((t) => h('span', {}, (t > 0 ? '+' : '') + t)))),
    h('div', { class: 'kart-knapper' }, h('button', { 'aria-label': 'Zoom inn', html: IKON.pluss, onclick: () => S.kart.zoom(1) }), h('button', { 'aria-label': 'Zoom ut', html: IKON.minus, onclick: () => S.kart.zoom(-1) }), lagKnapp),
    h('div', { class: 'kart-kreditt' }, h('a', { href: k.kreditering.lenke, target: '_blank', rel: 'noopener' }, k.kreditering.tekst), ' · Temperatur: Open-Meteo'));
  $('#innhold').replaceChildren(ramme, h('p', { class: 'under', style: 'margin:10px 2px 0' }, 'Temperaturen nå, regnet ut fra et rutenett av punkter i utsnittet. Dra for å flytte, klyp eller bruk knappene for å zoome.'), kreditt(['openmeteo', 'osm']));
  S.kart = lagKart(ramme, { lat: S.sted.lat, lon: S.sted.lon, z: 8, fliser: k.fliser, merke: { lat: S.sted.lat, lon: S.sted.lon },
    hentPunkter: async (u) => (await api('GET', `/api/kart?nord=${u.nord.toFixed(3)}&sor=${u.sør.toFixed(3)}&ost=${u.øst.toFixed(3)}&vest=${u.vest.toFixed(3)}`)).punkter });
}

// ── Sammenligning ────────────────────────────────────────────────────────────
function visSammenlign() {
  vis((s) => {
    const tz = s.tz;
    const farge = (id) => KILDEFARGE[id] || 'var(--dempet)';
    const e = s.enighet ?? 0;
    const måler = h('div', { class: 'måler', html: `<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--kort3)" stroke-width="4"/><circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--gull-lys)" stroke-width="4" stroke-linecap="round" stroke-dasharray="${(e / 100) * 97.4} 97.4"/></svg>` }, h('b', {}, e));
    const topp = h('section', { class: 'kort' },
      h('div', { class: 'enighet' }, måler, h('div', {}, h('div', { class: 'nå-etikett' }, 'De neste 48 timene'), h('div', { style: 'font-size:24px;font-weight:600' }, s.enighetTekst),
        h('p', { class: 'under', style: 'margin:4px 0 0' }, 'Hvor like varslene er for temperatur, nedbør og vind (0–100). Avvikene regnes mot MET.'))),
      h('div', { class: 'kilder', style: 'margin-top:16px' }, s.kilder.map((k) => h('span', { class: 'kilde', title: k.om }, h('i', { style: 'background:' + farge(k.id) }), k.navn, k.referanse ? h('small', { class: 'dempet' }, ' referanse') : null)),
        s.utilgjengelige.filter((u) => !s.kilder.some((k) => k.id === u.id)).map((u) => h('span', { class: 'kilde av', title: u.tekst }, h('i', { style: 'background:var(--svak)' }), u.navn, h('small', {}, ' · ' + u.tekst)))));
    // Grafen: én linje per kilde
    const felt = { temp: ['Temperatur', '°'], nedbør: ['Nedbør', ' mm'], vind: ['Vind', ' m/s'] };
    const graf = h('div');
    const tegn = () => {
      graf.innerHTML = linjer(s.kilder.map((k, i) => ({ navn: k.navn, farge: farge(k.id), tykk: i === 0 ? 3.2 : 2, punkter: s.timer.map((t) => ({ tid: t.tid, v: t.verdier[i] ? t.verdier[i][S.grafFelt] : null })) })),
        { bredde: graf.clientWidth || 700, høyde: 220, tz, enhet: felt[S.grafFelt][1].trim() === '°' ? '°' : '', nullLinje: S.grafFelt === 'temp', søyler: S.grafFelt === 'nedbør', minSpenn: S.grafFelt === 'nedbør' ? 1 : 4 });
    };
    const velger = h('div', { class: 'segment' }, Object.entries(felt).map(([id, [navn]]) => h('button', { 'aria-pressed': String(S.grafFelt === id), onclick: (ev) => { S.grafFelt = id; velger.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === ev.currentTarget))); tegn(); } }, navn)));
    const grafKort = h('section', { class: 'kort' }, h('div', { class: 'kort-topp' }, h('h2', {}, ik('sammenlign'), 'Time for time'), velger), graf,
      h('div', { class: 'forklaring' }, s.kilder.map((k) => h('span', {}, h('i', { style: 'background:' + farge(k.id) }), k.navn))));
    requestAnimationFrame(tegn);
    // Oppsummering per kilde
    const oppsummering = h('div', { class: 'oppsummering' }, s.kilder.filter((k) => !k.referanse).map((k) => h('div', {},
      h('b', {}, h('i', { style: 'background:' + farge(k.id) }), k.navn),
      h('div', {}, `Temperatur: i snitt ${komma(k.temp)}° fra MET` + (k.tempSkjevhet ? (k.tempSkjevhet > 0 ? ' (varmere)' : ' (kaldere)') : '')),
      h('div', {}, `Vind: i snitt ${komma(k.vind)} m/s fra MET`),
      h('div', {}, `Nedbør: ${komma(k.nedbørSum)} mm mot ${komma(k.nedbørSumRef)} mm hos MET`),
      h('div', { class: 'under' }, k.om))));
    // Periodetabellen
    const avvik = (v, enhet) => (v === null || v === undefined ? null : h('span', { class: 'avvik ' + (v > 0 ? 'opp' : v < 0 ? 'ned' : 'null') }, (v > 0 ? '+' : v < 0 ? '−' : '±') + komma(Math.abs(v)) + enhet));
    const perioder = h('section', { class: 'kort', style: 'padding:6px 0 0' }, h('h2', { style: 'margin:12px 18px' }, ik('varsel'), 'Periode for periode'),
      h('div', { style: 'overflow-x:auto' }, h('table', { class: 'tabell periodetabell' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Kilde'), h('th', {}, 'Temp.'), h('th', {}, 'Nedbør mm'), h('th', {}, 'Vind m/s'))),
        h('tbody', {}, s.perioder.map((p) => [
          h('tr', { class: 'hode' }, h('td', { colspan: 3 }, `${dagNavn(p.dato, tz)} ${p.navn}`), h('td', {}, h('span', { class: 'brikke ' + (p.enighet >= 80 ? 'grønn' : p.enighet >= 60 ? 'gull' : p.enighet >= 40 ? 'oransje' : 'rød') }, p.enighet))),
          ...p.verdier.map((v, i) => v && h('tr', {}, h('td', { class: 'kildenavn' }, h('i', { style: 'background:' + farge(s.kilder[i].id) }), s.kilder[i].navn),
            h('td', { class: tempKlasse(v.temp) }, grad(v.temp), avvik(v.avvik && v.avvik.temp, '°')),
            h('td', { class: 'ned' }, komma(v.nedbør), avvik(v.avvik && v.avvik.nedbør, '')),
            h('td', { class: 'vind' }, v.vind ?? '–', avvik(v.avvik && v.avvik.vind, '')))),
        ])))));
    const storm = s.utilgjengelige.find((u) => u.id === 'storm' && !u.aktiv);
    return [topp, grafKort, h('h2', { class: 'seksjon-tittel' }, 'Hvor mye skiller de seg fra MET?'), oppsummering, h('div', { style: 'height:14px' }), perioder,
      storm ? h('section', { class: 'kort av-kort', style: 'margin-top:14px' }, h('h2', {}, ik('info'), 'Storm (StormGeo)'),
        h('p', { class: 'dempet' }, 'Krever avtale med StormGeo. StormGeo har ikke noe åpent API, og storm.no hentes ikke. Med en avtale setter administratoren STORMGEO_URL og STORMGEO_NOKKEL, så kommer Storm med her.')) : null,
      kreditt(s.kreditering)];
  }, hent('sammen', '/api/sammenligning'));
}

// ── ark: steder, stedsark, profil og innstillinger ───────────────────────────
function ark(innhold, { klasse = '', etikett = '' } = {}) {
  lukkArk();
  const el = h('div', { class: 'ark-bak', onclick: (e) => { if (e.target === el) lukkArk(); } }, h('div', { class: 'ark ' + klasse, role: 'dialog', 'aria-modal': 'true', 'aria-label': etikett }, innhold));
  document.body.append(el);
  return el;
}
function lukkArk() { document.querySelectorAll('.ark-bak').forEach((e) => e.remove()); }
const lukkKnapp = () => h('button', { class: 'ikonknapp', 'aria-label': 'Lukk', onclick: lukkArk, html: IKON.lukk });

/** Søk og Mine steder. */
function visSteder() {
  const inp = h('input', { type: 'search', placeholder: 'Søk etter et sted', autocomplete: 'off', enterkeyhint: 'search', 'aria-label': 'Søk etter et sted' });
  const treff = h('div', { class: 'steder-liste' });
  const mine = h('div', { class: 'steder-liste' });
  const nylige = h('div', { class: 'steder-liste' });
  const faste = h('div', {});
  let tid = null, sist = '';
  const rad = (s, høyre, stjerne = true) => h('div', { class: 'sted-rad-liste' },
    stjerne ? h('button', { class: 'ikonknapp' + (S.mine.some((m) => m.id === s.id) ? ' på' : ''), 'aria-label': S.mine.some((m) => m.id === s.id) ? 'Fjern fra Mine steder' : 'Legg til i Mine steder',
      html: S.mine.some((m) => m.id === s.id) ? IKON.stjerneFylt : IKON.stjerne, onclick: async (e) => { e.stopPropagation(); await stjerneFor(s); visSteder(); } }) : h('span', { class: 'ik', html: IKON.pin }),
    h('button', { class: 'velg', onclick: () => velgSted(s) }, h('b', {}, s.navn), h('small', {}, s.beskrivelse || `${s.lat}, ${s.lon}`)), høyre || h('span'));
  async function søk(verden = false) {
    const v = inp.value.trim();
    faste.hidden = !!v;
    if (!v) { treff.replaceChildren(); return; }
    if (!verden && v === sist) return;
    sist = v;
    try {
      const r = await api('GET', '/api/steder/sok?q=' + encodeURIComponent(v) + (verden ? '&verden=1' : ''));
      if (inp.value.trim() !== v) return;
      treff.replaceChildren(h('div', { class: 'liste-tittel' }, verden ? 'Treff i hele verden' : 'Treff i Norge'),
        ...(r.steder.length ? r.steder.map((s) => rad(s)) : [h('p', { class: 'tomt' }, 'Ingen treff.')]),
        !verden ? h('button', { class: 'knapp liten', style: 'margin-top:8px', onclick: () => søk(true) }, ik('søk'), 'Søk i hele verden') : h('p', { class: 'under' }, 'Søk i utlandet: Nominatim (OpenStreetMap).'));
    } catch (e) { treff.replaceChildren(h('p', { class: 'tomt' }, e.message)); }
  }
  inp.addEventListener('input', () => { clearTimeout(tid); tid = setTimeout(() => søk(false), 300); });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); søk(true); } });
  const posisjon = h('button', { class: 'knapp liten', onclick: () => {
    if (!navigator.geolocation) return melding('Nettleseren kan ikke finne posisjonen.');
    posisjon.disabled = true;
    navigator.geolocation.getCurrentPosition(async (p) => {
      try { velgSted((await api('GET', `/api/steder/punkt?lat=${p.coords.latitude.toFixed(4)}&lon=${p.coords.longitude.toFixed(4)}`)).sted); } catch (e) { melding(e.message); posisjon.disabled = false; }
    }, () => { melding('Fikk ikke posisjonen. Sjekk tillatelsen i nettleseren (krever https).'); posisjon.disabled = false; }, { timeout: 10000, maximumAge: 300000 });
  } }, ik('posisjon'), 'Bruk posisjonen min');
  faste.append(posisjon,
    h('div', { class: 'liste-tittel' }, 'Mine steder'),
    h('div', { class: 'tre-dager-hode', id: 'tre-hode' }), mine,
    h('div', { class: 'liste-tittel' }, h('span', {}, 'Nylig besøkt'), h('button', { class: 'lenkeknapp', onclick: async () => { await api('DELETE', '/api/steder/nylige', {}); nylige.replaceChildren(h('p', { class: 'tomt' }, 'Ingen ennå.')); } }, 'Tøm')), nylige);
  ark([h('div', { class: 'ark-topp' }, h('h2', {}, 'Steder'), lukkKnapp()), h('label', { class: 'søkefelt' }, ik('søk'), inp), treff, faste], { etikett: 'Søk og Mine steder' });
  setTimeout(() => inp.focus(), 50);
  // Mine steder med i dag, i morgen og dagen etter
  mine.replaceChildren(...(S.mine.length ? S.mine.map((s) => rad(s, h('div', { class: 'tre-dager' }))) : [h('p', { class: 'tomt' }, 'Trykk på stjerna ved et sted for å legge det til her.')]));
  if (S.mine.length) api('GET', '/api/steder/mine/oversikt').then((r) => {
    const første = r.steder.find((x) => x.dager.length);
    if (første) $('#tre-hode').replaceChildren(h('span'), h('span'), h('div', { class: 'tre-dager' }, første.dager.map((d, i) => h('span', {}, i === 0 ? 'I dag' : stor(kortUkedag(d.dato))))));
    mine.replaceChildren(...r.steder.map((x) => rad(x.sted, h('div', { class: 'tre-dager' }, x.dager.map((d) => h('div', {}, symbol(dagKode(d.symbol), 30, d.tekst), h('span', { class: tempKlasse(d.tmaks) }, grad(d.tmaks))))))));
  }).catch(() => {});
  api('GET', '/api/steder/nylige').then((r) => nylige.replaceChildren(...(r.steder.length ? r.steder.map((s) => rad(s)) : [h('p', { class: 'tomt' }, 'Ingen ennå.')]))).catch(() => {});
}
async function stjerneFor(s) {
  try {
    if (S.mine.some((m) => m.id === s.id)) { await api('DELETE', '/api/steder/mine/' + s.id, {}); S.mine = S.mine.filter((m) => m.id !== s.id); }
    else { const r = await api('POST', '/api/steder/mine', s); S.mine.push(r.sted); }
    tegnTopp();
  } catch (e) { melding(e.message); }
}

/** Stedsarket: navn, beskrivelse, høyde over havet og koordinater. */
async function visStedsark() {
  const s = S.sted;
  const info = h('div', { class: 'stedsark-info' }, h('div', {}, s.beskrivelse || ''), h('div', { class: 'dempet', id: 'hoyde' }, 'Høyde over havet …'),
    h('div', { class: 'mono' }, ik('pin'), `${s.lat.toFixed(4)}, ${s.lon.toFixed(4)}`, h('button', { class: 'ikonknapp', 'aria-label': 'Kopier koordinatene', html: IKON.kopier, onclick: () => { navigator.clipboard?.writeText(`${s.lat.toFixed(4)}, ${s.lon.toFixed(4)}`).then(() => melding('Kopiert'), () => {}); } })));
  const fav = erFavoritt();
  ark([h('div', { class: 'ark-topp' }, h('h2', {}, s.navn), lukkKnapp()), info,
    h('div', { class: 'ark-knapper' },
      h('button', { class: 'knapp gull', onclick: async () => { await byttFavoritt(); lukkArk(); } }, ik(fav ? 'stjerneFylt' : 'stjerne'), fav ? 'Fjern fra Mine steder' : 'Legg til i Mine steder'),
      fav ? h('button', { class: 'knapp', onclick: async () => {
        const navn = prompt('Eget navn på stedet (tomt: stedsnavnet)', S.mine.find((m) => m.id === s.id).egetNavn || '');
        if (navn === null) return;
        try { const r = await api('PATCH', '/api/steder/mine/' + s.id, { egetNavn: navn }); S.mine = S.mine.map((m) => (m.id === s.id ? r.sted : m)); S.sted = { ...S.sted, navn: r.sted.navn }; tegnTopp(); lukkArk(); } catch (e) { melding(e.message); }
      } }, ik('blyant'), 'Gi stedet et eget navn') : null,
      h('button', { class: 'knapp', onclick: () => { lukkArk(); gåTil('kart'); } }, ik('kart'), 'Vis på kartet'),
      h('button', { class: 'knapp', onclick: () => { lukkArk(); visSteder(); } }, ik('søk'), 'Bytt sted'))], { etikett: 'Om stedet' });
  try {
    const i = await api('GET', `/api/steder/info?${q()}`);
    const el = $('#hoyde');
    if (el) el.textContent = i.hoyde !== null ? `Høyde over havet: ${i.hoyde} m (${i.hoydeKilde})` : 'Høyde over havet: ukjent';
  } catch { const el = $('#hoyde'); if (el) el.textContent = ''; }
}

/** Profilen: navn, tema, innstillinger og utlogging. */
function visProfil() {
  const b = S.bruker;
  const tema = h('div', { class: 'segment' }, [['auto', 'Auto'], ['mork', 'Mørk'], ['lys', 'Lys']].map(([id, navn]) => h('button', { 'aria-pressed': String((b.valg.tema || 'auto') === id), onclick: async (e) => {
    b.valg.tema = id; settTema(); tema.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === e.currentTarget)));
    api('PATCH', '/api/meg', { valg: { tema: id } }).catch(() => {});
  } }, navn)));
  ark(h('div', { class: 'meny' },
    h('div', { class: 'meny-hode' }, b.bilde ? h('img', { class: 'avatar' + (b.via === 'skjold' ? ' ring' : ''), src: b.bilde, alt: '' }) : h('span', { class: 'avatar' + (b.via === 'skjold' ? ' ring' : '') }, initialer(b.navn)),
      h('div', {}, h('b', {}, b.navn), h('span', { class: 'under' }, b.via === 'skjold' ? 'Logget inn med Skjold' : b.rolle === 'admin' ? 'Administrator' : b.brukernavn))),
    h('div', { class: 'tema-rad' }, h('span', {}, 'Tema'), tema),
    h('button', { class: 'rad', onclick: visKilder }, ik('info'), 'Kildene og krediteringen'),
    h('button', { class: 'rad', onclick: visForhåndsvis, title: 'For utviklere: se himmelen for alle værtypene' }, ik('sol'), 'Forhåndsvis vær'),
    b.rolle === 'admin' ? h('button', { class: 'rad', onclick: visInnstillinger }, ik('innstillinger'), 'Innstillinger') : null,
    h('button', { class: 'rad', onclick: async () => { await api('POST', '/api/logg-ut', {}); location.href = '/'; } }, ik('utlogging'), 'Logg ut')), { etikett: 'Profil' });
}
async function visKilder() {
  const r = await api('GET', '/api/kilder');
  ark([h('div', { class: 'ark-topp' }, h('h2', {}, 'Kildene'), lukkKnapp()),
    h('p', { class: 'under' }, 'Skjold Torden henter data rett fra kildene bak yr.no og andre åpne kilder. Ingenting skrapes.'),
    r.kilder.map((k) => h('div', { class: 'kilderad' }, h('div', {}, h('b', {}, k.navn), h('small', {}, k.om || ''), k.tekst ? h('small', {}, h('a', { href: k.lenke, target: '_blank', rel: 'noopener' }, k.tekst), ` (${k.lisens})`) : null),
      h('span', { class: 'brikke ' + (k.aktiv ? 'grønn' : 'av') }, k.aktiv ? 'På' : k.krever || 'Av')))], { etikett: 'Kildene' });
}
async function visInnstillinger() {
  const [st, br] = await Promise.all([api('GET', '/api/admin/status'), api('GET', '/api/admin/brukere')]);
  const brukere = h('div');
  const tegnBrukere = (liste) => brukere.replaceChildren(...liste.map((u) => h('div', { class: 'kilderad' }, h('div', {}, h('b', {}, u.navn), h('small', {}, `${u.brukernavn} · ${u.rolle === 'admin' ? 'administrator' : 'bruker'}${u.skjold ? ' · Skjold-konto' : ''}`)),
    u.id !== S.bruker.id ? h('button', { class: 'lenkeknapp', onclick: async () => { if (!confirm(`Slette ${u.navn}?`)) return; try { await api('DELETE', '/api/admin/brukere/' + u.id, {}); tegnBrukere((await api('GET', '/api/admin/brukere')).brukere); } catch (e) { melding(e.message); } } }, 'Slett') : h('span'))));
  tegnBrukere(br.brukere);
  const nyNavn = h('input', { placeholder: 'Brukernavn', autocapitalize: 'none' }), nyPw = h('input', { placeholder: 'Passord (minst 8 tegn)', type: 'password' });
  const rolle = h('select', {}, h('option', { value: 'bruker' }, 'Bruker'), h('option', { value: 'admin' }, 'Administrator'));
  ark([h('div', { class: 'ark-topp' }, h('h2', {}, 'Innstillinger'), lukkKnapp()),
    h('div', { class: 'innst-seksjon' }, h('h3', {}, 'Kildene'), st.kilder.map((k) => h('div', { class: 'kilderad' }, h('div', {}, h('b', {}, k.navn), h('small', {}, k.krever || k.om || '')), h('span', { class: 'brikke ' + (k.aktiv ? 'grønn' : 'av') }, k.aktiv ? 'På' : 'Av'))),
      h('p', { class: 'under' }, `User-Agent mot kildene: ${st.userAgent}`)),
    h('div', { class: 'innst-seksjon' }, h('h3', {}, 'Cachen'), h('p', { class: 'under' }, `${st.cache.adresser} svar lagret (${Math.round(st.cache.byte / 1024)} kB). ${st.kall} kall til kildene siden start. Svarene brukes til tiden kilden oppgir (Expires).`),
      h('button', { class: 'knapp liten', onclick: async () => { const r = await api('DELETE', '/api/admin/cache', {}); S.data = {}; melding(`Tømte ${r.slettet} svar`); } }, 'Tøm cachen')),
    h('div', { class: 'innst-seksjon' }, h('h3', {}, 'Brukere'), brukere,
      h('div', { class: 'skjema-rad', style: 'margin-top:10px' }, nyNavn, nyPw, rolle, h('button', { class: 'knapp liten gull', onclick: async () => {
        try { await api('POST', '/api/admin/brukere', { brukernavn: nyNavn.value, passord: nyPw.value, rolle: rolle.value }); nyNavn.value = nyPw.value = ''; tegnBrukere((await api('GET', '/api/admin/brukere')).brukere); melding('Brukeren er laget'); } catch (e) { melding(e.message); }
      } }, 'Legg til'))),
    st.cloud ? h('div', { class: 'innst-seksjon' }, h('h3', {}, 'Skjold Cloud'), cloudSeksjon()) : null,
    h('p', { class: 'under', style: 'margin-top:18px' }, `Skjold Torden ${st.versjon || ''}`)], { etikett: 'Innstillinger' });
}
// ── «Forhåndsvis vær» (for utviklere) ─────────────────────────────────────────
/** Symbolet med diskret animasjon (bare der det er få, ikke i tabellene). */
function animert(el) { el.classList.add('animert'); return el; }
/** Kp nå justert for breddegraden (krav), så nordlyset på himmelen følger sjansen der du er. */
function kpNå(f) {
  const n = f?.nordlys, p = n?.perioder || [];
  const nå = p.filter((x) => x.tid <= Date.now()).pop() || p[0];
  if (!nå || nå.kp === null || nå.kp === undefined) return null;
  return nå.kp - (n.krav ?? 3) + 3;
}
const FV = { grunn: 'clearsky', tid: 'day', vind: 4, retning: 225, kp: 0 };
function settForhåndsvisning(f) {
  forhåndsvisHimmel(f);
  let brikke = $('#forhandsvis');
  if (!f) { brikke?.remove(); return; }
  const navn = (VÆRTYPER.find(([k]) => k === f.grunn) || [, f.grunn])[1];
  const kode = harTid(f.grunn) ? `${f.grunn}_${f.tid}` : f.grunn;
  const blad = (steg) => { const i = VÆRTYPER.findIndex(([k]) => k === f.grunn); settForhåndsvisning({ ...f, grunn: VÆRTYPER[(i + steg + VÆRTYPER.length) % VÆRTYPER.length][0] }); };
  const ny = h('div', { class: 'forhandsvis-brikke', id: 'forhandsvis', role: 'status' },
    h('button', { class: 'glassrund forrige', 'aria-label': 'Forrige værtype', onclick: () => blad(-1), html: IKON.pilNed }),
    h('button', { class: 'forhandsvis-navn', onclick: visForhåndsvis }, animert(symbol(kode, 24)), h('span', {}, navn)),
    h('button', { class: 'glassrund neste', 'aria-label': 'Neste værtype', onclick: () => blad(1), html: IKON.pilNed }),
    h('button', { class: 'glassrund', 'aria-label': 'Avslutt forhåndsvisningen', onclick: () => settForhåndsvisning(null), html: IKON.lukk }));
  if (brikke) brikke.replaceWith(ny); else document.body.append(ny);
}
/** ?vaer=heavysnow_night (og &vind=12&kp=6) viser en værtype direkte, f.eks. for skjermbilder. */
function startForhåndsvisning() {
  const p = new URLSearchParams(location.search), kode = p.get('vaer');
  if (!kode) return;
  const [grunn, tid = 'day'] = kode.split('_');
  if (!VÆRTYPER.some(([k]) => k === grunn)) return;
  Object.assign(FV, { grunn, tid, vind: Number(p.get('vind') ?? FV.vind), kp: Number(p.get('kp') ?? 0) });
  settForhåndsvisning({ ...FV });
}
function visForhåndsvis() {
  const nå = forhåndsvisning() || FV;
  const f = { ...nå };
  const seg = (nøkkel, valg) => {
    const el = h('div', { class: 'segment' }, valg.map(([v, navn]) => h('button', { 'aria-pressed': String(f[nøkkel] === v), onclick: (e) => {
      f[nøkkel] = v; el.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === e.currentTarget)));
      if (forhåndsvisning()) settForhåndsvisning({ ...f });
      tegnRutenett();
    } }, navn)));
    return el;
  };
  const rutenett = h('div', { class: 'vaertyper' });
  const tegnRutenett = () => rutenett.replaceChildren(...VÆRTYPER.map(([k, navn]) => h('button', { class: 'vaertype', 'aria-pressed': String(forhåndsvisning()?.grunn === k), onclick: () => {
    f.grunn = k; Object.assign(FV, f); settForhåndsvisning({ ...f }); lukkArk();
  } }, symbol(harTid(k) ? `${k}_${f.tid}` : k, 40), h('span', {}, navn))));
  tegnRutenett();
  ark([h('div', { class: 'ark-topp' }, h('h2', {}, 'Forhåndsvis vær'), lukkKnapp()),
    h('p', { class: 'under' }, 'Se himmelen for alle værtypene. Tallene i appen er fortsatt været der du er.'),
    h('div', { class: 'fv-valg' },
      h('span', {}, 'Tid'), seg('tid', [['day', 'Dag'], ['night', 'Natt'], ['polartwilight', 'Skumring']]),
      h('span', {}, 'Vind'), seg('vind', [[0, 'Stille'], [4, 'Bris'], [10, 'Frisk'], [18, 'Kuling']]),
      h('span', {}, 'Nordlys'), seg('kp', [[0, 'Av'], [6, 'Kp 6']])),
    rutenett,
    forhåndsvisning() ? h('button', { class: 'knapp', style: 'margin-top:14px;width:100%', onclick: () => { settForhåndsvisning(null); lukkArk(); } }, 'Vis været der du er') : null], { etikett: 'Forhåndsvis vær' });
}

// Skjold Cloud i innstillingene: status, «Koble til med kode» (som i oppsettet), nøkkel som reserve, og «Koble fra».
let cloudSjekk = null;
function cloudSeksjon() {
  const el = h('div', { class: 'cloud-seksjon' }, h('p', { class: 'under' }, 'Henter status …'));
  const tegn = (c) => {
    clearTimeout(cloudSjekk); cloudSjekk = null;
    if (c.connected) {
      const a = c.account;
      el.replaceChildren(
        h('div', { class: 'kilderad' }, h('div', {}, h('b', {}, 'Koblet til Skjold Cloud'),
          h('small', {}, a && (a.email || a.name) ? `Eier: ${a.email || a.name}` : (c.cloudUrl || '')),
          c.remote && c.remote.url ? h('small', {}, 'Skjold-adressen: ', h('a', { href: c.remote.url, target: '_blank', rel: 'noopener' }, c.remote.url.replace(/^https:\/\//, ''))) : null),
          h('span', { class: 'brikke ' + (c.oidc ? 'grønn' : 'av') }, c.oidc ? 'Logg inn med Skjold' : 'Innlogging venter')),
        h('p', { class: 'under' }, '«Logg inn med Skjold», appvelgeren og Skjold-adressen virker. Dem du deler Torden med i Skjold Cloud, kan logge inn.'),
        h('button', { class: 'knapp liten fare', onclick: async () => {
          if (!confirm('Koble Skjold Torden fra Skjold Cloud? «Logg inn med Skjold» og Skjold-adressen slutter å virke.')) return;
          try { const r = await api('DELETE', '/api/cloud', {}); tegn(r.status); melding(r.cloudError ? 'Koblet fra her. Skjold Cloud svarte ikke: ' + r.cloudError : 'Koblet fra Skjold Cloud'); }
          catch (e) { melding(e.message); }
        } }, 'Koble fra'));
      return;
    }
    const kode = c.code && c.code.state === 'pending' ? c.code : null;
    const nøkkel = h('input', { placeholder: 'skk_…', autocomplete: 'off', spellcheck: 'false', class: 'mono' });
    el.replaceChildren(...[
      h('p', { class: 'under' }, 'Ikke koblet. Koble til for «Logg inn med Skjold», appvelgeren og Skjold-adressen (https://torden.skjold-lab.com). Du trenger ingen nøkkel: få en kode og godkjenn den med Skjold-kontoen din.'),
      c.error ? h('p', { class: 'feillinje' }, ik('info'), h('span', {}, c.error)) : null,
      kode ? h('div', { class: 'kilderad' }, h('div', {}, h('span', { class: 'cloud-kode' }, kode.user_code), h('small', {}, 'Venter på godkjenning …')),
        h('a', { class: 'knapp liten gull', href: kode.verification_uri_complete || kode.verification_uri, target: '_blank', rel: 'noopener' }, 'Godkjenn')) : null,
      c.code && c.code.state !== 'pending' ? h('p', { class: 'feillinje' }, ik('info'), h('span', {}, c.code.state === 'expired' ? 'Koden gikk ut.' : c.code.state === 'denied' ? 'Koblingen ble avvist.' : c.code.error || 'Koden virket ikke.')) : null,
      h('div', { class: 'skjema-rad' },
        kode ? h('button', { class: 'knapp liten', onclick: async () => tegn(await api('DELETE', '/api/cloud/kode', {})) }, 'Avbryt')
          : h('button', { class: 'knapp liten gull', onclick: async (e) => { const k = e.currentTarget; k.disabled = true; try { tegn(await api('POST', '/api/cloud/kode', {})); } catch (x) { melding(x.message); k.disabled = false; } } }, 'Koble til med kode')),
      h('details', { class: 'cloud-nokkel' }, h('summary', {}, 'Har du en koblingsnøkkel?'),
        h('div', { class: 'skjema-rad', style: 'margin-top:8px' }, nøkkel, h('button', { class: 'knapp liten', onclick: async () => {
          try { tegn(await api('PUT', '/api/cloud/nokkel', { nokkel: nøkkel.value.trim() })); nøkkel.value = ''; } catch (e) { melding(e.message); }
        } }, 'Koble til')))].filter(Boolean));
    if (kode) cloudSjekk = setTimeout(async () => { if (!el.isConnected) return; try { tegn(await api('POST', '/api/cloud/kode/sjekk', {})); } catch { /* prøver ved neste visning */ } }, 3000);
  };
  api('GET', '/api/cloud').then(tegn).catch((e) => { el.replaceChildren(h('p', { class: 'under' }, e.message)); });
  return el;
}

start();
