// Skjold Huske på /huske/: påminnelser og huskelister. Tynn klient: alt den viser (faste lister, seksjoner, tekster som
// «fre 18. des 10:00», stolpemåleren, «Delt med …») kommer ferdig fra GET /api/huske, og «Skriv som du snakker» tolkes av
// POST /api/huske/parse. Kontrakten står i docs/huske-kontrakt.md.
// - Én, to eller tre kolonner etter bredden: <600 px lister ELLER oppgaver (detaljer som ark), <1100 px lister og oppgaver
//   (detaljer som panel), ellers lister, oppgaver og detaljer.
// - Sanntid via /api/ws (oppgaver og lister hentes på nytt), varsel i siden når en påminnelse kommer mens siden er åpen.
// - Dra og slipp: oppgaver i en liste (egen rekkefølge) og til en annen liste, og lister mellom grupper.
// - Tastatur: / søk, n ny oppgave, Esc lukker, ↑/↓ velger oppgave, x ferdig, m merk.
import { api, esc, ic, sjekkIkon, avatar, skjema, $, $$ } from './felles.js';
import { lagTopp } from './topp.js';
import { onLive } from '../realtime.js';

const ROOT = $('#hk');
const SMARTE = ['na', 'fremover', 'merket', 'meg', 'alt', 'gjort'];
const REP = [['none', 'Gjentas ikke'], ['daily', 'Hver dag'], ['weekdays', 'Hverdager'], ['weekly', 'Hver uke'], ['biweekly', 'Annenhver uke'], ['monthly', 'Hver måned'], ['yearly', 'Hvert år']];
const EARLY = [['none', 'Når tiden kommer'], ['5m', '5 min før'], ['15m', '15 min før'], ['30m', '30 min før'], ['1h', '1 time før'], ['1d', '1 dag før'], ['2d', '2 dager før'], ['1w', '1 uke før']];
const STEDER = [['store', 'Ved butikken'], ['home', 'Når jeg kommer hjem'], ['leave', 'Når jeg drar hjemmefra'], ['work', 'Når jeg kommer på jobb'], ['cabin', 'Når jeg kommer på hytta']];

const S = { d: null, items: new Map(), view: null, sel: null, lastId: null, doneOpen: false, k: 3, liste: false, sok: '', just: new Set(), places: [], snooze: null, detailDirty: false };
const listOf = (id) => S.d?.lists.find((l) => l.id === id) ?? null;
const memberOf = (id) => S.d?.members.find((m) => m.id === id) ?? null;
const isList = () => !!S.view && !SMARTE.includes(S.view) && S.view !== 'sok';

/* ---------------- Tema og kolonner ---------------- */

let temaValg = null; try { temaValg = localStorage.getItem('hk_tema'); } catch { /* */ }
const tema = () => temaValg || (matchMedia('(prefers-color-scheme: light)').matches ? 'lys' : 'mork');
function settTema() {
  const t = tema();
  for (const el of [ROOT, document.documentElement]) { el.classList.toggle('lys', t === 'lys'); el.classList.toggle('mork', t === 'mork'); }
  $('#hk-tema').innerHTML = ic(t === 'lys' ? 'maane' : 'sol', 18);
}
$('#hk-tema').addEventListener('click', () => {
  temaValg = tema() === 'lys' ? 'mork' : 'lys';
  try { localStorage.setItem('hk_tema', temaValg); } catch { /* */ }
  settTema();
});
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', settTema);

function kolonner() {
  const k = innerWidth < 600 ? 1 : innerWidth < 1100 ? 2 : 3;
  if (k === S.k && ROOT.classList.contains(`k${k}`)) return false;
  S.k = k;
  ROOT.classList.remove('k1', 'k2', 'k3');
  ROOT.classList.add(`k${k}`);
  return true;
}
addEventListener('resize', () => { if (kolonner() && S.d) tegn(); });

/* ---------------- Ruting (#/na, #/liste/<id>, #/oppgave/<id>, #/ny) ---------------- */

function lesHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [a, b] = h.split('/');
  if (a === 'oppgave' && b) {
    const it = S.items.get(+b);
    S.sel = +b;
    if (it && (!S.view || S.view === 'na') && it.list) S.view = it.list;
    if (!S.view) S.view = 'na';
  } else if (a === 'liste' && b) { S.view = decodeURIComponent(b); S.liste = true; }
  else if (SMARTE.includes(a)) { S.view = a; S.liste = true; }
  else if (a === 'ny') { S.view = S.view ?? 'na'; S.liste = true; setTimeout(() => $('#hk-ny')?.focus(), 50); }
  else { S.liste = false; if (!S.view) S.view = 'na'; }
  if (a === 'oppgave' || S.k > 1) S.liste = S.liste || a === 'oppgave';
  ROOT.classList.toggle('liste', S.liste);
}
const gaTil = (view) => { location.hash = SMARTE.includes(view) ? `#/${view}` : `#/liste/${encodeURIComponent(view)}`; };
addEventListener('hashchange', () => { lesHash(); tegn(); });

/* ---------------- Data ---------------- */

let henter = null;
async function hent() {
  if (henter) return henter;
  henter = (async () => {
    try {
      const d = await api('/api/huske');
      S.d = d;
      S.items = new Map(d.items.map((x) => [x.id, x]));
      if (isList() && !listOf(S.view)) S.view = 'na';
      tegn();
    } catch (e) { if (!S.d) $('#hk-tasks').innerHTML = `<div class="hk-empty"><b>Fikk ikke hentet Huske</b><span>${esc(e.message)}</span></div>`; }
    finally { henter = null; }
  })();
  return henter;
}
let igjen = null;
const hentSnart = () => { clearTimeout(igjen); igjen = setTimeout(hent, 150); };

