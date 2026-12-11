// Booking (#/kalender/booking): bookingsidene til eieren («Book hytta», «Book en samtale») og forespørslene fra gjestene.
// Lag en side med regler, del lenken, og godkjenn eller avslå. Godkjent booking gir gjesten en kalenderinvitasjon på e-post.
// Tynn klient mot /api/kalender/booking/* (server/kalender/booking.js). Ledigheten regnes på serveren.
import { api, esc } from './util.js';
import { toast } from './toast.js';
import { pageCss } from './lib/page-css.js';

const J = (path, method = 'GET', json) => api(path, { method, ...(json !== undefined ? { json } : {}) });
const say = (e) => toast(e?.message ?? String(e));
const UKEDAGER = [[1, 'Man'], [2, 'Tir'], [3, 'Ons'], [4, 'Tor'], [5, 'Fre'], [6, 'Lør'], [7, 'Søn']];
const LANG = { 1: 'mandag', 2: 'tirsdag', 3: 'onsdag', 4: 'torsdag', 5: 'fredag', 6: 'lørdag', 7: 'søndag' };
const STATUS_KLASSE = { venter: 'kbo-apen', godkjent: 'kbo-ok', avslatt: '', avlyst: '' };

let S = { sider: [], kalendere: [], transport: null, foresporsler: [], venter: 0, endrer: null };

export function render() {
  pageCss('kalender-booking');
  setTimeout(() => last(), 0);
  return '<section class="kbo" id="kbo" aria-busy="true"><h1>Booking</h1><p class="kbo-sub">Laster …</p></section>';
}

async function last() {
  const root = document.getElementById('kbo');
  if (!root) return;
  try {
    const [s, f] = await Promise.all([J('/kalender/booking/sider'), J('/kalender/booking/foresporsler')]);
    S = { ...S, sider: s.sider, kalendere: s.kalendere ?? [], transport: s.transport, foresporsler: f.foresporsler, venter: f.venter };
    tegn(root);
  } catch (e) { root.innerHTML = `<h1>Booking</h1><p class="kbo-sub">Kunne ikke laste: ${esc(e.message)}</p>`; }
  finally { root.removeAttribute('aria-busy'); }
}

