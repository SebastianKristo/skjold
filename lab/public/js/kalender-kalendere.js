// Prompt 35 (WEB35): «Kalendere» fra sidemenyen i Kalender på web – farge, vis/skjul, skjul fra menyen,
// + iCal-abonnement og + Home Assistant (fasit claude-code-kalender-app.md → Kalendere).
// Data: GET /api/kalender/calendars → {calendars:[{id, name, color, visible, hidMenu, source, badge, builtin, writable}]},
//   PATCH /api/kalender/calendars/:id {color?, visible?, hidMenu?}, POST /api/kalender/calendars/ical {url, name?, color?} → 201 {calendar},
//   GET /api/kalender/ha/calendars → {connected, entities:[{entity_id, name, added}]}, POST /api/kalender/calendars/ha {entities} → {calendars},
//   DELETE /api/kalender/calendars/:id (ical/ha/notat). Feil vises som serveren sender dem.
//   Skjold Notat (server/kalender/notat.js): POST /api/kalender/notat/kobling {url, token} → 201 {calendar},
//   POST /api/kalender/notat/nokkel → {token} (vises én gang, så Notat kan lese og lage hendelser her).
//   Google Kalender fra Skjold-kontoen: GET /api/kalender/calendars/google?kort=1 → {connected, skjoldKonto, linkVia} (uten kall mot Google),
//   POST /api/birthdays/google/skjold-konto {return} → {ok} eller {consent, url} til samtykkesiden i Skjold Cloud (sender tilbake hit).
import { api, esc } from './util.js';

const M = { open: false, el: null, list: null, err: '', msg: '', add: null, ha: null, haErr: '', busy: false, onChange: null, notatKey: '', g: null, gBusy: false };
const COLORS = ['#b23a2a', '#2b5d8a', '#2f7a4f', '#a8661a', '#3d7f8a', '#8a3fa0', '#c0562a', '#5b4b8a', '#6b5a3a'];

export function openCalManager({ onChange } = {}) {
  M.onChange = onChange ?? null;
  if (M.open) return;
  M.open = true; M.add = null; M.msg = ''; M.err = ''; M.notatKey = '';
  const el = document.createElement('div');
  el.className = 'km35';
  el.innerHTML = '<div class="km35-back" data-km-close></div><aside class="km35-panel" role="dialog" aria-modal="true" aria-label="Kalendere"><div class="km35-in"></div></aside>';
  document.body.appendChild(el);
  M.el = el;
  bind(el);
  paint();
  load();
}
function close() { if (!M.open) return; M.open = false; M.el?.remove(); M.el = null; if (M.changed) M.onChange?.(); M.changed = false; }

async function load() {
  const g = api('/kalender/calendars/google?kort=1').catch(() => null); // bare status: vises knappen for Skjold-kontoen?
  try { const r = await api('/kalender/calendars'); M.list = r.calendars ?? []; M.err = ''; }
  catch (e) { M.list = []; M.err = e.message; }
  M.g = await g;
  paint();
}

/** «Bruk Google Kalender fra Skjold-kontoen»: når Skjoldlab og brukeren er koblet til Skjold-kontoen, og Google ikke allerede kommer derfra. */
function kontoHtml() {
  const g = M.g;
  if (!g?.skjoldKonto || g.linkVia === 'skjold-konto') return '';
  return `<div class="km35-form"><b>Google Kalender</b>
    <span class="km35-note">${g.connected ? 'Google er koblet til på en annen måte. Med Skjold-kontoen bruker Kalender den samme koblingen som de andre Skjold-tjenestene.' : 'Koblet én gang på Skjold-kontoen, brukt i alle Skjold-tjenestene du velger.'}</span>
    <span class="km35-fr"><button type="button" class="gs-pill dark" data-km-gkonto${M.gBusy ? ' disabled' : ''}>${M.gBusy ? 'Kobler til …' : g.connected ? 'Bruk Google Kalender fra Skjold-kontoen i stedet' : 'Bruk Google Kalender fra Skjold-kontoen'}</button></span></div>`;
}