/* ---------------- Tegning ---------------- */

function tegn() {
  if (!S.d) return;
  ROOT.classList.toggle('liste', S.liste);
  tegnSide();
  tegnOppgaver();
  tegnDetaljer();
}

function tegnSide() {
  const d = S.d, nav = $('#hk-side');
  const sel = (v) => (S.view === v && (S.k > 1 || S.liste) ? ' sel' : '');
  const li = (id) => {
    const l = listOf(id);
    if (!l) return '';
    const others = l.members.filter((m) => m.userId !== d.me.id);
    const over = S.d.items.filter((x) => x.list === id && !x.done && x.dueState === 'over').length;
    return `<button type="button" class="hk-li${sel(id)}" data-liste="${esc(id)}" draggable="true" style="--c:${esc(l.color ?? '')}">
      <span class="dot"></span><span class="nm">${esc(l.name)}</span>
      ${over ? `<span class="over" title="${over} forfalt">!</span>` : ''}
      ${others.length ? `<span class="hk-avs">${others.slice(0, 3).map((m) => avatar(m)).join('')}</span>` : ''}
      <span class="ct">${l.open || ''}</span></button>`;
  };
  nav.innerHTML = `
    <div class="hk-hello"><h1>Huske</h1><p>${esc(d.hello)}</p></div>
    <div class="hk-tiles">${d.smart.map((s) => `<button type="button" class="hk-tile${sel(s.id)}" data-v="${s.id}" title="${esc(s.description)}">
      <span class="hk-tile-top"><span class="hk-tile-ic">${ic(s.icon, 16, 2.2)}</span><span class="hk-tile-n">${s.count}</span></span><span class="hk-tile-l">${esc(s.name)}</span></button>`).join('')}</div>
    ${d.groups.map((g) => `<div class="hk-grp${g.collapsed ? ' lukket' : ''}" data-gruppe="${esc(g.id)}">
      <button type="button" class="hk-over" data-gruppe-hode="${esc(g.id)}" title="Klikk for å lukke eller åpne. Dobbeltklikk for å gi nytt navn."><span>${esc(g.name)}</span>${ic('pil', 12)}</button>
      ${g.lists.map(li).join('')}</div>`).join('')}
    ${d.ungrouped.length ? `<div class="hk-grp" data-gruppe=""><span class="hk-over"><span>Lister</span></span>${d.ungrouped.map(li).join('')}</div>` : ''}
    <div><button type="button" class="hk-newlist" data-ny="liste">${ic('pluss', 16)}<span>Ny liste</span></button>
    <button type="button" class="hk-newlist" data-ny="gruppe">${ic('mappe', 16)}<span>Ny gruppe</span></button></div>
    ${d.ha?.enabled ? `<div class="hk-sync"><i></i><span>${esc(d.ha.text)}</span></div>` : ''}`;
}