function skjema(s = null) {
  const r = s?.regler ?? { type: 'tid', varighet: 30, ukedager: [1, 2, 3, 4, 5], fra: '09:00', til: '16:00', buffer: 0, minVarselTimer: 12, maksDagerFrem: 60 };
  const type = r.type ?? 'tid';
  const tall = (navn, etikett, verdi, min, max, ekstra = '') => `<label>${etikett}<input type="number" name="${navn}" min="${min}" max="${max}" value="${esc(verdi)}"${ekstra}></label>`;
  return `<form class="kbo-skjema" data-kbo-skjema${s ? ` data-id="${esc(s.id)}"` : ''} data-type="${type}">
    <label class="kbo-full">Navn på siden<input name="tittel" required maxlength="80" placeholder="Book hytta" value="${esc(s?.tittel ?? '')}"></label>
    <label class="kbo-full">Beskrivelse (valgfritt)<textarea name="beskrivelse" rows="2" maxlength="1000">${esc(s?.beskrivelse ?? '')}</textarea></label>
    <label class="kbo-full">Sted (valgfritt)<input name="sted" maxlength="160" value="${esc(s?.sted ?? '')}"></label>
    <fieldset class="kbo-full kbo-valg"><legend>Hva kan bookes?</legend>
      <label class="kbo-sjekk"><input type="radio" name="type" value="tid"${type === 'tid' ? ' checked' : ''}> Tider (samtale, time)</label>
      <label class="kbo-sjekk"><input type="radio" name="type" value="dager"${type === 'dager' ? ' checked' : ''}> Dager og netter (hytte, leilighet)</label>
    </fieldset>
    <div class="kbo-full kbo-grid kbo-tid">
      ${tall('varighet', 'Varighet (min)', r.varighet ?? 30, 5, 480)}
      <label>Fra<input type="time" name="fra" value="${esc(r.fra ?? '09:00')}"></label>
      <label>Til<input type="time" name="til" value="${esc(r.til ?? '16:00')}"></label>
      ${tall('buffer', 'Buffer (min)', r.buffer ?? 0, 0, 240)}
      <fieldset class="kbo-full kbo-valg"><legend>Dager</legend>${UKEDAGER.map(([n, t]) => `<label class="kbo-sjekk"><input type="checkbox" name="ukedager" value="${n}"${(r.ukedager ?? [1, 2, 3, 4, 5]).includes(n) ? ' checked' : ''}> ${t}</label>`).join('')}</fieldset>
    </div>
    <div class="kbo-full kbo-grid kbo-dager">
      <label class="kbo-sjekk kbo-full"><input type="checkbox" name="heleUker"${r.heleUker ? ' checked' : ''}> Bare hele uker</label>
      <label>Byttedag<select name="byttedag">${UKEDAGER.map(([n]) => `<option value="${n}"${(r.byttedag ?? 5) === n ? ' selected' : ''}>${LANG[n]}</option>`).join('')}</select></label>
      ${tall('minNetter', 'Minst (netter)', r.minNetter ?? 2, 1, 365)}
      ${tall('maksNetter', 'Høyst (netter)', r.maksNetter ?? 14, 1, 365)}
      ${tall('bufferDager', 'Buffer (dager)', r.bufferDager ?? 0, 0, 14)}
    </div>
    <div class="kbo-full kbo-grid">
      ${tall('minVarselTimer', 'Minste varsel (timer)', r.minVarselTimer ?? 12, 0, 1440)}
      ${tall('maksDagerFrem', 'Hvor langt frem (dager)', r.maksDagerFrem ?? 60, 1, 730)}
    </div>
    ${S.kalendere.length ? `<fieldset class="kbo-full kbo-valg"><legend>Opptatt når det står noe i</legend><p class="kbo-m">Ingen valgt = alle kalenderne dine.</p>${S.kalendere.map((k) => `<label class="kbo-sjekk"><input type="checkbox" name="kalendere" value="${esc(k.id)}"${(s?.kalendere ?? []).includes(k.id) ? ' checked' : ''}> ${esc(k.name)}</label>`).join('')}</fieldset>` : ''}
    <label class="kbo-full">Passord (valgfritt)<input type="password" name="passord" autocomplete="new-password" maxlength="200" placeholder="${s?.passord ? 'Uendret' : 'Ingen'}"></label>
    ${s?.passord ? '<label class="kbo-sjekk kbo-full"><input type="checkbox" name="fjernPassord"> Fjern passordet</label>' : ''}
    <label class="kbo-sjekk kbo-full"><input type="checkbox" name="autoGodkjenn"${s?.autoGodkjenn ? ' checked' : ''}> Godkjenn av seg selv</label>
    <div class="kbo-full kbo-acts"><button class="kbo-b kbo-pri" type="submit">${s ? 'Lagre' : 'Lag bookingside'}</button>${s ? '<button class="kbo-b" type="button" data-kbo="avbryt">Avbryt</button>' : ''}</div>
  </form>`;
}

