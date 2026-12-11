// Familieplanen (#/kalender/familieplan): uka for husstanden på én side. Middager, henting og bringing, aktiviteter og gjøremål
// per dag, med farge per person og «Hvem tar det?» for det ingen har tatt. Gjentakende maler og varsler (kvelden før, morgenen
// samme dag) nederst. Tynn klient: serveren setter sammen uka (GET /api/familieplan/uke, server/familie/familieplan.js).
import { api, esc } from './util.js';
import { toast } from './toast.js';
import { pageCss } from './lib/page-css.js';
import { onLive } from './realtime.js';

const J = (path, method = 'GET', json) => api(path, { method, ...(json !== undefined ? { json } : {}) });
const say = (e) => toast(e?.message ?? String(e));
const FARGE = /^#[0-9a-f]{6}$/i;
const farge = (p) => (p?.color && FARGE.test(p.color) ? ` style="--fp-p:${p.color}"` : '');
const fargeHex = (c) => (c && FARGE.test(c) ? ` style="--fp-p:${c}"` : '');
const ini = (n) => (String(n ?? '').match(/\p{L}/gu) ?? ['•']).slice(0, 2).join('').toUpperCase();
const kl = (t) => (t ? String(t).replace(/:/g, '.') : '');
const UKEDAGER = [[1, 'Mandag'], [2, 'Tirsdag'], [3, 'Onsdag'], [4, 'Torsdag'], [5, 'Fredag'], [6, 'Lørdag'], [7, 'Søndag']];
const KJORING = [['ingen', 'Ingen kjøring'], ['bringing', 'Noen må bringe'], ['henting', 'Noen må hente'], ['begge', 'Noen må bringe og hente']];

let S = { start: null, data: null, laster: false };
let unLive = [];

export function render() {
  pageCss('familieplan');
  setTimeout(() => last(), 0);
  if (!unLive.length) unLive = ['tasks', 'meal:changed'].map((t) => onLive(t, () => { if (document.getElementById('fp')) last(); }));
  return '<section class="fp" id="fp" aria-busy="true"><h1>Familieplan</h1><p class="fp-sub">Laster uka …</p></section>';
}

async function last(start = S.start) {
  const root = document.getElementById('fp');
  if (!root || S.laster) return;
  S.laster = true;
  try {
    S.data = await J(`/familieplan/uke${start ? `?start=${encodeURIComponent(start)}` : ''}`);
    S.start = S.data.start;
    tegn(root);
  } catch (e) {
    root.innerHTML = `<h1>Familieplan</h1><p class="fp-sub">Kunne ikke laste uka: ${esc(e.message)}</p>`;
  } finally { S.laster = false; root.removeAttribute('aria-busy'); }
}

const datoTekst = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' });
function personChip(p, tekst = null) {
  if (!p) return '';
  return `<span class="fp-chip"${farge(p)}><span class="fp-dot" aria-hidden="true">${esc(p.initials || ini(p.name))}</span>${esc(tekst ?? (p.self ? `${p.name} (deg)` : p.name))}</span>`;
}
const taKnapp = (type, id) => `<button type="button" class="fp-b fp-pri" data-fp="ta" data-type="${type}" data-id="${id}">Jeg tar det</button>`;