const meterHtml = (n) => `<span class="hk-meter" title="${n} av 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;

function seksjoner() {
  const d = S.d;
  if (S.view === 'sok') {
    const q = S.sok.toLowerCase();
    const treff = d.items.filter((x) => !x.archived && [x.title, x.note, listOf(x.list)?.name, memberOf(x.assignee)?.name].some((s) => String(s ?? '').toLowerCase().includes(q)));
    return { tittel: `Søk: «${S.sok}»`, sub: `${treff.length} treff`, sek: [{ key: 'apne', title: null, ids: treff.filter((x) => !x.done).map((x) => x.id) }, { key: 'gjort', title: 'Gjort', ids: treff.filter((x) => x.done).map((x) => x.id) }] };
  }
  if (isList()) {
    const l = listOf(S.view);
    return { liste: l, tittel: l.name, sub: l.sub, sek: [{ key: 'apne', title: null, ids: l.order }], gjort: l.doneIds };
  }
  const s = d.smart.find((x) => x.id === S.view);
  return { tittel: s.name, sub: `${s.description} · ${s.count}`, sek: d.views[S.view] };
}

let addBygd = false;
function tegnOppgaver() {
  const main = $('#hk-tasks');
  if (!addBygd) {
    main.innerHTML = `<div class="hk-ptop"><button type="button" class="hk-back" data-tilbake>${ic('tilbake', 18, 2.4)}<span>Lister</span></button></div>
      <div class="hk-thead" id="hk-thead"></div>
      <div class="hk-add"><label class="hk-addbar"><span class="hk-spark">${ic('spark', 18)}</span><span class="hk-sr">Ny oppgave</span>
        <input id="hk-ny" type="text" autocomplete="off" enterkeyhint="done" placeholder="Ny oppgave … prøv «tannlege fredag kl 10»" maxlength="400">
        <button type="button" class="hk-go" id="hk-go" aria-label="Legg til">${ic('pluss', 18, 2.6)}</button></label>
        <div class="hk-parse" id="hk-parse" aria-live="polite"></div></div>
      <div class="hk-scroll" id="hk-scroll"></div>`;
    addBygd = true;
    kobleNy();
  }
  const v = seksjoner();
  const l = v.liste;
  const others = l ? l.members.filter((m) => m.userId !== S.d.me.id) : [];
  $('#hk-thead').innerHTML = `<h1 class="hk-h1"${l ? ` style="--c:${esc(l.color ?? '')}"` : ''}>${l ? '<span class="dot"></span>' : ''}<span class="nm">${esc(v.tittel)}</span>${l ? meterHtml(l.meter) : ''}</h1>
    <div class="hk-sub"><span>${esc(v.sub)}</span></div>
    ${l ? `<div class="hk-shared">${others.length ? `<span class="hk-avs">${l.members.slice(0, 4).map((m) => avatar(m)).join('')}</span><span>${esc(l.sharedText)}</span>` : '<span>Bare deg</span>'}<span class="sp"></span>
      <button type="button" class="hk-pill" data-del-liste>${ic('del', 15)}<span>Del</span></button></div>` : ''}`;
  const sc = $('#hk-scroll');
  const top = sc.scrollTop;
  let html = '';
  let antall = 0;
  for (const s of v.sek) {
    const rows = s.ids.map((id) => S.items.get(id)).filter(Boolean);
    if (!rows.length) continue;
    antall += rows.length;
    if (s.title) html += `<div class="hk-sec${s.tone === 'over' ? ' over' : ''}"${s.color ? ` style="--c:${esc(s.color)}"` : ''}>${s.color ? '<span class="dot"></span>' : ''}${esc(s.title)} · ${rows.length}</div>`;
    html += rows.map((x) => rad(x, !!l)).join('');
  }
  if (v.gjort?.length) {
    html += `<button type="button" class="hk-doneh${S.doneOpen ? ' open' : ''}" data-gjort-vis>${ic('pil', 12)}<span>Gjort · ${v.gjort.length}</span></button>`;
    if (S.doneOpen) html += v.gjort.map((id) => S.items.get(id)).filter(Boolean).map((x) => rad(x, true)).join('');
  }
  if (!antall && !v.gjort?.length) html += `<div class="hk-empty">${ic(S.view === 'gjort' ? 'gjort' : 'spark', 28, 1.6)}<b>${S.view === 'na' ? 'Ingenting nå' : S.view === 'sok' ? 'Ingen treff' : 'Tomt her'}</b><span>${S.view === 'sok' ? 'Prøv et annet ord.' : 'Skriv det du vil huske i feltet over, slik du ville sagt det.'}</span></div>`;
  sc.innerHTML = html;
  sc.scrollTop = top;
  S.just.clear();
}

function rad(x, iListe) {
  const l = listOf(x.list);
  const meta = [];
  if (x.dueText) meta.push(`<span class="${x.dueState === 'over' ? 'over' : x.dueState === 'today' ? 'today' : ''}">${ic('dato', 12)}${esc(x.dueText)}</span>`);
  if (x.snoozeUntil) meta.push(`<span class="today">${ic('varsel', 12)}Utsatt</span>`);
  if (x.repText) meta.push(`<span>${ic('rep', 12)}${esc(x.repText)}</span>`);
  if (x.subsText) meta.push(`<span>${ic('liste', 12)}${esc(x.subsText)}</span>`);
  if (x.placeText) meta.push(`<span>${ic('sted', 12)}${esc(x.placeText)}</span>`);
  if (!iListe && l) meta.push(`<span style="--c:${esc(l.color ?? '')}"><i class="ldot"></i>${esc(l.name)}</span>`);
  if (x.glimt) meta.push(`<span>${ic('spark', 12)}Glimt</span>`);
  const who = x.assignee && x.assignee !== S.d.me.id ? memberOf(x.assignee) : x.assignee && l?.shared ? memberOf(x.assignee) : null;
  const dra = iListe && !x.done && S.k > 1;
  return `<div class="hk-row${x.done ? ' done' : ''}${S.sel === x.id ? ' sel' : ''}${S.just.has(x.id) ? ' just' : ''}" data-id="${x.id}"${dra ? ' draggable="true"' : ''}>
    ${dra ? `<span class="hk-grip">${ic('grip', 14, 3)}</span>` : ''}
    <button type="button" class="hk-check" data-check aria-label="${x.done ? 'Merk som ikke gjort' : 'Merk som gjort'}">${sjekkIkon()}<span class="hk-burst"></span></button>
    <div class="hk-body" data-apne><span class="hk-title">${esc(x.title)}</span>${meta.length ? `<span class="hk-meta">${meta.join('')}</span>` : ''}</div>
    ${who ? avatar({ ...who, color: l?.members.find((m) => m.userId === who.id)?.color }) : ''}
    ${x.flag ? '<span class="hk-flag" title="Merket"></span>' : ''}</div>`;
}

/* ---------------- Detaljer ---------------- */

function tegnDetaljer() {
  const el = $('#hk-detail');
  const x = S.sel ? S.items.get(S.sel) : null;
  $('.hk-scrim')?.remove();
  if (!x) {
    el.classList.add('tom');
    el.innerHTML = `<div class="hk-dempty">${ic('spark', 26, 1.6)}<b>Velg en oppgave</b><span>Eller skriv en ny, slik du ville sagt det.</span>
      <div class="hk-keys"><span>/</span><span>Søk</span><span>n</span><span>Ny oppgave</span><span>↑ ↓</span><span>Velg</span><span>x</span><span>Ferdig</span><span>m</span><span>Merk</span><span>Esc</span><span>Lukk</span></div></div>`;
    return;
  }
  if (el.contains(document.activeElement) && S.detailDirty !== 'tving') { S.detailDirty = true; return; }
  S.detailDirty = false;
  el.classList.remove('tom');
  if (S.k < 3) { const s = document.createElement('button'); s.type = 'button'; s.className = 'hk-scrim'; s.setAttribute('aria-label', 'Lukk'); s.addEventListener('click', lukkDetaljer); el.before(s); }
  const l = listOf(x.list);
  const who = memberOf(x.assignee);
  const opt = (arr, cur) => arr.map(([v, t]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('');
  const stedNa = x.geo ? `p:${S.places.find((p) => p.lat === x.geo.lat && p.lon === x.geo.lon)?.id ?? 'geo'}` : x.place ?? '';
  const sub = (x.subs ?? []).map((s) => `<button type="button" class="hk-subrow${s.done ? ' on' : ''}" data-sub="${esc(s.id)}"><span class="hk-check">${sjekkIkon()}</span><span class="txt">${esc(s.n)}</span></button>`).join('');
  const lager = memberOf(x.createdBy);
  const laget = x.createdAtIso ? new Date(x.createdAtIso).toLocaleDateString('nb-NO', { timeZone: 'Europe/Oslo', day: 'numeric', month: 'short' }) : '';
  el.innerHTML = `<div class="hk-grab"></div>
    <div class="hk-dtop"><span class="hk-chip" style="--c:${esc(l?.color ?? '')}"><span class="dot"></span>${esc(l?.name ?? 'Uten liste')}</span><span class="sp"></span>
      <button type="button" class="hk-flagbtn${x.flag ? ' on' : ''}" data-merk>${ic('merket', 13)}<span>${x.flag ? 'Merket' : 'Merk'}</span></button>
      <button type="button" class="hk-icbtn" data-lukk aria-label="Lukk">${ic('lukk', 16)}</button></div>
    <div class="hk-dtitle${x.done ? ' done' : ''}"><button type="button" class="hk-check" data-dcheck aria-label="${x.done ? 'Merk som ikke gjort' : 'Merk som gjort'}">${sjekkIkon()}</button>
      <textarea id="hk-dtittel" rows="1" maxlength="200" aria-label="Tittel">${esc(x.title)}</textarea></div>
    <div class="hk-fields">
      <label class="hk-f"><span class="ic">${ic('dato')}</span><span class="lbl">Dato</span><span class="val${x.due ? '' : ' dim'}">${esc(x.due ? x.dueText.replace(/ \d\d:\d\d$/, '') : 'Legg til')}</span>${x.due ? '<button type="button" class="x" data-tom="due" aria-label="Fjern dato">×</button>' : ''}<input type="date" data-felt="due" value="${esc(x.due ?? '')}"></label>
      <label class="hk-f"><span class="ic">${ic('tid')}</span><span class="lbl">Tid</span><span class="val${x.time ? '' : ' dim'}">${esc(x.time ?? 'Hele dagen')}</span>${x.time ? '<button type="button" class="x" data-tom="time" aria-label="Fjern tid">×</button>' : ''}<input type="time" data-felt="time" value="${esc(x.time ?? '')}"></label>
      <label class="hk-f"><span class="ic">${ic('rep')}</span><span class="lbl">Gjentas</span><span class="val${x.repText ? '' : ' dim'}">${esc(x.repText ?? 'Gjentas ikke')}</span><select data-felt="rep" aria-label="Gjentas">${opt(REP, x.rep)}</select></label>
      <label class="hk-f"><span class="ic">${ic('varsel')}</span><span class="lbl">Varsle meg</span><span class="val gold">${esc(x.remindAt ? (EARLY.find(([v]) => v === x.early)?.[1] ?? 'Når tiden kommer') : x.due ? 'Når tiden kommer' : 'Sett en dato først')}</span><select data-felt="early" aria-label="Varsle meg">${opt(EARLY, x.early)}</select></label>
      <label class="hk-f"><span class="ic">${ic('sted')}</span><span class="lbl">Sted</span><span class="val${x.placeText ? '' : ' dim'}">${esc(x.placeText ?? 'Legg til sted')}</span><select data-felt="sted" aria-label="Sted"><option value="">Ingen</option>${opt(STEDER, stedNa)}${S.places.map((p) => `<option value="p:${esc(p.id)}"${stedNa === `p:${p.id}` ? ' selected' : ''}>Når jeg kommer til ${esc(p.name)}</option>`).join('')}${stedNa === 'p:geo' ? `<option value="p:geo" selected>${esc(x.placeText)}</option>` : ''}</select></label>
      <label class="hk-f"><span class="ic">${ic('person')}</span><span class="lbl">Hvem gjør det</span><span class="val${who ? '' : ' dim'}">${who ? `${avatar(who)}${esc(who.name.split(' ')[0])}` : 'Ingen'}</span><select data-felt="assignee" aria-label="Hvem gjør det"><option value="">Ingen</option>${(l ? l.members.map((m) => [m.userId, m.name]) : [[S.d.me.id, S.d.me.name]]).map(([v, t]) => `<option value="${esc(v)}"${v === x.assignee ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
      <label class="hk-f"><span class="ic">${ic('liste')}</span><span class="lbl">Liste</span><span class="val">${esc(l?.name ?? 'Uten liste')}</span><select data-felt="list" aria-label="Liste">${S.d.lists.map((o) => `<option value="${esc(o.id)}"${o.id === x.list ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select></label>
    </div>
    ${x.remindAt && !x.done ? `<div class="hk-dsec"><span>Påminnelse</span><span>${esc(new Date(x.remindAt).toLocaleString('nb-NO', { timeZone: 'Europe/Oslo', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}${x.snoozeUntil ? ' · utsatt' : ''}</span></div>
      <div class="hk-snooze">${(S.snooze ?? []).map((o) => `<button type="button" data-utsett="${esc(o.id)}">${esc(o.label)}</button>`).join('')}${x.snoozeUntil ? '<button type="button" data-utsett-av>Fjern utsettelse</button>' : ''}</div>` : ''}
    <div class="hk-dsec"><span>Underoppgaver</span><span>${esc(x.subsText ?? '')}</span></div>
    ${sub}<label class="hk-subadd">${ic('pluss', 15)}<input id="hk-subny" type="text" placeholder="Legg til underoppgave" maxlength="120"></label>
    <div class="hk-dsec"><span>Notat</span></div>
    <textarea class="hk-note" id="hk-notat" placeholder="Skriv et notat" maxlength="2000">${esc(x.note ?? '')}</textarea>
    ${x.sourceText ? `<div class="hk-glimt">${ic('spark', 15)}<span>Laget av Glimt fra <b>«${esc(x.sourceText)}»</b></span></div>` : ''}
    <div class="hk-dfoot"><span>Laget ${esc(laget)} · av ${esc(lager?.id === S.d.me.id ? 'deg' : lager?.name ?? 'ukjent')}</span><button type="button" class="hk-del" data-slett>Slett</button></div>`;
}
function lukkDetaljer() {
  S.sel = null;
  if (location.hash.startsWith('#/oppgave/')) history.replaceState(null, '', S.view ? (SMARTE.includes(S.view) ? `#/${S.view}` : `#/liste/${encodeURIComponent(S.view)}`) : '#/');
  tegn();
}
function velg(id) {
  S.sel = id;
  history.replaceState(null, '', `#/oppgave/${id}`);
  S.detailDirty = 'tving';
  tegn();
}

/* ---------------- Endringer ---------------- */

async function patch(id, body, melding) {
  try {
    const r = await api(`/api/tasks/${id}`, 'PATCH', body);
    S.items.set(id, r.item);
    if (melding) toast(melding);
    S.detailDirty = 'tving';
    await hent();
  } catch (e) { toast(e.message); }
}
async function ferdig(id, rowEl) {
  const x = S.items.get(id);
  if (!x) return;
  if (x.done) { await patch(id, { done: false }, 'Ikke gjort likevel'); return; }
  rowEl?.classList.add('checking');
  await new Promise((r) => setTimeout(r, rowEl ? 900 : 0));
  try {
    const r = await api(`/api/huske/tasks/${id}/complete`, 'POST');
    toast(r.toast ?? 'Gjort', '', async () => { await api(`/api/tasks/${id}`, 'PATCH', { done: false }); if (r.next) await api(`/api/tasks/${r.next.id}`, 'DELETE').catch(() => {}); hent(); });
  } catch (e) { toast(e.message); }
  await hent();
}

let toastT = null;
function toast(tekst, detalj = '', angre = null) {
  $('.hk-toast')?.remove();
  const t = document.createElement('div');
  t.className = 'hk-toast'; t.setAttribute('role', 'status');
  t.innerHTML = `<span>${esc(tekst)}</span>${detalj ? `<span class="mono">${esc(detalj)}</span>` : ''}${angre ? '<button type="button" class="mono" data-angre style="color:inherit;text-decoration:underline">Angre</button>' : ''}`;
  if (angre) t.querySelector('[data-angre]').addEventListener('click', () => { t.remove(); angre(); });
  ROOT.append(t);
  clearTimeout(toastT);
  toastT = setTimeout(() => t.remove(), angre ? 6000 : 3200);
}

/* ---------------- «Skriv som du snakker» ---------------- */

function kobleNy() {
  const inp = $('#hk-ny'), out = $('#hk-parse');
  let t = null, seq = 0;
  const vis = (p) => {
    if (!inp.value.trim()) { out.innerHTML = ''; return; }
    const chips = p.chips.filter((c) => c.kind !== 'title');
    out.innerHTML = chips.length || p.errors?.length ? `<span>Glimt forstår:</span>${chips.map((c) => `<b>${esc(c.text)}</b>`).join('')}${(p.errors ?? []).map((e) => `<b class="feil">${esc(e.message ?? e)}</b>`).join('')}` : '';
  };
  inp.addEventListener('input', () => {
    clearTimeout(t);
    if (!inp.value.trim()) { out.innerHTML = ''; return; }
    t = setTimeout(async () => {
      const my = ++seq;
      try { const p = await api('/api/huske/parse', 'POST', { text: inp.value, list: isList() ? S.view : null }); if (my === seq) vis(p); } catch { /* tolkingen er bare en forhåndsvisning */ }
    }, 120);
  });
  const legg = async () => {
    const text = inp.value.trim();
    if (!text) { inp.focus(); return; }
    inp.disabled = true;
    try {
      const r = await api('/api/huske/add', 'POST', { text, list: isList() ? S.view : null, view: SMARTE.includes(S.view) ? S.view : null, lastId: S.lastId });
      inp.value = ''; out.innerHTML = '';
      if (!r.edited) { S.lastId = r.items[0]?.id ?? null; r.items.forEach((x) => S.just.add(x.id)); }
      toast(r.toast?.text ?? 'Lagt til', r.toast?.detail ?? '');
      await hent();
    } catch (e) { toast(e.message); }
    finally { inp.disabled = false; inp.focus(); }
  };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); legg(); } if (e.key === 'Escape') { inp.value = ''; out.innerHTML = ''; inp.blur(); } });
  $('#hk-go').addEventListener('click', legg);
}

