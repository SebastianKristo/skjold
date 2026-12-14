// Skjold Huske: Google Tasks i Innstillinger.
// - Alle brukere: «Koble til Google Tasks», hvilke lister som synkes med hvilke, status, «Synk nå» og «Koble fra».
// - Administratorer: Google-klienten (client ID og secret) og den nøyaktige redirect-adressen til Google Cloud Console.
import { api, esc } from './felles.js';

const tid = (t) => (t ? new Date(t).toLocaleString('nb-NO', { timeZone: 'Europe/Oslo', dateStyle: 'medium', timeStyle: 'short' }) : '');

/** Brukerens egen kobling. */
export async function lagGoogle(plass) {
  const status = (t) => { const s = plass.querySelector('[data-gstatus]'); if (s) s.textContent = t; };
  async function tegn() {
    let s;
    try { s = await api('/api/google'); } catch (e) { plass.innerHTML = `<p>${esc(e.message)}</p>`; return; }
    if (!s.klientKlar && !s.koblet) {
      plass.innerHTML = '<p>Google Tasks er ikke satt opp på serveren ennå. Administratoren legger inn Google-klienten under «Google Tasks på serveren» nedenfor.</p>';
      return;
    }
    if (!s.koblet) {
      plass.innerHTML = `<p>Synk listene i Huske med Google Tasks, begge veier. Tittel, notat, dato, ferdig, rekkefølge og underoppgaver synkes. Klokkeslett, prioritet, flagg og tagger blir bare i Huske.</p>
        <div class="rekke"><button type="button" class="knapp pri" data-gkoble>Koble til Google Tasks</button></div><span class="status" data-gstatus></span>`;
      return;
    }
    const linje = s.feil ? `Feil: ${esc(s.feil)}` : s.synker ? 'Synker …' : s.sistSynket ? `Sist synket ${esc(tid(s.sistSynket))}` : 'Venter på første synk';
    plass.innerHTML = `<div class="linje"><span>Koblet til Google Tasks<small>${linje}${s.pauseTil ? ` · prøver igjen ${esc(tid(s.pauseTil))}` : ''}</small></span></div>
      <div class="rekke"><button type="button" class="knapp" data-gsynk>Synk nå</button><button type="button" class="knapp" data-gfra>Koble fra</button></div>
      <div data-glister><p>Henter listene …</p></div><span class="status" data-gstatus></span>`;
    try { tegnLister(await api('/api/google/lister')); } catch (e) { plass.querySelector('[data-glister]').innerHTML = `<p>${esc(e.message)}</p>`; }
  }
  function tegnLister(l) {
    const el = plass.querySelector('[data-glister]');
    const valgt = new Map(l.koblinger.map((k) => [k.google, k.liste]));
    const koblet = new Set(l.koblinger.map((k) => k.liste));
    const valg = (cur) => [['', 'Ikke synk'], ...l.huske.map((h) => [h.id, h.navn]), ['ny', 'Ny liste i Huske']]
      .map(([v, t]) => `<option value="${esc(v)}"${v === (cur ?? '') ? ' selected' : ''}>${esc(t)}</option>`).join('');
    el.innerHTML = `<p>Google-listene og listene i Huske de synkes med:</p>
      ${l.google.map((g) => `<label class="rad"><span>${esc(g.navn)}<small>Google Tasks</small></span><select data-gliste="${esc(g.id)}">${valg(valgt.get(g.id))}</select></label>`).join('')}
      ${l.huske.filter((h) => !koblet.has(h.id)).map((h) => `<label class="rad"><span>${esc(h.navn)}<small>Bare i Huske</small></span><input type="checkbox" data-gny="${esc(h.id)}"><small>Lag i Google</small></label>`).join('')}
      <div class="rekke"><button type="button" class="knapp" data-glagre>Lagre koblingene</button></div>`;
  }
  plass.addEventListener('click', async (e) => {
    const t = e.target;
    try {
      if (t.closest('[data-gkoble]')) { location.href = '/api/google/start'; return; }
      if (t.closest('[data-gsynk]')) { status('Synker …'); const r = await api('/api/google/synk', 'POST'); await tegn(); status(r.resultat?.ok ? 'Synket' : (r.feil ?? 'Synken feilet')); }
      if (t.closest('[data-gfra]') && confirm('Koble fra Google Tasks? Oppgavene blir liggende både i Huske og i Google.')) { await api('/api/google', 'DELETE'); await tegn(); }
      if (t.closest('[data-glagre]')) {
        const par = [...plass.querySelectorAll('[data-gliste]')].filter((s) => s.value).map((s) => ({ google: s.dataset.gliste, liste: s.value }));
        for (const c of plass.querySelectorAll('[data-gny]:checked')) par.push({ google: 'ny', liste: c.dataset.gny });
        status('Lagrer …');
        await api('/api/google/koblinger', 'PUT', { koblinger: par });
        await tegn(); status('Koblingene er lagret. Synker …');
      }
    } catch (err) { status(err.message); }
  });
  await tegn();
}

