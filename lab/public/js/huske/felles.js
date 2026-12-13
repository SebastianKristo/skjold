// Skjold Huske: små hjelpere som deles av app.js, topp.js og innstillinger.js.
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const ini = (n) => String(n || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

/** Kall mot serveren (sesjonscookien). 401 sender til innloggingen og tilbake hit. */
export async function api(path, method = 'GET', body) {
  const r = await fetch(path, { method, credentials: 'same-origin', cache: 'no-store', headers: body !== undefined ? { 'Content-Type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined });
  if (r.status === 401 && !path.includes('/action')) { location.href = `/login?next=${encodeURIComponent('/huske/')}`; throw new Error('Ikke innlogget'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j?.error || `Serveren svarte ${r.status}`); e.status = r.status; throw e; }
  return j;
}

/** Ikoner (egne, enkle strektegninger). */
const P = {
  na: 'M12 4v2M12 18v2M4 12h2M18 12h2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  fremover: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  merket: 'M7 3h10v18l-5-4-5 4z',
  meg: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4.5-6 8-6s7 2 8 6',
  alt: 'M4 6h16M4 12h16M4 18h10',
  gjort: 'M5 12.5l4.5 4.5L19 7.5',
  dato: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  tid: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5V12l3 2',
  rep: 'M4 11a7 7 0 0 1 12-5l3 3M20 13a7 7 0 0 1-12 5l-3-3M19 4v5h-5M5 20v-5h5',
  varsel: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4',
  sted: 'M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4.5-6 8-6s7 2 8 6',
  liste: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  pluss: 'M12 5v14M5 12h14',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  sjekk: 'M5 12.5l4.5 4.5L19 7.5',
  pil: 'M9 5l7 7-7 7',
  tilbake: 'M15 5l-7 7 7 7',
  lukk: 'M6 6l12 12M18 6L6 18',
  del: 'M9 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M18 8v6M15 11h6',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  maane: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  sol: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  innst: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4',
  konto: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4.4 4.2-6.6 8-6.6s7 2.2 8 6.6',
  lab: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  ut: 'M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10',
  mappe: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
};
export const ic = (k, s = 16, w = 2) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[k] ?? ''}"/></svg>`;
export const sjekkIkon = () => '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

/** Avatar: profilbilde eller initialer, med brukerens farge. */
export function avatar(p, cls = 'hk-av') {
  if (!p) return '';
  const style = p.color ? ` style="--c:${esc(p.color)}"` : '';
  return `<span class="${cls}"${style} title="${esc(p.name ?? '')}">${p.avatarUrl ? `<img src="${esc(p.avatarUrl)}" alt="">` : esc(ini(p.name))}</span>`;
}

/** Enkel dialog (<dialog>) med et skjema. felt: [{name, label, type, value, options}]. → Promise<{knapp, verdier}|null> */
export function skjema({ tittel, tekst = '', felt = [], knapper = [{ id: 'ok', tekst: 'Lagre', pri: true }] }) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'hk-dlg';
    d.innerHTML = `<form method="dialog"><h2>${esc(tittel)}</h2>${tekst ? `<p>${esc(tekst)}</p>` : ''}
      ${felt.map((f) => f.type === 'select'
        ? `<label class="rad"><span>${esc(f.label)}</span><select name="${esc(f.name)}">${f.options.map((o) => `<option value="${esc(o.value)}"${o.value === f.value ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>`
        : f.type === 'checks'
          ? f.options.map((o) => `<label class="rad">${o.avatar ?? ''}<span>${esc(o.label)}${o.small ? `<small>${esc(o.small)}</small>` : ''}</span><input type="checkbox" name="${esc(f.name)}" value="${esc(o.value)}"${o.checked ? ' checked' : ''}${o.disabled ? ' disabled' : ''}></label>`).join('')
          : `<input type="${f.type ?? 'text'}" name="${esc(f.name)}" value="${esc(f.value ?? '')}" placeholder="${esc(f.label)}" aria-label="${esc(f.label)}" autocomplete="off"${f.required ? ' required' : ''}>`).join('')}
      <div class="knapper"><button type="button" class="knapp" value="avbryt">Avbryt</button>${knapper.map((k) => `<button type="submit" class="knapp${k.pri ? ' pri' : ''}" value="${esc(k.id)}">${esc(k.tekst)}</button>`).join('')}</div></form>`;
    document.body.append(d);
    const ferdig = (v) => { d.close(); d.remove(); resolve(v); };
    d.querySelector('[value=avbryt]').addEventListener('click', () => ferdig(null));
    d.addEventListener('cancel', (e) => { e.preventDefault(); ferdig(null); });
    d.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target), verdier = {};
      for (const f of felt) verdier[f.name] = f.type === 'checks' ? fd.getAll(f.name) : String(fd.get(f.name) ?? '').trim();
      ferdig({ knapp: e.submitter?.value ?? 'ok', verdier });
    });
    d.showModal();
    d.querySelector('input:not([type=checkbox]),select')?.focus();
  });
}
