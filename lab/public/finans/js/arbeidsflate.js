import { S, api, esc, neg, dd, ini, greet, icon, logo, render, accs, monthName } from './core.js';

const params = new URLSearchParams(location.search);
export const modern = params.get('finans') === 'ny';
const key = () => 'skjold.finans.' + S.boot.me.id;
const state = { days: 7, account: null, home: null, data: null, error: '', dark: false };
let user, request, lookup, timer;
const save = () => {
  try {
    localStorage.setItem(key(), JSON.stringify({ home: state.home, dark: state.dark }));
  } catch {
    /* privat vindu */
  }
};
const scope = () =>
  state.home ? { module: 'boliger', home_id: state.home } : state.account ? { account_id: state.account } : null;
const query = () =>
  new URLSearchParams({
    view: 'finans',
    ...(state.home ? { home: state.home } : {}),
    ...(state.account ? { account: state.account } : {}),
  });
const money = (ore) => (ore == null ? '–' : neg(ore / 100) + ' kr');
const cancel = () => {
  clearTimeout(timer);
  lookup?.abort();
};
export function viewLink() {
  const url = new URL(location.href);
  if (modern) url.searchParams.delete('finans');
  else url.searchParams.set('finans', 'ny');
  return `<a class="sf-switch" href="${esc(url.pathname + url.search + url.hash)}">${modern ? 'Klassisk visning' : 'Prøv Skjold Finans'}</a>`;
}

export async function refreshWorkspace() {
  cancel();
  request?.abort();
  const ctrl = (request = new AbortController());
  state.error = '';
  state.data = null;
  try {
    const options = { signal: ctrl.signal, cache: 'no-store' };
    const [data, subs] = await Promise.all([
      api('/overview?' + query() + '&days=' + state.days, options),
      S.ui.page === 'ov' ? api('/subscriptions', options) : null,
    ]);
    if (subs) {
      data.next = subs.items
        .filter((r) => r.active && r.nextDate)
        .sort((a, b) => a.nextDate.localeCompare(b.nextDate))
        .slice(0, 6);
      data.monthly = subs.monthly;
    }
    if (!ctrl.signal.aborted) state.data = data;
  } catch (e) {
    if (!ctrl.signal.aborted)
      state.error = e.status === 404 ? 'Du har ikke tilgang til utvalget lenger.' : 'Kunne ikke hente oversikten.';
  }
}
const open = (r) =>
  r.homeId || state.home
    ? `href="#/dir/${r.homeId || state.home}"`
    : r.receiptId
      ? `href="#/kv?rc=${encodeURIComponent(r.receiptId)}" data-open-rc="${esc(r.receiptId)}"`
      : `href="#/tx?tx=${Number(r.txId ?? r.id)}"`;
const search = (ai = false) => `<form class="sf-find" data-sf-search="${ai ? 'ask' : 'quick'}" role="search">
  <input aria-label="${ai ? 'Spør Glimt' : 'Søk i kjøp'}" maxlength="300" autocomplete="off" placeholder="${ai ? 'Når kjøpte jeg sist skruer?' : 'Søk i kjøp'}" required><button aria-label="Søk">${ai ? '↗' : icon('search', 16)}</button></form>`;

export function askWorkspace(text) {
  return find(null, text);
}
async function find(form, question) {
  cancel();
  const ctrl = (lookup = new AbortController());
  const out = document.querySelector('#sf-results');
  if (!out || !state.data) return;
  const q = question ?? form.querySelector('input').value.trim();
  const ask = question != null || form.dataset.sfSearch === 'ask';
  out.hidden = !q;
  if (!q) return;
  out.textContent = 'Søker …';
  try {
    const opts = { signal: ctrl.signal, cache: 'no-store' };
    const res = ask
      ? await api('/search/ask', { ...opts, method: 'POST', json: { view: 'finans', q, scope: scope() } })
      : await api('/search?' + query() + '&q=' + encodeURIComponent(q), opts);
    if (ctrl.signal.aborted) return;
    out.innerHTML =
      `<button data-sf-close aria-label="Lukk treff">×</button><b>${esc(res.text)}</b><p>${res.hits} treff${res.hits > 50 ? ' · viser de 50 nyeste' : ''}</p>` +
      res.cards
        .map(
          (r) =>
            `<a class="sf-row" ${open(r)}><span>${dd(r.date)}</span><strong>${esc(r.merchant)}<small>${esc(r.product)}</small></strong><span>${r.lineOre != null ? 'Vare ' + money(r.lineOre) : ''}</span><span>Kjøp ${money(r.amountOre)}</span></a>`,
        )
        .join('');
    if (ask) out.scrollIntoView({ block: 'nearest' });
  } catch (e) {
    if (!ctrl.signal.aborted) {
      out.textContent = e.status === 404 ? 'Tilgang til utvalget er endret.' : 'Søket mislyktes. Prøv igjen.';
      if (e.status === 404) {
        state.data = null;
        state.error = out.textContent;
        render();
      }
    }
  }
}