/* ---------------- Hendelser ---------------- */

ROOT.addEventListener('click', async (e) => {
  const t = e.target;
  const tile = t.closest('[data-v]');
  if (tile && t.closest('#hk-side')) { S.sok = ''; $('#hk-sok').value = ''; gaTil(tile.dataset.v); return; }
  const li = t.closest('[data-liste]');
  if (li) { S.sok = ''; $('#hk-sok').value = ''; gaTil(li.dataset.liste); return; }
  if (t.closest('[data-tilbake]')) { location.hash = '#/'; return; }
  const gh = t.closest('[data-gruppe-hode]');
  if (gh) {
    if (e.detail > 1) return; // dobbeltklikk håndteres under
    const g = S.d.groups.find((x) => x.id === gh.dataset.gruppeHode);
    gh.parentElement.classList.toggle('lukket');
    api(`/api/huske/groups/${g.id}`, 'PATCH', { collapsed: !g.collapsed }).then(() => { g.collapsed = !g.collapsed; }).catch(() => {});
    return;
  }
  const ny = t.closest('[data-ny]');
  if (ny) { ny.dataset.ny === 'liste' ? nyListe() : nyGruppe(); return; }
  if (t.closest('[data-del-liste]')) { delListe(); return; }
  if (t.closest('[data-gjort-vis]')) { S.doneOpen = !S.doneOpen; tegnOppgaver(); return; }
  const row = t.closest('.hk-row');
  if (row && t.closest('[data-check]')) { ferdig(+row.dataset.id, row); return; }
  if (row && t.closest('[data-apne]')) { velg(+row.dataset.id); return; }
  // Detaljer
  const x = S.sel ? S.items.get(S.sel) : null;
  if (!x || !t.closest('#hk-detail')) return;
  if (t.closest('[data-lukk]')) { lukkDetaljer(); return; }
  if (t.closest('[data-merk]')) { patch(x.id, { flag: !x.flag }, x.flag ? 'Merket fjernet' : 'Merket'); return; }
  if (t.closest('[data-dcheck]')) { ferdig(x.id); return; }
  const tom = t.closest('[data-tom]');
  if (tom) { e.preventDefault(); patch(x.id, tom.dataset.tom === 'due' ? { due: null, time: null } : { time: null }); return; }
  const ut = t.closest('[data-utsett]');
  if (ut) { try { const r = await api(`/api/huske/tasks/${x.id}/snooze`, 'POST', { preset: ut.dataset.utsett }); toast(r.toast); S.detailDirty = 'tving'; hent(); } catch (err) { toast(err.message); } return; }
  if (t.closest('[data-utsett-av]')) { await api(`/api/huske/tasks/${x.id}/snooze`, 'DELETE').catch(() => {}); S.detailDirty = 'tving'; hent(); return; }
  const sb = t.closest('[data-sub]');
  if (sb) { patch(x.id, { subs: x.subs.map((s) => (s.id === sb.dataset.sub ? { ...s, done: !s.done } : s)) }); return; }
  if (t.closest('[data-slett]')) {
    if (!confirm(`Slette «${x.title}»?`)) return;
    try { await api(`/api/tasks/${x.id}`, 'DELETE'); toast('Slettet'); S.sel = null; lukkDetaljer(); hent(); } catch (err) { toast(err.message); }
  }
});
ROOT.addEventListener('dblclick', async (e) => {
  const gh = e.target.closest('[data-gruppe-hode]');
  if (!gh) return;
  const g = S.d.groups.find((x) => x.id === gh.dataset.gruppeHode);
  const r = await skjema({ tittel: 'Gruppe', felt: [{ name: 'name', label: 'Navn på gruppen', value: g.name, required: true }], knapper: [{ id: 'slett', tekst: 'Slett gruppen' }, { id: 'ok', tekst: 'Lagre', pri: true }] });
  if (!r) return;
  try {
    if (r.knapp === 'slett') await api(`/api/huske/groups/${g.id}`, 'DELETE');
    else await api(`/api/huske/groups/${g.id}`, 'PATCH', { name: r.verdier.name });
    hent();
  } catch (err) { toast(err.message); }
});
ROOT.addEventListener('change', (e) => {
  const x = S.sel ? S.items.get(S.sel) : null;
  const f = e.target.dataset?.felt;
  if (!x || !f) return;
  const v = e.target.value;
  if (f === 'sted') {
    if (!v) patch(x.id, { place: null, geo: null });
    else if (v.startsWith('p:')) { const p = S.places.find((q) => `p:${q.id}` === v); if (p) patch(x.id, { place: p.place ?? null, geo: { lat: p.lat, lon: p.lon, label: p.name, radius: p.radius, on: 'arrive' } }); }
    else patch(x.id, { place: v, geo: null });
    return;
  }
  if (f === 'time' && v && !x.due) { patch(x.id, { time: v, due: S.d.today }); return; }
  patch(x.id, { [f]: v || null });
});
ROOT.addEventListener('focusout', (e) => {
  const x = S.sel ? S.items.get(S.sel) : null;
  if (!x) return;
  if (e.target.id === 'hk-dtittel') { const v = e.target.value.trim(); if (v && v !== x.title) patch(x.id, { title: v }); }
  if (e.target.id === 'hk-notat' && e.target.value !== (x.note ?? '')) patch(x.id, { note: e.target.value });
  setTimeout(() => { if (S.detailDirty === true && !$('#hk-detail').contains(document.activeElement)) { S.detailDirty = 'tving'; tegnDetaljer(); } }, 0);
});
ROOT.addEventListener('keydown', (e) => {
  const x = S.sel ? S.items.get(S.sel) : null;
  if (e.target.id === 'hk-dtittel' && e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
  if (e.target.id === 'hk-subny' && e.key === 'Enter' && x) {
    const n = e.target.value.trim();
    if (n) { e.target.value = ''; patch(x.id, { subs: [...x.subs, { n, done: false }] }).then(() => $('#hk-subny')?.focus()); }
  }
});

// Søk
const sok = $('#hk-sok');
sok.addEventListener('input', () => {
  S.sok = sok.value.trim();
  if (S.sok) { if (S.view !== 'sok') S.forSok = S.view; S.view = 'sok'; S.liste = true; }
  else if (S.view === 'sok') S.view = S.forSok ?? 'na';
  tegn();
});
$('#hk-sokbtn').addEventListener('click', () => { ROOT.classList.toggle('sok'); if (ROOT.classList.contains('sok')) sok.focus(); });
sok.addEventListener('blur', () => { if (!sok.value) ROOT.classList.remove('sok'); });

// Tastatur
document.addEventListener('keydown', (e) => {
  const skriver = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '') || document.activeElement?.isContentEditable;
  if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !skriver)) { e.preventDefault(); ROOT.classList.add('sok'); sok.focus(); sok.select(); return; }
  if (e.key === 'Escape') {
    if (document.querySelector('dialog[open],.hk-pop')) return;
    if (skriver) { document.activeElement.blur(); return; }
    if (S.sel) { lukkDetaljer(); return; }
    if (S.k === 1 && S.liste) location.hash = '#/';
    return;
  }
  if (skriver || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'n') { e.preventDefault(); if (S.k === 1 && !S.liste) gaTil(S.view ?? 'na'); setTimeout(() => $('#hk-ny')?.focus(), 30); return; }
  const rows = $$('#hk-scroll .hk-row').map((r) => +r.dataset.id);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'j' || e.key === 'k') {
    if (!rows.length) return;
    e.preventDefault();
    const i = rows.indexOf(S.sel), down = e.key === 'ArrowDown' || e.key === 'j';
    const next = rows[i < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, i + (down ? 1 : -1)))];
    velg(next);
    $(`.hk-row[data-id="${next}"]`)?.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (S.sel && e.key === 'x') { ferdig(S.sel, $(`.hk-row[data-id="${S.sel}"]`)); return; }
  if (S.sel && e.key === 'm') { const x = S.items.get(S.sel); if (x) patch(x.id, { flag: !x.flag }, x.flag ? 'Merket fjernet' : 'Merket'); }
});

