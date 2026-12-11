// Tjenestenøkler for Ollama-inngangen (Innstillinger → Glimt og AI → AI → Tjenester, raden «Skjold-tjenester»). Bare admin.
// Lastes av ai-control.js og fyller plassholderen [data-ai-tjn]. Andre Skjold-tjenester (Skjold Glimt) bruker Skjoldlab som
// Ollama: adressen <server>/api/ai/ollama og en nøkkel herfra. Kallene går i AI-køen etter Skjoldlabs egne.
// Nøkkelen vises bare én gang, rett etter at den er laget. Serveren lagrer bare en hash (server/ai/tjenestenokler.js).
// «Glimt for brukere» (av som standard): nøkkelen får også bruke Glimt-tjenesten for brukere som selv har sagt ja (docs/glimt-tjeneste.md).
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const S = { liste: null, admin: null, busy: false, msg: '', fersk: null, at: 0, loading: null };
const J = (r) => (r.ok ? r.json() : r.status === 403 || r.status === 401 ? Promise.reject(Object.assign(new Error('admin'), { admin: false })) : r.json().then((j) => Promise.reject(new Error(j.error || `Feil ${r.status}`)), () => Promise.reject(new Error(`Feil ${r.status}`))));
const dato = (ms) => (ms ? new Date(ms).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', timeZone: 'Europe/Oslo' }) : '–');

async function load(force = false) {
  if (!force && S.at && Date.now() - S.at < 30_000) return;
  if (S.loading) return S.loading;
  S.loading = (async () => {
    try { const j = await fetch('/api/ai/tjenester', { credentials: 'same-origin' }).then(J); S.liste = j.nokler ?? []; S.admin = true; }
    catch (e) { if (e.admin === false) S.admin = false; else S.msg = e.message; }
    S.at = Date.now(); S.loading = null;
  })();
  return S.loading;
}
const inngang = () => `${location.origin}/api/ai/ollama`;

function html() {
  if (S.admin === false) return '<p class="ac-note">Tjenestenøklene styres av administrator.</p>';
  if (!S.liste) return `<span class="ac-mut">${esc(S.msg || 'Laster …')}</span>`;
  const rader = S.liste.map((k) => `<div class="ac-r"><span class="ac-rm"><span class="ac-rt1"><b class="ac-ell">${esc(k.navn)}</b></span><span class="ac-rs ac-ell">skl_••••${esc(k.tail)} · laget ${esc(dato(k.laget))} · ${k.sistBrukt ? `brukt ${esc(dato(k.sistBrukt))} (${k.antall} kall)` : 'aldri brukt'} · ${k.modeller?.length ? `bare ${esc(k.modeller.join(', '))}` : 'alle lokale modeller'} · maks ${k.perMin} per minutt · Glimt for brukere ${k.glimt ? 'på' : 'av'}</span></span>
    <span class="ac-rr"><button type="button" class="ac-b" data-tjn-glimt="${esc(k.id)}" data-pa="${k.glimt ? '1' : ''}" aria-pressed="${k.glimt ? 'true' : 'false'}"${S.busy ? ' disabled' : ''}>${k.glimt ? 'Slå av Glimt for brukere' : 'Slå på Glimt for brukere'}</button><button type="button" class="ac-b red" data-tjn-del="${esc(k.id)}"${S.busy ? ' disabled' : ''}>Trekk tilbake</button></span></div>`).join('');
  return `${S.fersk ? `<div class="ac-fresh" role="status"><span>Kopier nå. Nøkkelen vises bare én gang. Lim den inn som «Nøkkel til Ollama» i tjenesten (Skjold Glimt: OLLAMA_NOKKEL).</span><b class="ac-mono">${esc(S.fersk)}</b></div>` : ''}
    ${rader || '<p class="ac-note">Ingen tjenester er koblet til ennå.</p>'}
    <form class="ac-form" data-tjn-form autocomplete="off">
      <label class="ac-f"><span>Navn</span><input name="navn" placeholder="Skjold Glimt" maxlength="60" spellcheck="false" aria-label="Navn på tjenesten"></label>
      <label class="ac-f"><span>Bare disse modellene (valgfritt)</span><input name="modeller" placeholder="Tom = alle lokale modeller. Skill med komma." spellcheck="false" aria-label="Modeller tjenesten får bruke"></label>
      <label class="ac-f"><span>Maks forespørsler per minutt</span><input name="perMin" type="number" min="1" max="600" value="30" aria-label="Maks forespørsler per minutt"></label>
      <label class="ac-f"><span><input name="glimt" type="checkbox"> Glimt for brukere</span><small class="ac-mut">Tjenesten får bruke Glimt-minnet og samtalene til brukere som selv slår det på (Konto og sikkerhet → Skjold Glimt). Aldri økonomi eller helse.</small></label>
      <div class="ac-btns"><button type="submit" class="ac-b ink"${S.busy ? ' disabled' : ''}>+ Ny tjenestenøkkel</button></div>
      ${S.msg ? `<span class="ac-mut" role="status">${esc(S.msg)}</span>` : ''}
    </form>
    <p class="ac-note">Adressen til Ollama-inngangen: <span class="ac-mono">${esc(inngang())}</span>. Tjenesten bruker den som Ollama-adresse, med nøkkelen som Bearer. Kallene går i AI-køen etter Skjoldlabs egne, aldri to modeller samtidig. Bare lokale modeller og ren chat, ingen verktøy og ingen data fra Skjoldlab. Ollama selv eksponeres aldri.</p>`;
}
const repaint = () => { for (const el of document.querySelectorAll('[data-ai-tjn]')) el.innerHTML = html(); document.dispatchEvent(new Event('ac:redraw')); };
export const loadTjenester = (force = false) => load(force).then(repaint);
/** Status for raden i Tjenester: {dot, text, admin}. */
export function statusTjenester() {
  if (S.admin === false) return { dot: 'off', text: '', admin: false };
  if (!S.liste) return { dot: 'off', text: 'Laster …', admin: S.admin };
  const n = S.liste.length;
  return { dot: n ? 'ok' : 'off', text: n ? `${n} ${n === 1 ? 'tjeneste' : 'tjenester'}` : 'Ingen', admin: true };
}

let raf = 0;
function decorate() {
  const els = [...document.querySelectorAll('[data-ai-tjn]:not([data-tjn-done])')];
  if (!els.length) return;
  for (const el of els) { el.dataset.tjnDone = '1'; el.innerHTML = html(); }
  load().then(() => { for (const el of document.querySelectorAll('[data-ai-tjn]')) el.innerHTML = html(); });
}
const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; decorate(); }); };