const SRC = { builtin: 'Innebygd', own: 'Egen', ical: 'Abonnement', ha: 'HA', google: 'Google', caldav: 'CalDAV', notat: 'Skjold Notat' };
const sw = (on) => `<span class="gs-sw${on ? ' on' : ''}" aria-hidden="true"><i></i></span>`;
function paint() {
  if (!M.el) return;
  const box = M.el.querySelector('.km35-in'), L = M.list;
  const rows = L == null ? '<p class="km35-note">Henter kalenderne …</p>' : L.length ? L.map((c) => {
    const badge = c.badge || (c.source && c.source !== 'builtin' && c.source !== 'own' ? SRC[c.source] ?? c.source : '');
    const del = c.source === 'ical' || c.source === 'ha' || c.source === 'google' || c.kind === 'notat' || c.source === 'notat'; // prompt 36: også Google (g-…)
    return `<div class="km35-row${c.visible === false ? ' off' : ''}">
      <label class="km35-col" title="Velg farge"><input type="color" value="${esc(c.color || '#7a7468')}" data-km-color="${esc(c.id)}" aria-label="Farge for ${esc(c.name)}"><i style="background:${esc(c.color || '#7a7468')}"></i></label>
      <span class="km35-n"><b>${esc(c.name)}</b>${badge ? `<span class="km35-badge">${esc(badge)}</span>` : ''}</span>
      <button type="button" class="km35-sw" data-km-vis="${esc(c.id)}" role="switch" aria-checked="${c.visible !== false}" title="Vis i kalenderen">${sw(c.visible !== false)}</button>
      <button type="button" class="km35-menu${c.hidMenu ? ' on' : ''}" data-km-menu="${esc(c.id)}" aria-pressed="${!!c.hidMenu}" title="${c.hidMenu ? 'Skjult fra sidemenyen – trykk for å vise' : 'Skjul fra sidemenyen'}">${c.hidMenu ? 'Skjult i menyen' : 'I menyen'}</button>
      ${del ? `<button type="button" class="km35-del" data-km-del="${esc(c.id)}" aria-label="Fjern ${esc(c.name)}" title="Fjern">×</button>` : ''}
      <span class="km35-sw-row">${COLORS.map((x) => `<button type="button" data-km-pick="${esc(c.id)}|${x}" style="background:${x}" aria-label="Farge ${x}"${(c.color || '').toLowerCase() === x ? ' aria-pressed="true"' : ''}></button>`).join('')}</span>
    </div>`;
  }).join('') : '<p class="km35-note">Ingen kalendere.</p>';
  const add = M.add === 'ical' ? `<form class="km35-form" data-km-ical><b>Nytt iCal-abonnement</b><input name="url" type="url" required placeholder="https:// eller webcal://…/kalender.ics" autocomplete="off" spellcheck="false" aria-label="Adresse"><input name="name" placeholder="Navn (valgfritt)" autocomplete="off" aria-label="Navn"><span class="km35-fr"><button type="submit" class="gs-pill dark"${M.busy ? ' disabled' : ''}>${M.busy ? 'Legger til …' : 'Legg til'}</button><button type="button" class="gs-pill" data-km-add="">Avbryt</button></span><span class="km35-note">Hentes hver time. Hendelsene vises i alle visningene og i Glimt.</span></form>`
    : M.add === 'ha' ? `<div class="km35-form"><b>Kalendere fra Home Assistant</b>${M.ha == null ? `<span class="km35-note">${M.haErr ? esc(M.haErr) : 'Henter …'}</span>` : !M.ha.connected ? '<span class="km35-note">Home Assistant er ikke koblet til. Sett det opp under Innstillinger → Tilkoblinger.</span>'
      : `${(M.ha.entities ?? []).map((x) => `<label class="km35-ent"><input type="checkbox" value="${esc(x.entity_id)}"${x.added ? ' checked disabled' : ''}><span><b>${esc(x.name || x.entity_id)}</b><span>${esc(x.entity_id)}</span></span></label>`).join('') || '<span class="km35-note">Fant ingen kalendere i Home Assistant.</span>'}<span class="km35-fr"><button type="button" class="gs-pill dark" data-km-haadd${M.busy ? ' disabled' : ''}>${M.busy ? 'Legger til …' : 'Legg til valgte'}</button><button type="button" class="gs-pill" data-km-add="">Avbryt</button></span>`}</div>`
      : M.add === 'notat' ? `<form class="km35-form" data-km-notat><b>Skjold Notat</b>
        <span class="km35-note">Datoene i databasene i Notat blir kalenderen «Notat» her. Endrer du tittel eller dato på en av dem, endres raden i Notat. I Notat: Innstillinger → E-post og kalender → «Lag nøkkel». Lim inn adressen til Notat og nøkkelen.</span>
        <input name="url" type="url" required placeholder="https://notat.eksempel.no" autocomplete="off" spellcheck="false" aria-label="Adressen til Skjold Notat">
        <input name="token" type="password" required placeholder="marg_…" autocomplete="off" spellcheck="false" aria-label="Nøkkel fra Skjold Notat">
        <span class="km35-fr"><button type="submit" class="gs-pill dark"${M.busy ? ' disabled' : ''}>${M.busy ? 'Kobler til …' : 'Koble til'}</button><button type="button" class="gs-pill" data-km-add="">Avbryt</button></span>
        <b>Nøkkel for Skjold Notat</b>
        <span class="km35-note">Lim den inn i Notat (Innstillinger → E-post og kalender), så Notat kan vise, lage og endre hendelsene dine her. Nøkkelen gir bare tilgang til Kalender.</span>
        ${M.notatKey ? `<input readonly value="${esc(M.notatKey)}" aria-label="Nøkkel for Skjold Notat" data-km-keyval><span class="km35-note">Kopier nøkkelen nå. Den vises ikke igjen.</span>` : '<span class="km35-fr"><button type="button" class="gs-pill" data-km-notatkey>Lag nøkkel for Skjold Notat</button></span>'}</form>`
      : `<span class="km35-fr"><button type="button" class="gs-pill" data-km-add="ical">+ iCal-abonnement</button><button type="button" class="gs-pill" data-km-add="ha">+ Home Assistant</button><button type="button" class="gs-pill" data-km-add="notat">+ Skjold Notat</button></span>`;
  box.innerHTML = `<div class="km35-head"><b>Kalendere</b><button type="button" class="gs-pill dark" data-km-close>Ferdig</button></div>
    <p class="km35-note">Velg farge, vis eller skjul kalendere, og skjul dem fra sidemenyen. Endringene gjelder også Kalender-appen.</p>
    ${M.err ? `<p class="km35-err">${esc(M.err)}</p>` : ''}
    <div class="km35-list">${rows}</div>${M.msg ? `<p class="km35-msg">${esc(M.msg)}</p>` : ''}${M.add ? '' : kontoHtml()}${add}
    <button type="button" class="km35-more" data-km-set>Flere valg i Innstillinger → Tilkoblinger → Kalender og gjøremål ›</button>`;
}