/* ---------------- Dra og slipp ---------------- */

let dra = null; // {type:'oppgave'|'liste', id}
ROOT.addEventListener('dragstart', (e) => {
  const row = e.target.closest?.('.hk-row[draggable]'), li = e.target.closest?.('.hk-li[draggable]');
  if (row) { dra = { type: 'oppgave', id: +row.dataset.id }; row.classList.add('drag'); }
  else if (li) { dra = { type: 'liste', id: li.dataset.liste }; li.classList.add('drag'); }
  else return;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', String(dra.id));
});
ROOT.addEventListener('dragend', () => { dra = null; $$('.drag,.mal-over,.mal-under,.drop').forEach((x) => x.classList.remove('drag', 'mal-over', 'mal-under', 'drop')); });
ROOT.addEventListener('dragover', (e) => {
  if (!dra) return;
  $$('.mal-over,.mal-under,.drop').forEach((x) => x.classList.remove('mal-over', 'mal-under', 'drop'));
  const row = e.target.closest('.hk-row'), li = e.target.closest('.hk-li'), grp = e.target.closest('.hk-grp');
  if (dra.type === 'oppgave' && row && +row.dataset.id !== dra.id && row.hasAttribute('draggable')) {
    e.preventDefault();
    const r = row.getBoundingClientRect();
    row.classList.add(e.clientY < r.top + r.height / 2 ? 'mal-over' : 'mal-under');
  } else if (dra.type === 'oppgave' && li) { e.preventDefault(); li.classList.add('drop'); }
  else if (dra.type === 'liste' && li && li.dataset.liste !== dra.id) { e.preventDefault(); const r = li.getBoundingClientRect(); li.classList.add(e.clientY < r.top + r.height / 2 ? 'mal-over' : 'mal-under'); }
  else if (dra.type === 'liste' && grp) { e.preventDefault(); grp.classList.add('drop'); }
});
ROOT.addEventListener('drop', async (e) => {
  if (!dra) return;
  e.preventDefault();
  const d = dra; dra = null;
  const row = e.target.closest('.hk-row'), li = e.target.closest('.hk-li'), grp = e.target.closest('.hk-grp');
  try {
    if (d.type === 'oppgave' && row) {
      const over = row.classList.contains('mal-over');
      await api(`/api/huske/tasks/${d.id}/move`, 'POST', over ? { before: +row.dataset.id } : { after: +row.dataset.id });
    } else if (d.type === 'oppgave' && li) {
      const r = await api(`/api/huske/tasks/${d.id}/move`, 'POST', { list: li.dataset.liste });
      toast(`Flyttet til ${listOf(r.item.list)?.name ?? 'lista'}`);
    } else if (d.type === 'liste' && (li || grp)) {
      const lay = { groups: S.d.groups.map((g) => ({ id: g.id, lists: g.lists.filter((x) => x !== d.id) })), ungrouped: S.d.ungrouped.filter((x) => x !== d.id) };
      const target = li ? li.closest('.hk-grp')?.dataset.gruppe ?? '' : grp.dataset.gruppe;
      const arr = target ? lay.groups.find((g) => g.id === target)?.lists : lay.ungrouped;
      if (arr) {
        if (li) { const i = arr.indexOf(li.dataset.liste); arr.splice(i < 0 ? arr.length : li.classList.contains('mal-over') ? i : i + 1, 0, d.id); }
        else arr.push(d.id);
        await api('/api/huske/layout', 'PUT', lay);
      }
    }
  } catch (err) { toast(err.message); }
  $$('.drag,.mal-over,.mal-under,.drop').forEach((x) => x.classList.remove('drag', 'mal-over', 'mal-under', 'drop'));
  hent();
});

