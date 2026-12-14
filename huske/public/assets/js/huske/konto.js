// Skjold Huske: Konto og sikkerhet (fra profilmenyen). Navnet, passordet og enhetene som er logget inn (appene).
// GET/PATCH /api/meg, POST /api/meg/passord, GET/DELETE /api/meg/enheter.
import { api, esc } from './felles.js';

const tid = (t) => (t ? new Date(t).toLocaleString('nb-NO', { timeZone: 'Europe/Oslo', dateStyle: 'medium', timeStyle: 'short' }) : 'aldri');

export async function apneKonto() {
  const [{ bruker: me }, { enheter }] = await Promise.all([api('/api/meg'), api('/api/meg/enheter')]);
  let liste = enheter;
  const d = document.createElement('dialog');
  d.className = `hk-dlg ${document.querySelector('#hk').classList.contains('lys') ? 'lys' : 'mork'}`;
  const enh = () => (liste.length ? liste.map((e) => `<div class="linje"><span>${esc(e.navn)}<small>${e.via === 'skjold' ? 'Logget inn med Skjold' : 'Passord'} · sist brukt ${esc(tid(e.sistBrukt))}</small></span><button type="button" class="knapp" data-ut="${esc(e.id)}">Logg ut</button></div>`).join('') : '<p>Ingen apper er logget inn.</p>');
  d.innerHTML = `<form method="dialog">
    <h2>Konto og sikkerhet</h2>
    <p>${esc(me.username)}${me.skjold ? ' · koblet til Skjold' : ''}${me.role === 'admin' ? ' · administrator' : ''}</p>
    <h3>Navn</h3>
    <div class="rekke"><input type="text" name="navn" value="${esc(me.name)}" aria-label="Navn" maxlength="80"><button type="button" class="knapp" data-navn>Lagre</button></div>
    <h3>${me.hasPassword ? 'Bytt passord' : 'Sett et passord'}</h3>
    ${me.hasPassword ? '<input type="password" name="gammelt" placeholder="Nåværende passord" autocomplete="current-password" aria-label="Nåværende passord">' : '<p>Med passord kan du logge inn også når Skjold Cloud ikke svarer.</p>'}
    <div class="rekke"><input type="password" name="nytt" placeholder="Nytt passord (minst 8 tegn)" autocomplete="new-password" aria-label="Nytt passord"><button type="button" class="knapp" data-passord>Lagre</button></div>
    <h3>Apper som er logget inn</h3>
    <div data-enheter>${enh()}</div>
    <span class="status" data-status></span>
    <div class="knapper"><button type="submit" class="knapp pri" value="ok">Ferdig</button></div></form>`;
  document.body.append(d);
  const status = (t) => { d.querySelector('[data-status]').textContent = t; };
  const v = (n) => d.querySelector(`[name=${n}]`)?.value ?? '';
  d.addEventListener('click', async (e) => {
    try {
      if (e.target.closest('[data-navn]')) { await api('/api/meg', 'PATCH', { navn: v('navn') }); status('Navnet er lagret'); }
      if (e.target.closest('[data-passord]')) { await api('/api/meg/passord', 'POST', { gammelt: v('gammelt'), nytt: v('nytt') }); status('Passordet er lagret'); d.querySelector('[name=nytt]').value = ''; }
      const ut = e.target.closest('[data-ut]');
      if (ut) { await api(`/api/meg/enheter/${encodeURIComponent(ut.dataset.ut)}`, 'DELETE'); liste = (await api('/api/meg/enheter')).enheter; d.querySelector('[data-enheter]').innerHTML = enh(); status('Appen er logget ut'); }
    } catch (err) { status(err.message); }
  });
  d.addEventListener('close', () => d.remove());
  d.showModal();
}