function scopePicker(data) {
  const opts = (list, type) =>
    list
      .map((r) => `<option value="${type}:${r.id}" ${state[type] === r.id ? 'selected' : ''}>${esc(r.name)}</option>`)
      .join('');
  return `<select data-sf-scope aria-label="Avgrens oversikt og søk" title="Gjelder oversikten og søk i kjøp"><option value="">Alle kjøp</option><optgroup label="Eiendommer">${opts(data.homes, 'home')}</optgroup><optgroup label="Kontoer">${opts(accs(), 'account')}</optgroup></select>`;
}
const palette = ['#ff804e', '#967fe6', '#55b7ef', '#46b99b', '#f5bc65'];
function breakdown(d) {
  const top = d.categories.slice(0, 4);
  if (d.categories.length > 4) top.push(['Øvrige', d.categories.slice(4).reduce((s, c) => s + c[1], 0)]);
  let end = 0;
  const stops = top.map(([, v], i) => {
    const start = end;
    end += (v / d.monthOre) * 100;
    return `${palette[i]} ${start}% ${end}%`;
  });
  return `<section><h2>Fordeling i ${monthName(d.month)}</h2><div class="sf-cats"><div class="sf-ring" style="background:conic-gradient(${stops.join(',') || '#aaa,#aaa'})"><b>${d.count}<small>kjøp</small></b></div>
  <div>${top.map(([name, v], i) => `<div><i style="background:${palette[i]}"></i>${esc(name)}<b>${money(v)}</b></div>`).join('') || 'Ingen kjøp'}</div></div></section>`;
}
function dashboard(d) {
  const max = Math.max(1, ...d.daily.map((r) => r.amountOre));
  const next = d.next ?? [];
  return `<div class="sf-intro"><h1>${greet()}, ${esc(S.boot.me.name?.split(' ')[0] || 'der')}</h1>
  <button data-sf-upload>＋ Legg til bilag</button><input type="file" multiple accept="image/*,application/pdf" data-upload hidden></div>
  <div class="sf-grid"><div><section><div class="sf-title"><h2>Forbruk</h2><select data-sf-days aria-label="Periode">${[7, 14, 30].map((n) => `<option value="${n}" ${n === state.days ? 'selected' : ''}>Siste ${n} dager</option>`).join('')}</select></div>
  <strong class="sf-num">${money(d.spentOre)}</strong><small aria-live="polite" data-sf-date>${dd(d.daily[0].date)} – ${dd(d.daily.at(-1).date)}</small>
  <div class="sf-bars">${d.daily.map((r, i) => `<button type="button" title="${r.date} · ${money(r.amountOre)}" aria-label="${r.date} · ${money(r.amountOre)}"><i style="height:${Math.max(2, (78 * r.amountOre) / max)}%"></i><span>${i % Math.ceil(state.days / 8) === 0 ? r.date.slice(-2) : '&nbsp;'}</span></button>`).join('')}</div></section>
  <div class="sf-tiles"><a href="${state.home ? '#/dir/' + state.home : '#/kv'}">${state.home ? 'Boligposter' : 'Kvitteringer · alle'} ↗<b>${d.review ?? S.boot.reviewCount} til gjennomgang</b></a><a href="${state.home ? '#/dir/' + state.home : '#/tx'}">Kjøp i ${monthName(d.month)} ↗<b>${money(d.monthOre)}</b></a></div>
  <section><h2>Siste transaksjoner <a href="${state.home ? '#/dir/' + state.home : '#/tx'}">Vis alle →</a></h2>${d.recent.map((r) => `<a class="sf-row" ${open(r)}><span>${dd(r.date)}</span>${logo(r, 34, 17)}<strong>${esc(r.merchant)}<small>${esc(r.account)}</small></strong><span>${esc(r.category)}</span><b>${money(r.amountOre)}</b></a>`).join('') || 'Ingen transaksjoner i utvalget.'}</section></div>
  <div><section class="sf-glimt"><h2>✦ &nbsp; Spør Glimt</h2>${search(true)}</section>${breakdown(d)}
  <section><h2>Kommende trekk <a href="#/fast">Vis alle →</a></h2><small>Alle abonnementer · ${money(Math.round(d.monthly * 100))} per måned</small>${next.map((r) => `<a href="#/fast" class="sf-row">${logo({ merchant: r.name }, 34, 17)}<strong>${esc(r.name)}<small>${dd(r.nextDate)}</small></strong><b>${money(Math.round(Math.abs(r.myShare ?? r.price) * 100))}</b></a>`).join('') || 'Ingen kommende trekk.'}</section></div></div>`;
}
export function workspaceShell(content, nav) {
  if (user !== S.boot.me.id) {
    user = S.boot.me.id;
    let prefs = {};
    try {
      prefs = JSON.parse(localStorage.getItem(key())) || {};
    } catch {}
    cancel();
    request?.abort();
    Object.assign(state, {
      home: Number.isSafeInteger(prefs.home) ? prefs.home : null,
      account: null,
      dark: prefs.dark === true,
      data: null,
      error: '',
    });
  }
  const d = state.data,
    me = S.boot.me;
  return `<div class="sf-app" data-dark="${state.dark}"><header><div class="sf-top">
  <a class="sf-brand" href="#/ov"><span aria-hidden="true" class="sf-mark">${icon('wallet', 20)}</span> Skjold <em>Finans</em></a>${search()}<button class="sf-new" data-act="add-tx">＋ Ny transaksjon</button>
  <button data-sf-theme aria-label="Bytt tema">${state.dark ? '☀' : '☾'}</button><a href="#/kv" aria-label="Varsler">${icon('bell', 18)}</a><a class="sf-avatar" href="#/inn" aria-label="Profil">${me.avatarUrl ? `<img alt="" src="${esc(me.avatarUrl)}">` : esc(ini(me.name))}</a></div>
  <nav>${nav}</nav></header><main>${d ? scopePicker(d) : ''}
  <div id="sf-results" role="status" hidden></div>
  ${state.error ? `<p role="alert">${esc(state.error)} <button data-sf-reset>Tilbakestill og prøv igjen</button></p>` : !d ? '<p role="status">Henter kjøp …</p>' : S.ui.page === 'ov' ? dashboard(d) : content}
  <footer>${viewLink()}</footer></main></div>`;
}
export function bindWorkspace(el) {
  el.addEventListener('input', (e) => {
    const form = e.target.closest('[data-sf-search="quick"]');
    if (form) {
      cancel();
      el.querySelector('#sf-results').hidden = true;
      timer = setTimeout(() => {
        if (form.isConnected) find(form);
      }, 220);
    }
  });
  el.addEventListener('submit', (e) => {
    if (e.target.matches('[data-sf-search]')) {
      e.preventDefault();
      find(e.target);
    }
  });
  el.addEventListener('change', (e) => {
    if (e.target.matches('[data-sf-days]')) state.days = +e.target.value;
    else if (e.target.matches('[data-sf-scope]')) {
      const [kind, id] = e.target.value.split(':');
      state.home = kind === 'home' ? +id : null;
      state.account = kind === 'account' ? +id : null;
      save();
    } else return;
    reload(e.target.matches('[data-sf-days]') ? '[data-sf-days]' : '[data-sf-scope]');
  });
  function reload(focus) {
    const pending = refreshWorkspace();
    render();
    pending.then(() => {
      render();
      if (focus) el.querySelector(focus)?.focus({ preventScroll: true });
    });
  }
  el.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (t?.matches('[data-sf-theme]')) {
      state.dark = !state.dark;
      save();
      render();
    }
    if (t?.matches('[data-sf-upload]')) el.querySelector('[data-upload]').click();
    if (t?.matches('[data-sf-close]')) {
      cancel();
      el.querySelector('#sf-results').hidden = true;
    }
    if (t?.matches('[data-sf-reset]')) {
      state.home = state.account = null;
      save();
      reload();
    }
    if (t?.closest('.sf-bars')) el.querySelector('[data-sf-date]').textContent = t.title;
  });
}