function dagKort(d) {
  const rader = [];
  if (d.middag) rader.push(`<li class="fp-rad fp-middag"${farge(d.middag.person)}><span class="fp-ikon" aria-hidden="true">◐</span><div class="fp-grow"><div class="fp-t">${esc(d.middag.navn)}</div>
    <div class="fp-m">Middag${d.middag.kokk ? ` · ${esc(d.middag.person?.self ? 'du lager' : `${d.middag.kokk} lager`)}` : ''}${d.middag.fast ? ' · fast' : ''}</div></div></li>`);
  for (const a of d.aktiviteter) rader.push(`<li class="fp-rad fp-akt"${a.person ? farge(a.person) : fargeHex(a.farge)}><span class="fp-tid">${a.heldag ? 'Hele dagen' : esc(kl(a.tid))}</span><div class="fp-grow">
    <div class="fp-t">${esc(a.tittel)}</div><div class="fp-m">${[a.sted, a.person ? (a.person.self ? 'deg' : a.person.name) : null, a.malId ? 'hver uke' : null].filter(Boolean).map(esc).join(' · ')}</div></div></li>`);
  for (const k of d.kjoring) rader.push(`<li class="fp-rad fp-kj${k.ledig ? ' fp-ledig' : ''}${k.ferdig ? ' fp-ferdig' : ''}"${farge(k.for)}><span class="fp-tid">${esc(kl(k.tid))}</span><div class="fp-grow">
    <div class="fp-t">${esc(k.tittel)}</div><div class="fp-m">${esc(k.hendelse)}</div>
    <div class="fp-acts">${k.ferdig ? '<span class="fp-pill fp-ok">Gjort</span>' : k.hvem ? `${personChip(k.hvem, k.hvem.self ? 'Du kjører' : `${k.hvem.name} kjører`)}${k.hvem.self ? `<button type="button" class="fp-b" data-fp="gi-fra" data-type="kjoring" data-id="${k.id}">Si fra meg</button>` : ''}`
      : `<span class="fp-pill fp-apen">Hvem tar det?</span>${taKnapp('kjoring', k.id)}`}</div></div></li>`);
  for (const g of d.gjoremal) rader.push(`<li class="fp-rad fp-gj${g.ledig ? ' fp-ledig' : ''}${g.ferdig ? ' fp-ferdig' : ''}"${farge(g.hvem)}><span class="fp-ikon" aria-hidden="true">${g.ferdig ? '✓' : '○'}</span><div class="fp-grow">
    <div class="fp-t">${esc(g.tittel)}</div><div class="fp-m">${[g.tid ? kl(g.tid) : null, g.liste].filter(Boolean).map(esc).join(' · ')}</div>
    <div class="fp-acts">${g.hvem ? personChip(g.hvem) : g.ledig ? `<span class="fp-pill fp-apen">Hvem tar det?</span>${taKnapp('gjoremal', g.id)}` : ''}</div></div></li>`);
  return `<article class="fp-dag${d.idag ? ' fp-idag' : ''}" aria-label="${esc(`${d.ukedag} ${datoTekst(d.dato)}`)}">
    <header><span class="fp-ukedag">${esc(d.ukedag)}</span><span class="fp-dato">${esc(datoTekst(d.dato))}</span>${d.idag ? '<span class="fp-pill">I dag</span>' : ''}</header>
    ${rader.length ? `<ul class="fp-liste">${rader.join('')}</ul>` : '<p class="fp-tom">Ingenting planlagt</p>'}</article>`;
}