/* ---------------- Lister, grupper og deling ---------------- */

async function nyListe() {
  const r = await skjema({ tittel: 'Ny liste', felt: [{ name: 'name', label: 'Navn på lista', required: true },
    { name: 'gruppe', label: 'Gruppe', type: 'select', value: S.d.groups[0]?.id ?? '', options: [...S.d.groups.map((g) => ({ value: g.id, label: g.name })), { value: '', label: 'Uten gruppe' }] }], knapper: [{ id: 'ok', tekst: 'Lag lista', pri: true }] });
  if (!r?.verdier.name) return;
  try {
    const l = await api('/api/tasks/lists', 'POST', { name: r.verdier.name });
    const id = l.list?.id ?? l.id;
    await hent();
    if (r.verdier.gruppe) {
      const lay = { groups: S.d.groups.map((g) => ({ id: g.id, lists: g.id === r.verdier.gruppe ? [...g.lists.filter((x) => x !== id), id] : g.lists.filter((x) => x !== id) })), ungrouped: S.d.ungrouped.filter((x) => x !== id) };
      await api('/api/huske/layout', 'PUT', lay);
    }
    gaTil(id);
    hent();
  } catch (e) { toast(e.message); }
}
async function nyGruppe() {
  const r = await skjema({ tittel: 'Ny gruppe', tekst: 'Grupper samler lister, for eksempel «Familien» og «Bare meg». Dra listene inn etterpå.', felt: [{ name: 'name', label: 'Navn på gruppen', required: true }], knapper: [{ id: 'ok', tekst: 'Lag gruppen', pri: true }] });
  if (!r?.verdier.name) return;
  try { await api('/api/huske/groups', 'POST', { name: r.verdier.name }); hent(); } catch (e) { toast(e.message); }
}
async function delListe() {
  const l = listOf(S.view);
  if (!l) return;
  if (!l.mine) { toast(`Bare ${l.ownerName} kan endre hvem lista er delt med`); return; }
  const r = await skjema({ tittel: `Del «${l.name}»`, tekst: 'De du deler med ser lista og endringene med en gang, og kan få oppgaver.',
    felt: [{ name: 'm', type: 'checks', options: S.d.members.filter((m) => m.id !== S.d.me.id).map((m) => ({ value: m.id, label: m.name, avatar: avatar(m), checked: l.members.some((x) => x.userId === m.id) })) }], knapper: [{ id: 'ok', tekst: 'Lagre', pri: true }] });
  if (!r) return;
  try { await api(`/api/tasks/lists/${encodeURIComponent(l.id)}`, 'PATCH', { members: r.verdier.m }); toast(r.verdier.m.length ? 'Delt' : 'Bare deg nå'); hent(); } catch (e) { toast(e.message); }
}

