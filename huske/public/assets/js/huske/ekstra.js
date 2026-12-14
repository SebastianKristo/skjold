// Skjold Huske: det som står nederst i Innstillinger når Huske er en egen tjeneste.
// - Flytt fra Skjoldlab: «Hent fra Skjoldlab» (adresse + app-token, eller brukernavn og passord), eksport og import av fil.
// - Google Tasks: koble til, velg lister, synk nå og koble fra (google.js).
// - Server (bare administratorer): brukere, Google Tasks (klienten), Home Assistant og Skjold Cloud.
import { api, esc } from './felles.js';
import { lagGoogle, lagGoogleKlient } from './google.js';

const tid = (t) => (t ? new Date(t).toLocaleString('nb-NO', { timeZone: 'Europe/Oslo', dateStyle: 'medium', timeStyle: 'short' }) : '');
const oppsummer = (r) => `Ferdig: ${r.lister.nye} nye lister, ${r.lister.slattSammen} slått sammen, ${r.oppgaver.nye} nye oppgaver`
  + `${r.oppgaver.hoppetOver ? `, ${r.oppgaver.hoppetOver} fantes fra før` : ''}${r.oppgaver.feil ? `, ${r.oppgaver.feil} feilet` : ''}${r.steder ? `, ${r.steder} steder` : ''}.`;

