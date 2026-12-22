import { api, esc, logo, neg } from './core.js';

let origin;
function remember(element, page) {
  const rect = element.getBoundingClientRect();
  origin = { page, x:rect.left + rect.width/2, y:rect.top, time:performance.now() };
}

export function revealSearch(page) {
  const from = origin;
  if (!from || from.page !== page) return;
  origin = null;
  window.scrollTo({top:0,behavior:'instant'});
  if (performance.now()-from.time > 5000 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const wrap = document.querySelector('.main .wrap');
  if (!wrap) return;
  for (const node of wrap.children) {
    if (node.matches('.head')) continue;
    const rect = node.getBoundingClientRect();
    node.animate([
      {opacity:0, transform:'scale(.84) translateY(-10px)', transformOrigin:`${from.x-rect.left}px ${from.y-rect.top}px`},
      {opacity:1, transform:'none'}
    ], {duration:300,easing:'cubic-bezier(.2,.8,.2,1)'});
  }
}

export function bindQuickSearch(open) {
  const selector = '[data-form="gsearch"]:not(:has(.s42-scope)) input[name=q]';
  const panel = document.createElement('div');
  panel.className = 'quick-results';
  panel.id = 'quick-results';
  panel.hidden = true;
  document.body.append(panel);
  let input, timer, controller, hits = [], active = -1, expanded = false;
  function close() {
    clearTimeout(timer);
    controller?.abort();
    input?.setAttribute('aria-expanded','false');
    input?.removeAttribute('aria-activedescendant');
    hits = [];
    active = -1;
    expanded = false;
    input?.removeAttribute('aria-controls');
    panel.hidden = true;
    panel.replaceChildren();
  }
  function position() {
    if (panel.hidden) return;
    if (!input?.isConnected) return close();
    const r = input.form.getBoundingClientRect();
    if (r.bottom < 0) return close();
    const width = Math.min(innerWidth-24, Math.max(360,r.width));
    panel.style.width = width+'px';
    panel.style.left = Math.max(12, Math.min(innerWidth-width-12,r.left))+'px';
    panel.style.top = (r.bottom+8)+'px';
    panel.style.maxHeight = Math.min(470, Math.max(0,innerHeight-r.bottom-24))+'px';
  }
  function draw(message) {
    const query = input.value.trim().toLocaleLowerCase('nb-NO');
    const matches = text => text?.toLocaleLowerCase('nb-NO').includes(query);
    const visible = expanded ? hits : hits.slice(0,5);
    panel.innerHTML = `<div role="listbox" id="quick-list" aria-label="Søketreff">${visible.map((item,i) =>
      `<div role="option" aria-selected="false" id="quick-${i}" data-hit="${i}">
        ${logo(item,36,11)}<span class="hit-name"><b>${esc(item.description || item.merchant)}</b>
        <small>${esc(item.date.split('-').reverse().join('.'))} · ${item.receiptId ? 'Kvittering' : 'Transaksjon'}${matches(item.aiShort) ? ' · ' + esc(item.aiShort) : ''}</small></span>
        <strong>${neg(item.amount)} kr</strong><span aria-hidden="true">↗</span></div>`).join('')}</div>
      ${message ? `<p role="status">${message}</p>` : ''}
      ${hits.length > 5 && !expanded ? '<button type="button" data-more>Vis mer ↓</button>' : ''}
      <button type="button" data-all>Vis hele søket <span aria-hidden="true">↵</span></button>`;
    if (!expanded) panel.scrollTop = 0;
    panel.hidden = false;
    input.setAttribute('aria-expanded','true');
    input.setAttribute('aria-controls','quick-list');
    position();
  }
  function search(e) {
    if (!e.target.matches(selector)) return;
    close();
    input = e.target;
    const query = input.value.trim();
    if (!query || input.form.classList.contains('ai') || e.isComposing) return;
    timer = setTimeout(async () => {
      const { signal } = controller = new AbortController();
      try {
        const params = new URLSearchParams({q:query, expenses:'1', type:'ut', limit:'500'});
        const data = await api('/transactions?'+params,{signal});
        if (signal.aborted || document.activeElement !== input || input.value.trim() !== query) return;
        hits = data.items.filter(t=>t.amount<0 && t.kind !== 'transfer');
        draw(hits.length ? '' : 'Ingen treff. Prøv et annet søkeord.');
      } catch {
        if (!signal.aborted && document.activeElement === input) draw('Kunne ikke hente treff akkurat nå.');
      }
    },160);
  }
  function choose(row) {
    const item = hits[row.dataset.hit];
    if (!item) return;
    remember(row,item.receiptId ? 'kv' : 'tx');
    const query = input.value.trim();
    close();
    open(item, query);
  }
  document.addEventListener('input',search);
  document.addEventListener('focusin',e=>{
    if (panel.contains(e.target)) return;
    if (e.target.matches(selector)) search(e);
    else close();
  });
  document.addEventListener('pointerdown',e=>{
    if (!panel.contains(e.target) && !e.target.closest('[data-form="gsearch"]')) close();
  });
  document.addEventListener('sf:clear',close);
  window.addEventListener('blur',close);
  document.addEventListener('submit',e=>{
    if (!e.target.querySelector(selector)) return;
    if (!e.target.classList.contains('ai')) remember(e.target,'tx');
    close();
  },true);
  window.addEventListener('hashchange',close);
  window.addEventListener('scroll',position,{passive:true});
  window.addEventListener('resize',position);
  panel.addEventListener('mousedown',e=>e.preventDefault());
  panel.addEventListener('click',e=>{
    const row = e.target.closest('[data-hit]');
    if (row) return choose(row);
    if (e.target.closest('[data-more]')) {
      active = -1;
      input.removeAttribute('aria-activedescendant');
      expanded = true;
      draw();
      panel.querySelector('[data-hit="5"]').scrollIntoView({block:'nearest'});
    } else if (e.target.closest('[data-all]')) input.form.requestSubmit();
  });
  document.addEventListener('keydown',e=>{
    if (panel.hidden || e.isComposing || (e.target !== input && !panel.contains(e.target))) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.target !== input || !hits.length) return;
    if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      return choose(panel.querySelector('[aria-selected=true]'));
    }
    if (!['ArrowUp','ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    active = e.key === 'ArrowDown' ? (active+1)%hits.length : active <= 0 ? hits.length-1 : active-1;
    if (active >= 5 && !expanded) { expanded = true; draw(); }
    panel.querySelector('[aria-selected=true]')?.setAttribute('aria-selected','false');
    const row = panel.querySelector(`[data-hit="${active}"]`);
    row.setAttribute('aria-selected','true');
    input.setAttribute('aria-activedescendant',row.id);
    row.scrollIntoView({block:'nearest'});
  },true);
}