function sideKort(s) {
  return `<article class="kbo-side${s.aktiv ? '' : ' kbo-av'}" data-id="${esc(s.id)}">
    <div class="kbo-grow"><h3>${esc(s.tittel)}</h3><p class="kbo-m">${esc(s.reglerTekst)}${s.passord ? ' · passord' : ''}${s.autoGodkjenn ? ' · godkjennes av seg selv' : ''}${s.aktiv ? '' : ' · stengt'}</p>
      <div class="kbo-lenke"><input readonly value="${esc(s.lenke)}" aria-label="Lenken til «${esc(s.tittel)}»"><button type="button" class="kbo-b" data-kbo="kopier">Kopier</button><a class="kbo-b" href="${esc(s.sti)}" target="_blank" rel="noopener">Åpne</a></div>
      ${s.venter ? `<p class="kbo-m"><span class="kbo-pill kbo-apen">${s.venter} venter</span></p>` : ''}
    </div>
    <div class="kbo-acts"><button type="button" class="kbo-b" data-kbo="endre">Endre</button><button type="button" class="kbo-b" data-kbo="aktiv">${s.aktiv ? 'Steng' : 'Åpne igjen'}</button>
      <button type="button" class="kbo-b" data-kbo="ny-lenke">Ny lenke</button><button type="button" class="kbo-b kbo-fare" data-kbo="slett">Slett</button></div>
  </article>`;
}

function foresporselRad(f) {
  return `<li class="kbo-rad" data-f="${f.id}"><div class="kbo-grow"><div class="kbo-t">${esc(f.navn)} · ${esc(f.side)}</div>
    <div class="kbo-m">${esc(f.naar)}${f.netter ? ` · ${f.netter} ${f.netter === 1 ? 'natt' : 'netter'}` : ''}</div>
    <div class="kbo-m">${esc(f.epost)}${f.epostStatus === 'ikke_klar' ? ' · invitasjonen ble ikke sendt (koble til Skjold Cloud)' : f.epostStatus === 'failed' ? ' · e-posten feilet' : f.epostStatus === 'queued' ? ' · e-posten venter på sending' : ''}</div>
    ${f.melding ? `<p class="kbo-melding">${esc(f.melding)}</p>` : ''}</div>
    <div class="kbo-acts"><span class="kbo-pill ${STATUS_KLASSE[f.status] ?? ''}">${esc(f.statusTekst)}</span>
      ${f.status === 'venter' ? '<button type="button" class="kbo-b kbo-pri" data-kbo="godkjenn">Godkjenn</button><button type="button" class="kbo-b" data-kbo="avslaa">Avslå</button>' : ''}
      ${f.status === 'godkjent' ? '<button type="button" class="kbo-b kbo-fare" data-kbo="avlys">Avlys</button>' : ''}</div></li>`;
}

function tegn(root) {
  const t = S.transport;
  root.innerHTML = `<h1>Booking</h1>
    <p class="kbo-sub">Del en lenke der andre kan booke hytta eller en samtale. De ser bare ledig eller opptatt.${t && !t.klar ? ` ${esc(t.melding)}` : ''}</p>
    <div class="kbo-grid2">
      <section class="kbo-kort" aria-labelledby="kbo-f-t"><h2 id="kbo-f-t">Forespørsler${S.venter ? ` <span class="kbo-pill kbo-apen">${S.venter}</span>` : ''}</h2>
        ${S.foresporsler.length ? `<ul class="kbo-liste">${S.foresporsler.map(foresporselRad).join('')}</ul>` : '<p class="kbo-tom">Ingen forespørsler ennå.</p>'}</section>
      <section class="kbo-kort" aria-labelledby="kbo-s-t"><h2 id="kbo-s-t">Bookingsider</h2>
        ${S.sider.map((s) => (S.endrer === s.id ? skjema(s) : sideKort(s))).join('') || '<p class="kbo-tom">Ingen bookingsider ennå.</p>'}
        ${S.endrer ? '' : `<details class="kbo-ny"${S.sider.length ? '' : ' open'}><summary>Ny bookingside</summary>${skjema()}</details>`}</section>
    </div>`;
}

