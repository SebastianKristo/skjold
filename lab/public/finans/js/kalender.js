import { today, icon, cap, monthName, shiftMonth } from './core.js';

export const calendarIcon = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="5" width="18" height="16" rx="4"/><path d="M7 2v6m10-6v6M3 11h18"/></svg>`;

export function openMonthPicker(selected, onSelect) {
  const current = today().slice(0,7);
  let year = Number(selected.slice(0,4));
  const dialog = document.createElement('dialog');
  dialog.className = 'month-picker';
  dialog.setAttribute('aria-labelledby','month-heading');
  dialog.innerHTML = `<header><h2 id="month-heading">Velg måned</h2>
    <button type="button" aria-label="Lukk">×</button></header>
    <div class="year-picker">
      <button type="button" data-step="-1" aria-label="Forrige år">${icon('chev',18)}</button>
      <button type="button" class="year-choice" aria-expanded="false" aria-controls="year-list"><strong aria-live="polite"></strong>${icon('chev',14)}</button>
      <button type="button" data-step="1" aria-label="Neste år">${icon('chev',18)}</button>
    </div>
    <div id="year-list" hidden>
      <input inputmode="numeric" type="text" maxlength="4" placeholder="Skriv årstall" aria-label="Skriv årstall">
      <div class="year-grid"></div>
    </div>
    <div class="month-grid"></div>
    <button type="button" class="month-now" data-month-value="${current}">Denne måneden</button>`;
  const grid = dialog.querySelector('.month-grid');
  const choice = dialog.querySelector('.year-choice');
  const years = dialog.querySelector('#year-list');
  const field = years.querySelector('input');
  function toggleYears(open) {
    choice.setAttribute('aria-expanded', String(open));
    years.hidden = !open;
    grid.hidden = open;
    dialog.querySelector('h2').textContent = open ? 'Velg år' : 'Velg måned';
    if (!open) return choice.focus();
    field.value = '';
    field.focus();
    years.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'center'});
  }
  function selectYear(value) {
    year = value;
    showYear();
    toggleYears(false);
    grid.children[Number(selected.slice(-2))-1].focus();
  }
  field.addEventListener('input', () => {
    field.value = field.value.replace(/[^0-9]/g,'');
    if (field.value.length === 4 && Number(field.value) >= 1000) selectYear(Number(field.value));
  });
  function showYear() {
    dialog.querySelector('strong').textContent = year;
    choice.setAttribute('aria-label', `Velg år, ${year}`);
    dialog.querySelector('[data-step="-1"]').disabled = year <= 1000;
    dialog.querySelector('[data-step="1"]').disabled = year >= 9999;
    const start = Math.min(9952,Math.max(1000,year-25));
    years.querySelector('.year-grid').innerHTML = Array.from({length:48}, (_,i) =>
      `<button type="button" data-year-value="${start+i}" aria-pressed="${start+i === year}">${start+i}</button>`).join('');
    grid.innerHTML = Array.from({length:12}, (_,i) => {
      const value = `${year}-${String(i+1).padStart(2,'0')}`;
      return `<button type="button" data-month-value="${value}" aria-pressed="${value === selected}"
        ${value === current ? 'aria-current="date"' : ''}>${cap(monthName(value))}</button>`;
    }).join('');
  }
  dialog.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (e.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
    }
    if (!button) return;
    if (button === choice) return toggleYears(years.hidden);
    if (button.dataset.yearValue) return selectYear(Number(button.dataset.yearValue));
    if (button.dataset.step) {
      year += Number(button.dataset.step);
      showYear();
      if (!years.hidden) toggleYears(true);
      return;
    }
    dialog.close();
    if (button.dataset.monthValue) {
      onSelect(button.dataset.monthValue);
    }
  });
  grid.addEventListener('keydown', e => {
    const step = { ArrowLeft:-1, ArrowRight:1, ArrowUp:-3, ArrowDown:3 }[e.key];
    if (!step) return;
    e.preventDefault();
    const index = [...grid.children].indexOf(e.target) + step;
    grid.children[index]?.focus();
  });
  const leave = () => dialog.close();
  window.addEventListener('hashchange', leave);
  dialog.addEventListener('close', () => {
    window.removeEventListener('hashchange', leave);
    dialog.remove();
  }, {once:true});
  showYear();
  document.body.append(dialog);
  dialog.showModal();
  grid.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
}

const validDate = value => /^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
const dateLabel = value => validDate(value) ? value.split('-').reverse().join('.') : 'Velg dato';
export function dateFields({d1,d2}) {
  return `<div class="date-fields">${[d1,d2].map((value,i) =>
    `<button type="button" data-date-edge="${i}" aria-haspopup="dialog">${calendarIcon}<span><small>${i ? 'Til' : 'Fra'}</small>${dateLabel(value)}</span></button>`).join('')}</div>`;
}

export function openDateRange(f, edge, apply) {
  const now = today();
  const dates = [f.d1,f.d2].map(value => validDate(value) ? value : '');
  let month = (dates[edge] || dates[1-edge] || now).slice(0,7);
  const dialog = document.createElement('dialog');
  dialog.className = 'month-picker date-range';
  dialog.setAttribute('aria-labelledby','range-title');
  dialog.innerHTML = `<header><h2 id="range-title">Velg periode</h2><button aria-label="Lukk">×</button></header>
    ${dateFields(f)}
    <div class="year-picker">
      <button data-step="-1" aria-label="Forrige måned">${icon('chev')}</button>
      <button class="jump" aria-haspopup="dialog"><strong aria-live="polite"></strong>${icon('chev',14)}</button>
      <button data-step="1" aria-label="Neste måned">${icon('chev')}</button>
    </div>
    <div class="weekdays">${'Man Tir Ons Tor Fre Lør Søn'.split(' ').map(day=>`<span>${day}</span>`).join('')}</div>
    <div class="days"></div>
    <footer><button class="clear">Nullstill</button><button class="today">I dag</button><button class="confirm">Vis treff</button></footer>`;
  const grid = dialog.querySelector('.days');
  function draw(focusDay) {
    dialog.querySelectorAll('[data-date-edge]').forEach((button,i) => {
      button.removeAttribute('aria-haspopup');
      button.setAttribute('aria-pressed',String(edge === i));
      button.querySelector('span').lastChild.textContent = dateLabel(dates[i]);
    });
    dialog.querySelector('strong').textContent = cap(monthName(month)) + ' ' + month.slice(0,4);
    dialog.querySelector('[data-step="-1"]').disabled = month === '1000-01';
    dialog.querySelector('[data-step="1"]').disabled = month === '9999-12';
    const first = new Date(month+'-01T00:00Z');
    const offset = (first.getUTCDay()+6)%7;
    const count = new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
    const target = [focusDay,dates[edge],now].find(day=>day?.startsWith(month)) || month+'-01';
    grid.innerHTML = Array.from({length:count},(_,i)=>{
      const day = month+'-'+String(i+1).padStart(2,'0');
      const middle = dates[0] && day > dates[0] && day < dates[1];
      return `<button data-day="${day}" tabindex="${day === target ? 0 : -1}" aria-label="${dateLabel(day)}"
        aria-pressed="${dates.includes(day)}" ${day === now ? 'aria-current="date"' : ''}
        ${middle ? 'class="between"' : ''} ${i ? '' : `style="grid-column:${offset+1}"`}>${i+1}</button>`;
    }).join('');
    if (focusDay) grid.querySelector('[tabindex="0"]').focus();
  }
  dialog.onclick = e => {
    const button = e.target.closest('button');
    if (!button) {
      const r = dialog.getBoundingClientRect();
      if (e.target === dialog && (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)) dialog.close();
      return;
    }
    const {dateEdge,day,step} = button.dataset;
    if (button.closest('header')) return dialog.close();
    if (button.matches('.confirm')) {
      dialog.close();
      return apply(...dates);
    }
    if (button.matches('.jump')) return openMonthPicker(month, value => { month=value; draw(); });
    if (dateEdge != null) {
      edge = Number(dateEdge);
      if (dates[edge]) month = dates[edge].slice(0,7);
    } else if (step) month = shiftMonth(month,Number(step));
    else if (button.matches('.clear')) { dates.fill(''); edge=0; }
    else if (day || button.matches('.today')) {
      dates[edge] = day || now;
      month = dates[edge].slice(0,7);
      if (dates[1] && dates[0] > dates[1]) dates[1-edge]='';
      if (!dates[1-edge] || edge === 0) edge=1-edge;
    }
    draw(day);
  };
  grid.onkeydown = e => {
    const delta = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
    if (!delta) return;
    e.preventDefault();
    const day = new Date(Date.parse(e.target.dataset.day)+delta*86400000).toISOString().slice(0,10);
    if (!validDate(day)) return;
    month = day.slice(0,7);
    draw(day);
  };
  const leave = () => dialog.close();
  window.addEventListener('hashchange',leave);
  dialog.onclose = () => { window.removeEventListener('hashchange',leave); dialog.remove(); };
  document.body.append(dialog);
  dialog.showModal();
  draw(dates[edge] || now);
}