document.addEventListener('submit', async (e) => {
  const f = e.target.closest?.('[data-tjn-form]');
  if (!f) return;
  e.preventDefault();
  const navn = f.navn.value.trim();
  if (!navn) { S.msg = 'Gi nøkkelen et navn, f.eks. «Skjold Glimt»'; repaint(); return; }
  S.busy = true; S.msg = 'Lager nøkkel …'; repaint();
  try {
    const j = await fetch('/api/ai/tjenester', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ navn, modeller: f.modeller.value, perMin: +f.perMin.value || 30, glimt: !!f.glimt?.checked }) }).then(J);
    S.fersk = j.nokkel; S.msg = '';
    await load(true);
  } catch (err) { S.msg = err.message; }
  S.busy = false; repaint();
});
document.addEventListener('click', async (e) => {
  const g = e.target.closest?.('[data-tjn-glimt]');
  if (g) {
    S.busy = true; repaint();
    try { await fetch(`/api/ai/tjenester/${encodeURIComponent(g.dataset.tjnGlimt)}`, { method: 'PATCH', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ glimt: !g.dataset.pa }) }).then(J); S.msg = ''; await load(true); } catch (err) { S.msg = err.message; }
    S.busy = false; repaint();
    return;
  }
  const d = e.target.closest?.('[data-tjn-del]');
  if (!d) return;
  if (!confirm('Trekke tilbake nøkkelen? Tjenesten mister tilgangen til Ollama gjennom Skjoldlab med en gang.')) return;
  S.busy = true; S.fersk = null; repaint();
  try { await fetch(`/api/ai/tjenester/${encodeURIComponent(d.dataset.tjnDel)}`, { method: 'DELETE', credentials: 'same-origin' }).then(J); S.msg = 'Nøkkelen er trukket tilbake'; await load(true); } catch (err) { S.msg = err.message; }
  S.busy = false; repaint();
});

function boot() { new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true }); schedule(); }
if (typeof document !== 'undefined') { if (document.body) boot(); else document.addEventListener('DOMContentLoaded', boot); }