/* ---------------- Påminnelser mens siden er åpen ---------------- */

function banner(m) {
  $('.hk-banner')?.remove();
  const b = document.createElement('div');
  b.className = 'hk-banner'; b.setAttribute('role', 'alert');
  const id = m.data?.taskId;
  b.innerHTML = `<div class="hd">${ic('varsel', 18)}<span><b>${esc(m.title)}</b><small>${esc(m.body ?? '')}</small></span></div>
    <div class="act">${id ? `<button type="button" data-b="snooze">${esc(m.data.actions?.[0]?.title ?? 'Utsett')}</button><button type="button" class="pri" data-b="done">Ferdig</button><button type="button" data-b="apne">Åpne</button>` : ''}<button type="button" data-b="lukk">Lukk</button></div>`;
  b.addEventListener('click', async (e) => {
    const v = e.target.closest('[data-b]')?.dataset.b;
    if (!v) return;
    b.remove();
    try {
      if (v === 'snooze') { const r = await api(`/api/huske/tasks/${id}/snooze`, 'POST', m.data.snooze?.default ? { preset: m.data.snooze.default } : {}); toast(r.toast); }
      if (v === 'done') { const r = await api(`/api/huske/tasks/${id}/complete`, 'POST'); toast(r.toast ?? 'Gjort'); }
      if (v === 'apne') velg(id);
    } catch (err) { toast(err.message); }
    hent();
  });
  ROOT.append(b);
}

