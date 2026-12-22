import { S, esc, icon, n2, render } from './core.js';
import { subLogo } from './ui-felles.js';

const day = date => date ? new Date(date + 'T12:00').toLocaleDateString('nb-NO', { day:'numeric', month:'short' }) : 'Uten dato';
const price = value => n2(value).replace(/,00$/, '') + ' kr';

export function agreementOverview({ items, monthly, yearly, fixed = false, extra = '' }) {
  const active = items.filter(a => a.active).sort((a,b) => (a.nextDate || '9999').localeCompare(b.nextDate || '9999'));
  const inactive = items.filter(a => !a.active);
  const paused = S.ui.showInactive === S.ui.page && inactive.length;
  const shown = paused ? inactive : active;
  const annual = S.ui.agreementYear;
  const next = active.filter(a => a.nextDate && !a.duplicate);
  const expanded = S.ui.showCharges === S.ui.page;
  const edit = a => `${fixed ? 'data-edit-rec' : 'data-ssub-edit'}="${esc(a.id)}"`;
  const amount = a => price(fixed ? a.amount : a.price);
  const mark = (a,size) => `<button type="button" ${edit(a)} aria-label="Rediger ${esc(a.name)}">${subLogo(a,size)}</button>`;
  const row = a => `<div class="agreement-row">
    <button type="button" ${edit(a)}>
      ${subLogo(a,42)}
      <span><b>${esc(a.name)}</b><small>${esc([a.duplicate ? 'Telles under Abonnementer' : a.active ? day(a.nextDate) : 'Inaktiv', a.plan || a.category, a.detected ? 'Oppdaget' : ''].filter(Boolean).join(' · '))}</small></span>
      <span><b>${amount(a)}</b><small>${esc(a.cycleName || a.perLabel || '')}</small></span>
      ${fixed ? '' : icon('chev',16)}
    </button>
    ${fixed ? `<button class="toggle" role="switch" aria-checked="${a.active}" aria-label="Aktiver ${esc(a.name)}" data-rec-toggle="${a.id}"></button>` : ''}
  </div>`;
  return `<div class="agreements">
    <div class="agreement-summary">
      <div class="brand-arc">${active.slice(0,5).map((a,i,L) => {
        const offset = i - (L.length-1)/2;
        return `<div style="transform:translateY(${offset*offset*5}px) rotate(${offset*9}deg)">${mark(a,46)}</div>`;
      }).join('')}</div>
      <div class="agreement-cost"><div><span>${active.length} aktive · ${annual ? 'per år' : 'snitt per måned'}</span>
        <strong>${price(annual ? yearly : monthly)}</strong></div>
        <div role="group" aria-label="Vis kostnad"><button data-agreement="month" aria-pressed="${!annual}">Mnd.</button><button data-agreement="year" aria-pressed="${!!annual}">År</button></div>
      </div>
    </div>
    <section class="card agreement-next"><div class="card-h"><h2>Kommende trekk</h2>
      ${next.length > 3 ? `<button class="link" data-agreement="more" aria-expanded="${expanded}">${expanded ? 'Vis færre' : 'Vis alle'}</button>` : ''}</div>
      <div class="charge-cards">${next.slice(0,expanded ? next.length : 3).map(a => `<button ${edit(a)}>
        ${subLogo(a,34)}<span>${esc(a.name)}</span><b>${amount(a)}</b><small>${day(a.nextDate)}</small>
      </button>`).join('') || '<p>Ingen planlagte trekk.</p>'}</div>
    </section>
    <section class="card agreement-list"><div class="card-h"><h2>${paused ? 'Inaktive' : 'Aktive'} · ${shown.length}</h2>
      ${inactive.length ? `<button class="link" data-agreement="inactive">${paused ? 'Vis aktive' : 'Inaktive · ' + inactive.length}</button>` : ''}</div>
      <div>${shown.map(row).join('') || '<p>Ingen aktive avtaler.</p>'}</div>
    </section>
    ${extra}
  </div>`;
}

export function bindAgreements(el) {
  el.addEventListener('click', e => {
    const action = e.target.closest('[data-agreement]')?.dataset.agreement;
    if (!action) return;
    const u = S.ui;
    if (action === 'more') u.showCharges = u.showCharges === u.page ? null : u.page;
    else if (action === 'inactive') u.showInactive = u.showInactive === u.page ? null : u.page;
    else u.agreementYear = action === 'year';
    render();
    el.querySelector(`[data-agreement="${action}"]`)?.focus({preventScroll:true});
  });
}