function reglerFra(f) {
  const type = f.get('type');
  const n = (k) => (f.get(k) === null || f.get(k) === '' ? undefined : +f.get(k));
  const felles = { type, minVarselTimer: n('minVarselTimer'), maksDagerFrem: n('maksDagerFrem') };
  if (type === 'tid') return { ...felles, varighet: n('varighet'), fra: f.get('fra'), til: f.get('til'), buffer: n('buffer'), ukedager: f.getAll('ukedager').map(Number) };
  return { ...felles, heleUker: !!f.get('heleUker'), byttedag: n('byttedag'), minNetter: n('minNetter'), maksNetter: n('maksNetter'), bufferDager: n('bufferDager') };
}

async function send(form) {
  const f = new FormData(form);
  const b = { tittel: f.get('tittel'), beskrivelse: f.get('beskrivelse'), sted: f.get('sted'), regler: reglerFra(f), autoGodkjenn: !!f.get('autoGodkjenn') };
  if (form.querySelector('[name="kalendere"]')) b.kalendere = f.getAll('kalendere');
  if (f.get('fjernPassord')) b.passord = '';
  else if (f.get('passord')) b.passord = f.get('passord');
  try {
    if (form.dataset.id) await J(`/kalender/booking/sider/${encodeURIComponent(form.dataset.id)}`, 'PATCH', b);
    else await J('/kalender/booking/sider', 'POST', b);
    S.endrer = null;
    toast('Lagret');
  } catch (e) { return say(e); }
  return last();
}

async function handling(el) {
  const a = el.dataset.kbo, side = el.closest('[data-id]')?.dataset.id, fid = el.closest('[data-f]')?.dataset.f;
  const sti = (x) => `/kalender/booking/sider/${encodeURIComponent(side)}${x}`;
  try {
    if (a === 'kopier') {
      const inp = el.parentElement.querySelector('input');
      try { await navigator.clipboard.writeText(inp.value); toast('Lenken er kopiert'); } catch { inp.select(); toast('Merk lenken og kopier den'); }
      return;
    }
    if (a === 'endre') { S.endrer = side; return tegn(document.getElementById('kbo')); }
    if (a === 'avbryt') { S.endrer = null; return tegn(document.getElementById('kbo')); }
    if (a === 'aktiv') { const s = S.sider.find((x) => x.id === side); await J(sti(''), 'PATCH', { aktiv: !s.aktiv }); }
    if (a === 'ny-lenke') { if (!confirm('Lage en ny lenke? Den gamle slutter å virke.')) return; await J(sti('/ny-lenke'), 'POST'); toast('Ny lenke er laget'); }
    if (a === 'slett') { if (!confirm('Slette bookingsiden? Forespørsler som venter, blir avslått. Godkjente bookinger blir stående i Kalender.')) return; await J(sti(''), 'DELETE'); }
    if (a === 'godkjenn' || a === 'avslaa' || a === 'avlys') {
      if (a === 'avlys' && !confirm('Avlyse bookingen? Gjesten får en avlysning på e-post.')) return;
      el.disabled = true;
      const r = await J(`/kalender/booking/foresporsler/${fid}/${a}`, 'POST', {});
      toast(r.epost?.status === 'ikke_klar' ? r.epost.error : a === 'godkjenn' ? 'Godkjent. Gjesten får en kalenderinvitasjon.' : a === 'avslaa' ? 'Avslått' : 'Avlyst');
    }
  } catch (e) { say(e); }
  return last();
}

/** Lytterne kobles én gang, på visningen (app.js BIND). */
export function bind(view) {
  view.addEventListener('click', (e) => {
    const el = e.target.closest('#kbo [data-kbo]');
    if (el) { e.preventDefault(); handling(el); }
  });
  view.addEventListener('submit', (e) => {
    const form = e.target.closest('#kbo form[data-kbo-skjema]');
    if (form) { e.preventDefault(); send(form); }
  });
  // Typen styrer hvilke regler som vises (CSS: [data-type]).
  view.addEventListener('change', (e) => {
    if (e.target.name === 'type' && e.target.closest('#kbo form[data-kbo-skjema]')) e.target.closest('form').dataset.type = e.target.value;
  });
}