/* ---------------- Oppstart ---------------- */

async function start() {
  settTema();
  kolonner();
  lesHash();
  await hent();
  if (!S.d) return;
  lesHash(); // på nytt når oppgavene er kjent (#/oppgave/<id> åpner lista oppgaven ligger i)
  tegn();
  lagTopp($('#hk-icons'), { me: S.d.me, tema, onInnstillinger: async () => { const { apneInnstillinger } = await import('./innstillinger.js'); apneInnstillinger({ data: S.d, oppdatert: () => { lastSteder(); hent(); }, toast }); } });
  onLive('tasks', hentSnart);
  onLive('todo:changed', hentSnart);
  onLive('notify', (m) => { if (m.data?.kind === 'huske.paminnelse' && !m.silent) banner(m); });
  lastSteder();
  googleSvar();
  api('/api/huske/snooze-options').then((r) => { S.snooze = r.options.filter((o) => r.short.includes(o.id)); S.detailDirty = 'tving'; tegnDetaljer(); }).catch(() => {});
  setInterval(() => api('/api/huske/snooze-options').then((r) => { S.snooze = r.options.filter((o) => r.short.includes(o.id)); }).catch(() => {}), 5 * 60_000);
  setInterval(hent, 5 * 60_000); // datoer og «i dag» flytter seg selv om ingen endrer noe
  import('../webpush.js').then((w) => w.startPresence()).catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}
/** Bare i Huske som egen tjeneste: tilbake fra Google etter «Koble til Google Tasks» (?google=ok|feil&melding=…). */
function googleSvar() {
  const p = new URLSearchParams(location.search), g = p.get('google');
  if (!g) return;
  history.replaceState(null, '', location.pathname + location.hash);
  toast(g === 'ok' ? 'Google Tasks er koblet til' : (p.get('melding') || 'Fikk ikke koblet til Google Tasks'), g === 'ok' ? 'Listene synkes nå' : '');
}
async function lastSteder() { try { S.places = (await api('/api/huske/places')).places; } catch { S.places = []; } }

start();
