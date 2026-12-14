// Skjold Huske: Innstillinger (fra profilmenyen). Hvor påminnelsene sendes (denne nettleseren, appene, Home Assistant),
// tider, standardvalg for Utsett og varsel, standardliste og lagrede steder. Lagres per bruker (GET/PUT /api/huske/settings).
// Kopi av lab/public/js/huske/innstillinger.js. I tillegg: flytting fra Skjoldlab og serveren (ekstra.js).
import { api, esc } from './felles.js';
import { enablePush, disablePush, pushState } from '../webpush.js';

const SNOOZE = [['10m', '10 min'], ['15m', '15 min'], ['30m', '30 min'], ['1h', '1 time'], ['3h', '3 timer'], ['kveld', 'I kveld'], ['morgen', 'I morgen'], ['neste-uke', 'Neste uke']];
const EARLY = [['none', 'Når tiden kommer'], ['5m', '5 min før'], ['15m', '15 min før'], ['30m', '30 min før'], ['1h', '1 time før'], ['1d', '1 dag før']];
const TYPER = [['', 'Bare stedet'], ['home', 'Hjemme'], ['work', 'Jobb'], ['cabin', 'Hytta'], ['store', 'Butikk']];
const opt = (arr, cur) => arr.map(([v, t]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('');

export async function apneInnstillinger({ data, oppdatert, toast }) {
  const [s, pl, push] = await Promise.all([api('/api/huske/settings'), api('/api/huske/places'), pushState()]);
  const ha = s.haAvailable ? await api('/api/huske/settings/ha-services').catch(() => ({ services: [] })) : { services: [] };
  let places = pl.places;
  const d = document.createElement('dialog');
  d.className = `hk-dlg ${document.querySelector('#hk').classList.contains('lys') ? 'lys' : 'mork'}`;
  const steder = () => (places.length ? places.map((p) => `<div class="sted"><span>${esc(p.name)}<br><small>${p.lat.toFixed(4)}, ${p.lon.toFixed(4)} · ${p.radius} m</small></span><button type="button" data-slett-sted="${esc(p.id)}">Slett</button></div>`).join('') : '<p>Ingen steder ennå. Stedene brukes til «når jeg kommer hjem» og lignende i appene.</p>');
  d.innerHTML = `<form method="dialog">
    <h2>Innstillinger for Huske</h2>
    <h3>Hvor påminnelsene kommer</h3>
    <label class="rad"><span>Denne nettleseren<small>${push.supported ? (push.subscribed ? 'Varsler er på her' : 'Trykk for å slå på varsler her') : 'Nettleseren støtter ikke varsler'}</small></span><input type="checkbox" name="web" ${s.channels.web ? 'checked' : ''}></label>
    ${push.supported && !push.subscribed ? '<button type="button" class="knapp" data-push>Slå på varsler i denne nettleseren</button>' : ''}
    ${push.subscribed ? '<button type="button" class="knapp" data-push-av>Slå av varsler i denne nettleseren</button>' : ''}
    <label class="rad"><span>Appene<small>Skjold Huske på telefon, nettbrett og Mac</small></span><input type="checkbox" name="app" ${s.channels.app ? 'checked' : ''}></label>
    <label class="rad"><span>Home Assistant<small>${s.haAvailable ? 'Varsel via en notify-tjeneste, med Utsett og Ferdig' : 'Koble til Home Assistant under Server nedenfor først'}</small></span><input type="checkbox" name="ha" ${s.channels.ha ? 'checked' : ''} ${s.haAvailable ? '' : 'disabled'}></label>
    ${s.haAvailable ? `<label class="rad"><span>Tjeneste i Home Assistant</span><select name="haService"><option value="">Velg</option>${ha.services.map((x) => `<option${x === s.haService ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>` : ''}
    <button type="button" class="knapp" data-prove>Send et prøvevarsel</button>
    <span class="status" data-status></span>
    <h3>Standardvalg</h3>
    <label class="rad"><span>Ny oppgave havner i</span><select name="defaultList">${data.lists.map((l) => `<option value="${esc(l.id)}"${l.id === s.defaultList ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>
    <label class="rad"><span>Varsel når du skriver et klokkeslett</span><select name="defaultEarly">${opt(EARLY, s.defaultEarly)}</select></label>
    <label class="rad"><span>«Utsett» i varselet</span><select name="snoozeDefault">${opt(SNOOZE, s.snoozeDefault)}</select></label>
    <label class="rad"><span>Påminnelse for oppgaver uten klokkeslett</span><input type="time" name="allDayTime" value="${esc(s.allDayTime)}"></label>
    <label class="rad"><span>«I kveld» er</span><input type="time" name="eveningTime" value="${esc(s.eveningTime)}"></label>
    <label class="rad"><span>«I morgen» er</span><input type="time" name="morningTime" value="${esc(s.morningTime)}"></label>
    <h3>Steder</h3>
    <div data-steder>${steder()}</div>
    <div class="rekke"><input type="text" name="stedNavn" placeholder="Navn, for eksempel Hjemme" aria-label="Navn på stedet"><select name="stedType" aria-label="Type">${opt(TYPER, '')}</select></div>
    <div class="rekke"><input type="text" name="stedPos" placeholder="Breddegrad, lengdegrad" aria-label="Posisjon"><input type="number" name="stedRadius" value="150" min="50" max="5000" step="10" aria-label="Radius i meter"></div>
    <div class="rekke"><button type="button" class="knapp" data-posisjon>Bruk min posisjon</button><button type="button" class="knapp" data-nytt-sted>Lagre stedet</button></div>
    <div data-ekstra></div>
    <div class="knapper"><button type="submit" class="knapp pri" value="ok">Ferdig</button></div></form>`;
  document.body.append(d);
  const status = (t) => { d.querySelector('[data-status]').textContent = t; };
  const lagre = async (body) => { try { await api('/api/huske/settings', 'PUT', body); status('Lagret'); oppdatert(); } catch (e) { status(e.message); } };
  d.addEventListener('change', (e) => {
    const n = e.target.name;
    if (['web', 'app', 'ha'].includes(n)) lagre({ channels: { [n]: e.target.checked } });
    else if (n === 'haService') lagre({ haService: e.target.value || null });
    else if (['defaultList', 'defaultEarly', 'snoozeDefault', 'allDayTime', 'eveningTime', 'morningTime'].includes(n) && e.target.value) lagre({ [n]: e.target.value });
  });
  d.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('[data-push]')) { const r = await enablePush(); status(r.ok ? 'Varsler er på i denne nettleseren' : r.error); }
    if (t.closest('[data-push-av]')) { await disablePush(); status('Varsler er av i denne nettleseren'); }
    if (t.closest('[data-prove]')) {
      try { const r = await api('/api/huske/test-reminder', 'POST'); status([r.web ? 'sendt til nettleseren' : null, r.queued ? 'lagt i køen til appene' : null, r.ha?.ok ? 'sendt til Home Assistant' : r.ha?.error ?? null, r.skipped ? `(${r.skipped})` : null].filter(Boolean).join(' · ') || 'Sendt'); } catch (err) { status(err.message); }
    }
    if (t.closest('[data-posisjon]')) {
      if (!navigator.geolocation) { status('Nettleseren kan ikke finne posisjonen'); return; }
      status('Finner posisjonen …');
      navigator.geolocation.getCurrentPosition((p) => { d.querySelector('[name=stedPos]').value = `${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`; status('Posisjonen er fylt inn'); }, () => status('Fikk ikke posisjonen'), { enableHighAccuracy: true, timeout: 10000 });
    }
    if (t.closest('[data-nytt-sted]')) {
      const f = (n) => d.querySelector(`[name=${n}]`).value.trim();
      const [lat, lon] = f('stedPos').split(/[,\s]+/).map(Number);
      try {
        const r = await api('/api/huske/places', 'POST', { name: f('stedNavn'), lat, lon, radius: +f('stedRadius') || 150, place: f('stedType') || null });
        places = r.places; d.querySelector('[data-steder]').innerHTML = steder(); status('Stedet er lagret'); oppdatert();
        d.querySelector('[name=stedNavn]').value = ''; d.querySelector('[name=stedPos]').value = '';
      } catch (err) { status(err.message); }
    }
    const sl = t.closest('[data-slett-sted]');
    if (sl) { try { places = (await api(`/api/huske/places/${encodeURIComponent(sl.dataset.slettSted)}`, 'DELETE')).places; d.querySelector('[data-steder]').innerHTML = steder(); oppdatert(); } catch (err) { status(err.message); } }
  });
  d.addEventListener('close', () => d.remove());
  d.showModal();
  import('./ekstra.js').then((m) => m.lagEkstra(d.querySelector('[data-ekstra]'), { oppdatert })).catch((e) => status(e.message));
  if (toast) d.addEventListener('close', () => toast('Innstillingene er lagret'), { once: true });
}
