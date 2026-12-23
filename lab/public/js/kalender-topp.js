// Skjold Kalender på /kalender/: appvelgeren (rutenettet med 3×3 prikker) og profilbildet med Skjold-ringen øverst til høyre,
// som i de andre Skjold-tjenestene. Erstatter ×-en Kalender hadde da den åpnet seg som et lag inne i Skjoldlab.
// - Appvelgeren er den felles (skjold-appvelger.js) mot GET /api/apps?her=kalender (server/cloud/tjenester.js).
// - Profilmenyen: navn og e-post, Konto og sikkerhet, Innstillinger (Kalender), Skjoldlab og Logg ut.
// Knappene lages én gang og flyttes inn i verktøylinja hver gang kalenderen tegnes (mount), så panelene og lytterne overlever.
import { esc } from './util.js';
import { store } from './store.js';
import { logout } from './usercache.js';
import { lagAppvelgerKnapp } from './skjold-appvelger.js';

const ini = (n) => String(n || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const IC = {
  konto: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4.4 4.2-6.6 8-6.6s7 2.2 8 6.6',
  innst: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4',
  lab: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  ut: 'M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10',
};
const ic = (k) => `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${IC[k]}"/></svg>`;

let node = null, meny = null;
const me = () => store.me?.me ?? {};

let skybilde;
async function hentSkybilde() {
  const id = me().id;
  if (!id) return;
  let url;
  try {
    const r = await fetch('/api/auth/skjold/profilbilde', {cache:'no-store', redirect:'error'});
    if (!r.ok) return;
    url = URL.createObjectURL(await r.blob());
    const img = new Image();
    img.src = url;
    await img.decode();
    if (me().id !== id) return;
    skybilde = {id,url};
    tegnProfil();
    const stor = meny?.querySelector('.kt-hode .kt-av');
    if (stor) stor.outerHTML = bilde('kt-av stor');
  } catch { /* Lokalt bilde eller initialer vises fortsatt. */ }
  finally { if (url && skybilde?.url !== url) URL.revokeObjectURL(url); }
}

function bilde(cls) {
  const m = me();
  const src = skybilde && skybilde.id === m.id ? skybilde.url : m.avatarUrl;
  return src ? `<img class="${cls}" src="${esc(src)}" alt="">` : `<span class="${cls}">${esc(ini(m.name || m.username))}</span>`;
}
function tegnProfil() { const b = node?.querySelector('[data-kt-profil]'); if (b) b.innerHTML = bilde('kt-av'); }

function lukkMeny() {
  if (!meny) return;
  meny.remove(); meny = null;
  node?.querySelector('[data-kt-profil]')?.setAttribute('aria-expanded', 'false');
  removeEventListener('mousedown', utenfor, true); removeEventListener('keydown', tast, true); removeEventListener('resize', lukkMeny);
}
function utenfor(e) { if (meny && !meny.contains(e.target) && !e.target.closest?.('[data-kt-profil]')) lukkMeny(); }
function tast(e) { if (e.key === 'Escape' && meny) { e.preventDefault(); e.stopPropagation(); lukkMeny(); node?.querySelector('[data-kt-profil]')?.focus(); } }

async function velg(hva) {
  lukkMeny();
  if (hva === 'lab') { location.href = '/'; return; }
  if (hva === 'ut') {
    if (!confirm('Logge ut? Denne enheten må da logge inn med passord igjen.')) return;
    await logout('/login?next=%2Fkalender%2F');
    return;
  }
  const { openSettings } = await import('./settings.js');
  openSettings(hva === 'konto' ? 'konto' : 'kal');
}

function apneMeny(knapp) {
  if (meny) { lukkMeny(); return; }
  const m = me();
  meny = document.createElement('div');
  meny.className = 'kt-meny';
  meny.setAttribute('role', 'menu');
  meny.setAttribute('aria-label', 'Profil');
  meny.innerHTML = `<div class="kt-hode">${bilde('kt-av stor')}<span><b data-no-i18n>${esc(m.name || m.username || 'Deg')}</b>${m.email ? `<small data-no-i18n>${esc(m.email)}</small>` : ''}</span></div>
    <button type="button" role="menuitem" data-kt-velg="konto">${ic('konto')}<span>Konto og sikkerhet</span></button>
    <button type="button" role="menuitem" data-kt-velg="innst">${ic('innst')}<span>Innstillinger</span></button>
    <button type="button" role="menuitem" data-kt-velg="lab">${ic('lab')}<span>Skjoldlab</span></button>
    <div class="kt-skille"></div>
    <button type="button" role="menuitem" class="fare" data-kt-velg="ut">${ic('ut')}<span>Logg ut</span></button>`;
  meny.addEventListener('click', (e) => { const v = e.target.closest('[data-kt-velg]')?.dataset.ktVelg; if (v) velg(v); });
  document.body.append(meny);
  const r = knapp.getBoundingClientRect();
  meny.style.top = `${Math.round(r.bottom + 8)}px`;
  meny.style.right = `${Math.max(12, Math.round(innerWidth - r.right))}px`;
  knapp.setAttribute('aria-expanded', 'true');
  addEventListener('mousedown', utenfor, true); addEventListener('keydown', tast, true); addEventListener('resize', lukkMeny);
  meny.querySelector('button')?.focus();
}

function lag() {
  node = document.createElement('span');
  node.className = 'kt-topp';
  try {
    node.append(lagAppvelgerKnapp({ endepunkt: '/api/apps?her=kalender', klasse: 'kt-apps', tema: () => (document.documentElement.dataset.mode === 'dark' || matchMedia('(prefers-color-scheme: dark)').matches ? 'mork' : 'lys') }));
  } catch { /* appvelgeren er valgfri */ }
  if (document.documentElement.hasAttribute('data-kal-lab')) {
    const lukk = document.createElement('button');
    lukk.className = 'kt-lukk';
    lukk.type = 'button'; lukk.addEventListener('click', () => location.assign('/#/oversikt'));
    lukk.title = 'Tilbake til Skjoldlab';
    lukk.setAttribute('aria-label', lukk.title);
    lukk.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    node.append(lukk);
    return node;
  }
  const p = document.createElement('button');
  p.type = 'button'; p.className = 'kt-profil'; p.dataset.ktProfil = '';
  p.setAttribute('aria-label', 'Profil'); p.setAttribute('title', 'Profil'); p.setAttribute('aria-haspopup', 'menu'); p.setAttribute('aria-expanded', 'false');
  p.addEventListener('click', () => apneMeny(p));
  node.append(p);
  void hentSkybilde();
  tegnProfil();
  document.addEventListener('hl:avatar', tegnProfil);
  return node;
}

/** Plassholderen i verktøylinja. */
export const toppHoyre = () => '<span data-kt-plass></span>';
/** Flytter knappene inn der plassholderen står (etter hver tegning). */
export function mount(root = document) {
  const plass = root.querySelector?.('[data-kt-plass]');
  if (!plass) return;
  if (!node) lag(); else tegnProfil();
  plass.replaceWith(node);
}
/** Undersidene (Familie, Bursdager, Familieplan, Booking) på /kalender/: en enkel topplinje med tilbake til kalenderen. */
export const underTopp = () => `<div class="kt-under"><a class="kt-tilbake" href="#/kalender" aria-label="Tilbake til kalenderen"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4.5L7.5 12l7.5 7.5"/></svg><span>Kalender</span></a><span class="kt-fyll"></span>${toppHoyre()}</div>`;