/** Google-klienten (bare administratorer). */
export async function lagGoogleKlient(plass) {
  const status = (t) => { const s = plass.querySelector('[data-kstatus]'); if (s) s.textContent = t; };
  async function tegn() {
    const k = await api('/api/admin/google');
    plass.innerHTML = `<p>Lag en OAuth-klient av typen «Web application» i Google Cloud Console, med Google Tasks API slått på. Lim inn denne adressen under «Authorized redirect URIs»:</p>
      <p><code data-redirect style="display:block;user-select:all;word-break:break-all;font-family:'IBM Plex Mono',monospace;font-size:13px;padding:10px 12px;border-radius:10px;background:rgba(127,127,127,.14)">${esc(k.redirectUri)}</code></p>
      <div class="rekke"><button type="button" class="knapp" data-kopier>Kopier adressen</button></div>
      ${/^http:\/\/(?!localhost|127\.0\.0\.1)/.test(k.redirectUri) ? '<p>Google godtar bare https (eller localhost). Sett PUBLIC_URL, eller bruk Skjold-adressen.</p>' : ''}
      <input type="text" name="gId" value="${esc(k.clientId)}" placeholder="Client ID (…apps.googleusercontent.com)" aria-label="Client ID" autocomplete="off" ${k.fraMiljo ? 'disabled' : ''} style="width:100%">
      <div class="rekke" style="margin-top:8px"><input type="password" name="gSecret" placeholder="${k.harSecret ? 'Client secret er lagret' : 'Client secret'}" aria-label="Client secret" autocomplete="off" ${k.fraMiljo ? 'disabled' : ''}><button type="button" class="knapp" data-klagre ${k.fraMiljo ? 'disabled' : ''}>Lagre</button></div>
      ${k.fraMiljo ? '<p>Satt med HUSKE_GOOGLE_CLIENT_ID og HUSKE_GOOGLE_CLIENT_SECRET i oppsettet av containeren.</p>' : ''}
      <span class="status" data-kstatus></span>`;
  }
  plass.addEventListener('click', async (e) => {
    const t = e.target;
    try {
      if (t.closest('[data-kopier]')) { await navigator.clipboard.writeText(plass.querySelector('[data-redirect]').textContent); status('Adressen er kopiert'); }
      if (t.closest('[data-klagre]')) {
        const body = { clientId: plass.querySelector('[name=gId]').value.trim() };
        const s = plass.querySelector('[name=gSecret]').value.trim();
        if (s) body.clientSecret = s;
        await api('/api/admin/google', 'PUT', body);
        await tegn(); status('Google-klienten er lagret');
      }
    } catch (err) { status(err.message); }
  });
  try { await tegn(); } catch (e) { plass.innerHTML = `<p>${esc(e.message)}</p>`; }
}