function malSkjema(personer, m = null) {
  const v = (k, std = '') => esc(m?.[k] ?? std);
  return `<form class="fp-skjema" data-fp-skjema="mal"${m ? ` data-id="${m.id}"` : ''}>
    <label class="fp-full">Hva<input name="tittel" required maxlength="80" placeholder="Fotball" value="${v('tittel')}"></label>
    <label>Dag<select name="ukedag">${UKEDAGER.map(([n, t]) => `<option value="${n}"${(m?.ukedag ?? 2) === n ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>Hvem<select name="person"><option value="">Ingen bestemt</option>${personer.map((p) => `<option value="${esc(p.userId)}"${m?.person?.userId === p.userId ? ' selected' : ''}>${esc(p.self ? `${p.name} (deg)` : p.name)}</option>`).join('')}</select></label>
    <label>Fra<input type="time" name="start" required value="${v('start', '17:00')}"></label>
    <label>Til<input type="time" name="slutt" required value="${v('slutt', '18:00')}"></label>
    <label class="fp-full">Kjøring<select name="kjoring">${KJORING.map(([k, t]) => `<option value="${k}"${(m?.kjoring ?? 'begge') === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    <label class="fp-full">Sted (valgfritt)<input name="sted" maxlength="120" value="${v('sted')}"></label>
    <div class="fp-full fp-acts"><button class="fp-b fp-pri" type="submit">${m ? 'Lagre' : 'Legg til mal'}</button>${m ? '<button class="fp-b" type="button" data-fp="avbryt">Avbryt</button>' : ''}</div>
  </form>`;
}

function varselSkjema(v) {
  return `<form class="fp-skjema" data-fp-skjema="varsler">
    <label class="fp-sjekk fp-full"><input type="checkbox" name="kveldPaa"${v.kveld ? ' checked' : ''}> Kvelden før, kl.<input type="time" name="kveld" value="${esc(v.kveld ?? '20:00')}" aria-label="Klokkeslett kvelden før"></label>
    <label class="fp-sjekk fp-full"><input type="checkbox" name="morgenPaa"${v.morgen ? ' checked' : ''}> Morgenen samme dag, kl.<input type="time" name="morgen" value="${esc(v.morgen ?? '07:00')}" aria-label="Klokkeslett om morgenen"></label>
    <label class="fp-sjekk"><input type="checkbox" name="push"${v.push ? ' checked' : ''}> Push</label>
    <label class="fp-sjekk"><input type="checkbox" name="epost"${v.epost ? ' checked' : ''}${v.epostTil ? '' : ' disabled'}> E-post${v.epostTil ? ` til ${esc(v.epostTil)}` : ''}</label>
    ${!v.epostTil ? '<p class="fp-m fp-full">E-post krever en e-postadresse (egen SMTP eller Skjold-konto).</p>' : !v.epostKlar ? '<p class="fp-m fp-full">Koble til Skjold Cloud eller egen SMTP for å sende e-post.</p>' : ''}
    <div class="fp-full fp-acts"><button class="fp-b fp-pri" type="submit">Lagre varsler</button></div>
  </form>`;
}

function tegn(root) {
  const w = S.data;
  const personer = w.personer ?? [];
  root.innerHTML = `<div class="fp-topp"><div><h1>Familieplan</h1><p class="fp-sub">Uke ${w.uke} · ${esc(datoTekst(w.start))}–${esc(datoTekst(w.slutt))}</p></div>
      <nav class="fp-uker" aria-label="Velg uke"><button type="button" class="fp-b" data-fp="forrige" aria-label="Forrige uke">‹</button><button type="button" class="fp-b" data-fp="idag">Denne uka</button><button type="button" class="fp-b" data-fp="neste" aria-label="Neste uke">›</button></nav></div>
    <div class="fp-folk" aria-label="Hvem har hva denne uka">${personer.map((p) => personChip(p, `${p.self ? `${p.name} (deg)` : p.name} · ${p.antall}`)).join('')}</div>
    <section class="fp-kort fp-hvem" aria-labelledby="fp-hvem-t"><h2 id="fp-hvem-t">Hvem tar det?</h2>
      ${w.ledige.length ? `<ul class="fp-liste">${w.ledige.map((x) => `<li class="fp-rad"><span class="fp-tid">${esc(x.ukedag.slice(0, 3))} ${esc(kl(x.tid))}</span><div class="fp-grow"><div class="fp-t">${esc(x.tittel)}</div><div class="fp-m">${x.type === 'kjoring' ? 'Kjøring' : 'Gjøremål'}</div></div>${taKnapp(x.type, x.id)}</li>`).join('')}</ul>`
        : `<p class="fp-tom">${esc(w.ledigeTekst)}.</p>`}
    </section>
    <div class="fp-uke">${w.dager.map(dagKort).join('')}</div>
    <div class="fp-bunn">
      <section class="fp-kort" aria-labelledby="fp-maler-t"><h2 id="fp-maler-t">Faste aktiviteter</h2>
        <p class="fp-m">Gjentas hver uke og havner i familiekalenderen. Trenger de kjøring, får alle «Hvem tar det?».</p>
        ${w.maler.length ? `<ul class="fp-liste">${w.maler.map((m) => `<li class="fp-rad"${farge(m.person)}><div class="fp-grow"><div class="fp-t">${esc(m.tekst)}</div>${m.sted ? `<div class="fp-m">${esc(m.sted)}</div>` : ''}</div>
          ${m.kanEndre ? `<button type="button" class="fp-b" data-fp="endre-mal" data-id="${m.id}">Endre</button><button type="button" class="fp-b fp-fare" data-fp="slett-mal" data-id="${m.id}" aria-label="Slett «${esc(m.tittel)}»">Slett</button>` : ''}</li>`).join('')}</ul>` : ''}
        <div id="fp-mal-skjema">${malSkjema(personer)}</div>
      </section>
      <section class="fp-kort" aria-labelledby="fp-varsler-t"><h2 id="fp-varsler-t">Varsler</h2>
        <p class="fp-m">Det som gjelder deg, middagen og det ingen har tatt.</p>${varselSkjema(w.varsler)}</section>
    </div>`;
}

async function handling(el) {
  const a = el.dataset.fp;
  if (a === 'forrige' || a === 'neste') { const d = new Date(`${S.start}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + (a === 'neste' ? 7 : -7)); return last(d.toISOString().slice(0, 10)); }
  if (a === 'idag') { S.start = null; return last(null); }
  if (a === 'ta' || a === 'gi-fra') {
    el.disabled = true;
    try { await J(`/familieplan/${a}`, 'POST', { type: el.dataset.type, id: +el.dataset.id }); toast(a === 'ta' ? 'Du tar det' : 'Du har sagt fra deg kjøringen'); } catch (e) { say(e); }
    return last();
  }
  if (a === 'slett-mal') {
    if (!confirm('Slette den faste aktiviteten? Kommende hendelser i familiekalenderen slettes også.')) return;
    try { await J(`/familieplan/maler/${el.dataset.id}`, 'DELETE'); } catch (e) { say(e); }
    return last();
  }
  if (a === 'endre-mal') {
    const m = S.data.maler.find((x) => String(x.id) === el.dataset.id);
    const slot = document.getElementById('fp-mal-skjema');
    if (m && slot) { slot.innerHTML = malSkjema(S.data.personer, m); slot.querySelector('input')?.focus(); }
    return;
  }
  if (a === 'avbryt') { const slot = document.getElementById('fp-mal-skjema'); if (slot) slot.innerHTML = malSkjema(S.data.personer); }
}

async function send(form) {
  const f = new FormData(form);
  if (form.dataset.fpSkjema === 'mal') {
    const b = { tittel: f.get('tittel'), ukedag: +f.get('ukedag'), person: f.get('person') || null, start: f.get('start'), slutt: f.get('slutt'), kjoring: f.get('kjoring'), sted: f.get('sted') };
    try {
      if (form.dataset.id) await J(`/familieplan/maler/${form.dataset.id}`, 'PATCH', b); else await J('/familieplan/maler', 'POST', b);
      toast('Lagret');
    } catch (e) { return say(e); }
    return last();
  }
  if (form.dataset.fpSkjema === 'varsler') {
    try {
      await J('/familieplan/varsler', 'PUT', { kveld: f.get('kveldPaa') ? f.get('kveld') : null, morgen: f.get('morgenPaa') ? f.get('morgen') : null, push: !!f.get('push'), epost: !!f.get('epost') });
      toast('Varslene er lagret');
    } catch (e) { return say(e); }
    return last();
  }
}

/** Lytterne kobles én gang, på visningen (app.js BIND). */
export function bind(view) {
  view.addEventListener('click', (e) => {
    const el = e.target.closest('#fp [data-fp]');
    if (el) { e.preventDefault(); handling(el); }
  });
  view.addEventListener('submit', (e) => {
    const form = e.target.closest('#fp form[data-fp-skjema]');
    if (form) { e.preventDefault(); send(form); }
  });
}
