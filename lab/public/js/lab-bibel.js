import { api, esc } from './util.js';

export function render() {
  return '<section data-lab-bibel aria-live="polite" style="max-width:42rem;margin:auto;padding:1rem"><h1>Bibel</h1>Henter dagens vers …</section>';
}

export function mount(view) {
  const panel = view.querySelector('[data-lab-bibel]');
  let vers;
  async function oppdater() {
    const [v, stats] = await Promise.all([api('/bible/today'), api('/bible/stats')]);
    vers = v;
    const plan = stats.plan;
    panel.innerHTML = `<h1>Bibel</h1><article class="card" style="padding:1.5rem">
      <small>Dagens vers · ${esc(v.ref)}</small>
      <p style="font:1.55rem/1.5 Georgia,serif">${esc(v.text)}</p>
      <button class="btn-lg" data-valg="read" ${v.read ? 'disabled' : ''}>${v.read ? 'Lest i dag' : 'Merk som lest'}</button>
      <button class="btn-lg" data-valg="saved">${v.saved ? 'Fjern fra lagrede' : 'Lagre vers'}</button></article>
      ${plan?.today ? `<h2>${esc(plan.name)}</h2><p>Dag ${esc(plan.day)} av ${esc(plan.total)} · ${esc(plan.today.label)}</p>
      <button class="btn-lg" data-valg="plan/done" ${plan.doneToday ? 'disabled' : ''}>${plan.doneToday ? 'Ferdig i dag' : 'Fullfør dagens lesing'}</button>` : ''}
      <h2>Lagrede vers</h2>${stats.saved.map(s => `<p><b>${esc(s.ref)}</b><br>${esc(s.text)}</p>`).join('') || '<p>Du har ingen lagrede vers ennå.</p>'}`;
  }
  const feil = e => { panel.textContent = 'Kunne ikke hente versene. ' + e.message; };
  panel.onclick = async e => {
    const knapp = e.target.closest('[data-valg]');
    if (!knapp || knapp.disabled) return;
    knapp.disabled = true;
    const sti = knapp.dataset.valg;
    try {
      if (sti === 'saved' && vers.saved) await api('/bible/saved?ref=' + encodeURIComponent(vers.ref), {method:'DELETE'});
      else await api('/bible/' + sti, {method:'POST', json:{ref:vers.ref, period:vers.period}});
      await oppdater();
    } catch (e) { feil(e); }
  };
  oppdater().catch(feil);
}