async function patch(id, body) {
  const c = M.list?.find((x) => x.id === id);
  if (c) Object.assign(c, body);
  paint();
  try { const r = await api(`/kalender/calendars/${encodeURIComponent(id)}`, { method: 'PATCH', json: body }); if (r?.calendar && c) Object.assign(c, r.calendar); M.changed = true; M.msg = ''; }
  catch (e) { M.msg = e.message; load(); }
  paint();
}

function bind(el) {
  el.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('[data-km-close]')) return close();
    if (t.closest('[data-km-set]')) { close(); import('./settings.js').then((m) => m.openSettings('kal')).catch(() => {}); return; }
    const v = t.closest('[data-km-vis]'); if (v) { const c = M.list.find((x) => x.id === v.dataset.kmVis); return patch(c.id, { visible: c.visible === false }); }
    const mn = t.closest('[data-km-menu]'); if (mn) { const c = M.list.find((x) => x.id === mn.dataset.kmMenu); return patch(c.id, { hidMenu: !c.hidMenu }); }
    const pk = t.closest('[data-km-pick]'); if (pk) { const [id, col] = pk.dataset.kmPick.split('|'); return patch(id, { color: col }); }
    const dl = t.closest('[data-km-del]');
    if (dl) {
      const c = M.list.find((x) => x.id === dl.dataset.kmDel);
      if (!confirm(`Fjerne «${c?.name}»? Hendelsene fra den forsvinner fra kalenderen.`)) return;
      try { await api(`/kalender/calendars/${encodeURIComponent(c.id)}`, { method: 'DELETE' }); M.changed = true; } catch (err) { M.msg = err.message; }
      return load();
    }
    const ad = t.closest('[data-km-add]');
    if (ad) {
      M.add = ad.dataset.kmAdd || null; M.msg = '';
      if (M.add === 'ha') { M.ha = null; M.haErr = ''; paint(); try { M.ha = await api('/kalender/ha/calendars'); } catch (err) { M.haErr = err.message; } }
      paint(); if (M.add === 'ical') el.querySelector('[data-km-ical] input')?.focus(); return;
    }
    if (t.closest('[data-km-gkonto]')) {
      // Har Skjoldlab ikke fått tilgang ennå, sender serveren adressen til samtykkesiden i Skjold Cloud. Den sender tilbake til Kalender.
      M.gBusy = true; M.msg = ''; paint();
      try {
        const r = await api('/birthdays/google/skjold-konto', { method: 'POST', json: { return: '/#/kalender' } });
        if (r?.consent && r.url) { location.assign(r.url); return; }
        M.changed = true; M.msg = 'Bruker Google Kalender fra Skjold-kontoen. Hendelsene hentes nå.';
      } catch (err) { M.msg = err.message; }
      M.gBusy = false; return load();
    }
    if (t.closest('[data-km-notatkey]')) {
      if (!confirm('Lage en ny nøkkel for Skjold Notat? En eldre nøkkel slutter å virke.')) return;
      try { M.notatKey = (await api('/kalender/notat/nokkel', { method: 'POST' })).token ?? ''; } catch (err) { M.msg = err.message; }
      paint(); el.querySelector('[data-km-keyval]')?.select(); return;
    }
    if (t.closest('[data-km-haadd]')) {
      const ids = [...el.querySelectorAll('.km35-ent input:checked:not(:disabled)')].map((x) => x.value);
      if (!ids.length) { M.msg = 'Velg minst én kalender.'; return paint(); }
      M.busy = true; paint();
      try { await api('/kalender/calendars/ha', { method: 'POST', json: { entities: ids } }); M.changed = true; M.add = null; M.msg = `${ids.length} ${ids.length === 1 ? 'kalender' : 'kalendere'} lagt til fra Home Assistant.`; }
      catch (err) { M.msg = err.message; }
      M.busy = false; return load();
    }
  });
  el.addEventListener('change', (e) => { const c = e.target.closest?.('[data-km-color]'); if (c) patch(c.dataset.kmColor, { color: c.value }); });
  el.addEventListener('submit', async (e) => {
    const nf = e.target.closest('[data-km-notat]');
    if (nf) {
      e.preventDefault();
      const url = nf.url.value.trim(), token = nf.token.value.trim();
      if (!url || !token) return;
      M.busy = true; paint();
      try { await api('/kalender/notat/kobling', { method: 'POST', json: { url, token } }); M.changed = true; M.add = null; M.msg = 'Skjold Notat er koblet til. Datoene fra Notat vises nå i kalenderen «Notat».'; }
      catch (err) { M.msg = err.message; }
      M.busy = false; return load();
    }
    const f = e.target.closest('[data-km-ical]'); if (!f) return;
    e.preventDefault();
    const url = f.url.value.trim().replace(/^webcal:\/\//i, 'https://'), name = f.name.value.trim();
    if (!url) return;
    M.busy = true; paint();
    try { await api('/kalender/calendars/ical', { method: 'POST', json: { url, ...(name ? { name } : {}) } }); M.changed = true; M.add = null; M.msg = 'Abonnementet er lagt til. Hendelsene hentes nå.'; }
    catch (err) { M.msg = err.message; }
    M.busy = false; load();
  });
  document.addEventListener('keydown', function onKey(e) { if (!M.open) { document.removeEventListener('keydown', onKey, true); return; } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } }, true);
}
