// Skjold Huske: appvelgeren (3×3 prikker, den felles skjold-appvelger.js mot /api/apps?her=huske) og profilbildet med
// Skjold-ringen øverst til høyre. Profilmenyen: navn, Innstillinger for Huske, Konto og sikkerhet, Skjoldlab og Logg ut.
import { esc, ic, ini } from './felles.js';
import { lagAppvelgerKnapp } from '../skjold-appvelger.js';
import { logout } from '../usercache.js';

let meny = null;
const bilde = (me) => (me?.avatarUrl ? `<img src="${esc(me.avatarUrl)}" alt="">` : `<span>${esc(ini(me?.name))}</span>`);

function lukk() {
  meny?.remove(); meny = null;
  document.querySelector('#hk-prof')?.setAttribute('aria-expanded', 'false');
  removeEventListener('mousedown', utenfor, true); removeEventListener('keydown', tast, true);
}
function utenfor(e) { if (meny && !meny.contains(e.target) && !e.target.closest?.('#hk-prof')) lukk(); }
function tast(e) { if (e.key === 'Escape' && meny) { e.stopPropagation(); lukk(); document.querySelector('#hk-prof')?.focus(); } }

function apne(knapp, me, onInnstillinger) {
  if (meny) { lukk(); return; }
  meny = document.createElement('div');
  meny.className = `hk-pop ${document.querySelector('#hk').classList.contains('lys') ? 'lys' : 'mork'}`;
  meny.setAttribute('role', 'menu');
  meny.innerHTML = `<div class="hode"><span class="hk-prof" style="margin:0">${bilde(me)}</span><span><b>${esc(me?.name ?? 'Deg')}</b><small>Skjold Huske</small></span></div>
    <button type="button" role="menuitem" data-v="innst">${ic('innst', 17)}<span>Innstillinger for Huske</span></button>
    <button type="button" role="menuitem" data-v="konto">${ic('konto', 17)}<span>Konto og sikkerhet</span></button>
    <button type="button" role="menuitem" data-v="lab">${ic('lab', 17)}<span>Skjoldlab</span></button>
    <hr><button type="button" role="menuitem" class="fare" data-v="ut">${ic('ut', 17)}<span>Logg ut</span></button>`;
  meny.addEventListener('click', async (e) => {
    const v = e.target.closest('[data-v]')?.dataset.v;
    if (!v) return;
    lukk();
    if (v === 'innst') onInnstillinger();
    else if (v === 'konto') location.href = '/#/innstillinger/konto';
    else if (v === 'lab') location.href = '/';
    else if (v === 'ut' && confirm('Logge ut? Denne enheten må da logge inn med passord igjen.')) await logout('/login?next=%2Fhuske%2F');
  });
  document.body.append(meny);
  const r = knapp.getBoundingClientRect();
  meny.style.top = `${Math.round(r.bottom + 8)}px`;
  meny.style.right = `${Math.max(12, Math.round(innerWidth - r.right))}px`;
  knapp.setAttribute('aria-expanded', 'true');
  addEventListener('mousedown', utenfor, true); addEventListener('keydown', tast, true);
  meny.querySelector('button')?.focus();
}

/** Legger appvelgeren og profilknappen i toppfeltet. tema() gir 'lys' eller 'mork'. */
export function lagTopp(plass, { me, tema, onInnstillinger }) {
  try { plass.append(lagAppvelgerKnapp({ endepunkt: '/api/apps?her=huske', klasse: 'hk-icbtn', tema })); } catch { /* appvelgeren er valgfri */ }
  const p = document.createElement('button');
  p.type = 'button'; p.id = 'hk-prof'; p.className = 'hk-prof';
  p.setAttribute('aria-label', 'Profil'); p.title = 'Profil'; p.setAttribute('aria-haspopup', 'menu'); p.setAttribute('aria-expanded', 'false');
  p.innerHTML = bilde(me);
  p.addEventListener('click', () => apne(p, me, onInnstillinger));
  plass.append(p);
}