export async function lagEkstra(plass, { oppdatert }) {
  const { bruker: me } = await api('/api/meg');
  const admin = me.role === 'admin';
  plass.innerHTML = `
    <h3>Google Tasks</h3><div data-google></div>
    <h3>Flytt fra Skjoldlab</h3>
    <p>Henter listene, oppgavene, gruppene, stedene og valgene dine fra Skjoldlab. Skjoldlab endres ikke, og det du har her blir ikke borte. Deling må settes opp på nytt.</p>
    <input type="url" name="labAdresse" placeholder="Adressen til Skjoldlab, for eksempel https://lab.eksempel.no" aria-label="Adressen til Skjoldlab" autocomplete="url">
    <input type="password" name="labToken" placeholder="App-token fra Skjoldlab (Innstillinger → Apper)" aria-label="App-token" autocomplete="off">
    <details><summary>Eller logg inn med brukernavn og passord i Skjoldlab</summary>
      <div class="rekke" style="margin-top:8px"><input type="text" name="labNavn" placeholder="Brukernavn" aria-label="Brukernavn i Skjoldlab" autocomplete="off"><input type="password" name="labPassord" placeholder="Passord" aria-label="Passord i Skjoldlab" autocomplete="off"></div>
      <input type="text" name="labKode" placeholder="Kode fra tofaktor (hvis du bruker det)" aria-label="Kode fra tofaktor" inputmode="numeric" autocomplete="one-time-code" style="margin-top:8px;width:100%">
    </details>
    <div class="rekke"><button type="button" class="knapp" data-hent-lab>Hent fra Skjoldlab</button></div>
    <div class="rekke"><a class="knapp" href="/api/huske/eksport" download style="display:inline-flex;align-items:center;justify-content:center;text-decoration:none;color:inherit">Last ned eksport</a><label class="knapp" style="display:inline-flex;align-items:center;justify-content:center">Les inn fil<input type="file" name="fil" accept="application/json,.json" hidden></label></div>
    <span class="status" data-fstatus></span>
    ${admin ? `<h3>Brukere</h3><div data-brukere></div>
    <div class="rekke"><input type="text" name="nyNavn" placeholder="Brukernavn" aria-label="Brukernavn" autocomplete="off"><input type="password" name="nyPassord" placeholder="Passord (minst 8 tegn)" aria-label="Passord" autocomplete="new-password"></div>
    <div class="rekke"><label class="rad"><span>Administrator</span><input type="checkbox" name="nyAdmin"></label><button type="button" class="knapp" data-ny-bruker>Legg til bruker</button></div>
    <p>Med Skjold Cloud kan familien logge inn med Skjold. Del Huske med dem i Skjold Cloud, så får de en bruker her første gang.</p>
    <h3>Google Tasks på serveren</h3><div data-google-klient></div>
    <h3>Home Assistant</h3><div data-ha></div>
    <h3>Skjold Cloud</h3><div data-cloud></div>
    <span class="status" data-astatus></span>` : ''}`;
  const v = (n) => plass.querySelector(`[name=${n}]`)?.value?.trim() ?? '';
  const fstatus = (t) => { plass.querySelector('[data-fstatus]').textContent = t; };
  const astatus = (t) => { const s = plass.querySelector('[data-astatus]'); if (s) s.textContent = t; };

  plass.querySelector('[name=fil]').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try { fstatus('Leser inn …'); const r = await api('/api/huske/import', 'POST', JSON.parse(await f.text())); fstatus(oppsummer(r)); oppdatert(); }
    catch (err) { fstatus(err instanceof SyntaxError ? 'Fila er ikke en eksport (JSON).' : err.message); }
    e.target.value = '';
  });

  async function brukere() {
    const el = plass.querySelector('[data-brukere]');
    const { brukere: liste } = await api('/api/admin/brukere');
    el.innerHTML = liste.map((b) => `<div class="linje"><span>${esc(b.navn)}<small>${esc(b.brukernavn)} · ${b.rolle === 'admin' ? 'administrator' : 'bruker'}${b.skjold ? ' · Skjold' : ''}</small></span>${b.id === me.id ? '' : `<button type="button" class="knapp" data-slett-bruker="${esc(b.id)}">Fjern</button>`}</div>`).join('');
  }
  async function ha() {
    const el = plass.querySelector('[data-ha]');
    const c = await api('/api/admin/ha');
    const synk = c.url && c.harToken ? await api('/api/tasks/ha').catch(() => null) : null;
    el.innerHTML = `<input type="url" name="haUrl" value="${esc(c.url)}" placeholder="http://192.168.1.20:8123" aria-label="Adressen til Home Assistant" ${c.fraMiljo.url ? 'disabled' : ''} style="width:100%">
      <div class="rekke" style="margin-top:8px"><input type="password" name="haToken" placeholder="${c.harToken ? 'Token er lagret' : 'Langtidstoken fra Home Assistant'}" aria-label="Token" autocomplete="off" ${c.fraMiljo.token ? 'disabled' : ''}><button type="button" class="knapp" data-ha-lagre>Lagre</button></div>
      ${c.fraMiljo.url || c.fraMiljo.token ? '<p>Satt med HA_URL og HA_TOKEN i oppsettet av containeren.</p>' : ''}
      ${synk ? `<label class="rad"><span>Synk listene med Home Assistant<small>${synk.enabled ? `Status: ${esc(synk.status)}${synk.syncedAt ? ` · sist ${esc(tid(synk.syncedAt))}` : ''}` : 'Gjøremål-listene i Home Assistant'}</small></span><input type="checkbox" name="haSynk" ${synk.enabled ? 'checked' : ''}></label>` : ''}`;
  }
  let poll = null;
  async function cloud() {
    const el = plass.querySelector('[data-cloud]');
    let s;
    try { s = await api('/api/cloud'); } catch (e) { el.innerHTML = `<p>${esc(e.message)}</p>`; return; }
    clearTimeout(poll);
    const kode = s.code && s.code.state === 'pending' ? s.code : null;
    el.innerHTML = s.connected
      ? `<div class="linje"><span>Koblet til Skjold Cloud${s.account ? ` som ${esc(s.account.email || s.account.name)}` : ''}<small>${s.remote?.enabled ? `Skjold-adressen: ${esc(s.remote.url)}` : 'Skjold-adressen er ikke klar ennå'}${s.oidc ? ' · «Logg inn med Skjold» er på' : ''}</small></span><button type="button" class="knapp" data-cloud-av>Koble fra</button></div>`
      : kode ? `<p>Gå til <a href="${esc(kode.verification_uri_complete || kode.verification_uri)}" target="_blank" rel="noopener">${esc(kode.verification_uri)}</a> og skriv koden:</p><div class="kode">${esc(kode.user_code)}</div><div class="rekke"><button type="button" class="knapp" data-cloud-avbryt>Avbryt</button></div>`
      : `<p>Med Skjold Cloud kan alle logge inn med Skjold, appene finner Huske på huske.skjold-lab.com, og Huske står i appvelgeren.${s.error ? ` ${esc(s.error)}` : ''}</p><div class="rekke"><button type="button" class="knapp" data-cloud-kode>Koble til med kode</button></div>
        <details><summary>Har du en koblingsnøkkel?</summary><div class="rekke" style="margin-top:8px"><input type="password" name="cloudNokkel" placeholder="Koblingsnøkkel" aria-label="Koblingsnøkkel" autocomplete="off"><button type="button" class="knapp" data-cloud-nokkel>Koble til</button></div></details>`;
    if (kode) poll = setTimeout(async () => { await api('/api/cloud/kode/sjekk', 'POST').catch(() => {}); if (plass.isConnected) cloud(); }, 3000);
  }
  lagGoogle(plass.querySelector('[data-google]')).catch((e) => fstatus(e.message));
  if (admin) await Promise.all([brukere(), ha(), cloud(), lagGoogleKlient(plass.querySelector('[data-google-klient]'))]).catch((e) => astatus(e.message));

  plass.addEventListener('change', async (e) => {
    if (e.target.name !== 'haSynk') return;
    try { await api('/api/tasks/ha', 'PUT', { enabled: e.target.checked }); astatus(e.target.checked ? 'Synken er på' : 'Synken er av'); ha(); } catch (err) { astatus(err.message); }
  });
  plass.addEventListener('click', async (e) => {
    const t = e.target;
    try {
      if (t.closest('[data-hent-lab]')) {
        fstatus('Henter fra Skjoldlab …');
        const r = await api('/api/huske/hent-fra-lab', 'POST', { adresse: v('labAdresse'), token: v('labToken'), brukernavn: v('labNavn'), passord: v('labPassord'), kode: v('labKode') });
        fstatus(oppsummer(r)); oppdatert();
        for (const n of ['labToken', 'labPassord', 'labKode']) plass.querySelector(`[name=${n}]`).value = '';
      }
      if (t.closest('[data-ny-bruker]')) {
        await api('/api/admin/brukere', 'POST', { brukernavn: v('nyNavn'), passord: plass.querySelector('[name=nyPassord]').value, rolle: plass.querySelector('[name=nyAdmin]').checked ? 'admin' : 'bruker' });
        plass.querySelector('[name=nyNavn]').value = ''; plass.querySelector('[name=nyPassord]').value = '';
        astatus('Brukeren er lagt til'); brukere();
      }
      const sb = t.closest('[data-slett-bruker]');
      if (sb && confirm('Fjerne brukeren? Oppgavene i listene deres blir liggende.')) { await api(`/api/admin/brukere/${encodeURIComponent(sb.dataset.slettBruker)}`, 'DELETE'); astatus('Brukeren er fjernet'); brukere(); }
      if (t.closest('[data-ha-lagre]')) {
        const body = { url: v('haUrl') };
        if (v('haToken')) body.token = v('haToken');
        await api('/api/admin/ha', 'PUT', body); astatus('Home Assistant er lagret'); ha(); oppdatert();
      }
      if (t.closest('[data-cloud-kode]')) { await api('/api/cloud/kode', 'POST'); cloud(); }
      if (t.closest('[data-cloud-avbryt]')) { await api('/api/cloud/kode', 'DELETE'); cloud(); }
      if (t.closest('[data-cloud-nokkel]')) { await api('/api/cloud/nokkel', 'PUT', { nokkel: v('cloudNokkel') }); astatus('Kobler til …'); setTimeout(cloud, 1500); }
      if (t.closest('[data-cloud-av]') && confirm('Koble fra Skjold Cloud? «Logg inn med Skjold» og Skjold-adressen slutter å virke.')) { await api('/api/cloud', 'DELETE'); cloud(); }
    } catch (err) { if (t.closest('[data-hent-lab]')) fstatus(err.message); else astatus(err.message); }
  });
}
