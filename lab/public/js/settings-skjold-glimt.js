// Innstillinger → Konto og sikkerhet: «Skjold-konto» og «Skjold Glimt» (alle brukere, hver for seg).
//   Skjold-konto: kobler brukeren til Skjold-kontoen sin (Skjold Cloud, server/cloud/konto.js). Koblingen gir ingen økt selv, men en koblet
//   konto kan bruke «Logg inn med Skjold» (server/auth/skjold-innlogging.js), med tofaktor fra internett.
//   Skjold Glimt: «La Skjold Glimt bruke Glimt-minnet og samtalene mine» (av som standard), kode for å koble uten Skjold-konto,
//                 og koblingene som finnes (server/glimt/tjeneste/, docs/glimt-tjeneste.md).
import { api, esc } from './util.js';

const S = { konto: null, glimt: null, lastet: false, feil: '', kode: null, travel: false };
let rerender = () => {};
const dato = (iso) => (iso ? new Date(iso).toLocaleDateString('nb-NO', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Oslo' }) : '');
const kl = (iso) => (iso ? new Date(iso).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' }) : '');

/** Henter status. r: tegn siden på nytt. */
export async function loadSkjoldGlimt(r, force = false) {
  if (r) rerender = r;
  if (S.lastet && !force) return;
  S.lastet = true;
  const [k, g] = await Promise.allSettled([api('/me/skjold-konto'), api('/me/skjold-glimt')]);
  S.konto = k.status === 'fulfilled' ? k.value : null;
  S.glimt = g.status === 'fulfilled' ? g.value : null;
  S.feil = k.status === 'rejected' && g.status === 'rejected' ? (k.reason?.message ?? 'Fikk ikke hentet status') : '';
  rerender();
}

/** Gruppene «Skjold-konto» og «Skjold Glimt». row/group fra settings-view.js. */
export function skjoldGlimtGroups(row, group) {
  const k = S.konto, g = S.glimt;
  const kontoRader = [];
  if (!k) kontoRader.push(row({ t: 'Skjold-konto', k: 'skjold konto cloud koble', s: S.feil || 'Laster …' }));
  else if (k.koblet) {
    kontoRader.push(row({ t: 'Skjold-konto', k: 'skjold konto cloud koblet', s: [k.konto?.email || k.konto?.name, k.konto?.kobletAt ? `koblet ${dato(k.konto.kobletAt)}` : ''].filter(Boolean).join(' · '), v: 'Koblet', vc: 'var(--ds-success)' }));
    kontoRader.push(row({ t: 'Koble fra Skjold-kontoen', k: 'skjold konto koble fra', tc: 'var(--ds-danger)', s: 'Skjoldlab glemmer hvilken Skjold-konto du har. Skjold Glimt-koblinger som bygde på den, slutter å virke.', btn: 'Koble fra', act: 'data-skk-fra', disabled: S.travel }));
  } else {
    kontoRader.push(row({ t: 'Skjold-konto', k: 'skjold konto cloud koble', s: k.klar ? 'Koble brukeren din til Skjold-kontoen din, så Skjold Glimt og andre Skjold-tjenester kjenner deg igjen, og du kan logge inn med Skjold.' : k.grunn, v: k.klar ? 'Ikke koblet' : 'Ikke klar', btn: k.klar ? 'Koble til' : undefined, act: k.klar ? 'data-skk-start' : undefined, disabled: S.travel }));
  }
  const kontoGruppe = group('Skjold-konto', kontoRader, 'Med Skjold-kontoen koblet kan du bruke «Logg inn med Skjold» i stedet for passordet. Fra internett må totrinnsbekreftelse være på, og koden kreves alltid i tillegg.');

  const glimtRader = [];
  if (!g) glimtRader.push(row({ t: 'Skjold Glimt', k: 'skjold glimt minne samtaler', s: S.feil || 'Laster …' }));
  else {
    glimtRader.push(row({ t: 'La Skjold Glimt bruke Glimt-minnet og samtalene mine', k: 'skjold glimt minne samtaler samtykke del dele', s: g.samtykke ? `Skjold Glimt ser ${g.synlige} minnepunkter og samtalene dine i Chat. ${g.holdtTilbake ? `${g.holdtTilbake} punkter om økonomi, helse og hemmeligheter holdes tilbake.` : 'Økonomi, helse og hemmeligheter holdes alltid tilbake.'}` : 'Av. Skjold Glimt får verken minnet, samtalene eller personligheten din.', tog: !!g.samtykke, act: 'data-sgl-samtykke', disabled: S.travel }));
    if (g.samtykke) {
      glimtRader.push(row({ t: 'Koble med kode', k: 'skjold glimt kode koble', s: S.kode ? `Skriv koden inn i Skjold Glimt, på siden «Glimt i Skjoldlab». Gyldig til kl. ${kl(S.kode.utloper)}, og bare én gang.` : g.skjoldKonto ? 'Skjold Glimt kjenner deg igjen på Skjold-kontoen. Kode trengs bare uten Skjold-konto.' : 'Uten Skjold-konto: lag en kode og skriv den inn i Skjold Glimt.', v: S.kode ? S.kode.kode : '', btn: S.kode ? 'Ny kode' : 'Lag kode', act: 'data-sgl-kode', disabled: S.travel }));
    }
    for (const l of g.lenker ?? []) {
      glimtRader.push(row({ t: l.glimtNavn ? `Skjold Glimt · ${l.glimtNavn}` : 'Skjold Glimt', k: 'skjold glimt kobling fjern', s: `${l.via === 'skjold' ? 'Koblet med Skjold-kontoen' : 'Koblet med kode'} ${dato(l.laget)}${l.sistBrukt ? ` · sist brukt ${dato(l.sistBrukt)}` : ''}`, btn: 'Fjern', act: `data-sgl-fjern="${esc(l.id)}"`, disabled: S.travel }));
    }
  }
  const glimtGruppe = group('Skjold Glimt', glimtRader, 'Samme Glimt i Skjold Glimt og i Skjoldlab: samme minne, samme samtaler og samme personlighet. Svarene lages med en lokal modell her hjemme, uten verktøy. Økonomi og helse forlater aldri Skjoldlab.');
  return [kontoGruppe, glimtGruppe];
}

async function gjor(fn) {
  S.travel = true; rerender();
  try { await fn(); S.feil = ''; } catch (e) { S.feil = e.message; alert(e.message); }
  S.travel = false;
  await loadSkjoldGlimt(null, true);
}

document.addEventListener('click', async (e) => {
  const t = e.target;
  if (!(t instanceof Element) || !t.closest('#settings')) return;
  const i = (sel) => t.closest(sel);
  if (!i('[data-skk-start],[data-skk-fra],[data-sgl-samtykke],[data-sgl-kode],[data-sgl-fjern]')) return;
  e.preventDefault(); e.stopPropagation();
  if (i('[data-skk-start]')) { location.href = '/api/me/skjold-konto/start'; return; }
  if (i('[data-skk-fra]')) { if (confirm('Koble fra Skjold-kontoen? Skjold Glimt-koblinger som bygde på den, slutter å virke.')) await gjor(() => api('/me/skjold-konto', { method: 'DELETE' })); return; }
  if (i('[data-sgl-samtykke]')) { const pa = !S.glimt?.samtykke; S.kode = null; await gjor(() => api('/me/skjold-glimt', { method: 'PUT', json: { samtykke: pa } })); return; }
  if (i('[data-sgl-kode]')) { await gjor(async () => { S.kode = await api('/me/skjold-glimt/kode', { method: 'POST' }); }); return; }
  const f = i('[data-sgl-fjern]');
  if (f && confirm('Fjerne koblingen? Skjold Glimt mister tilgangen med en gang.')) await gjor(() => api(`/me/skjold-glimt/lenker/${encodeURIComponent(f.dataset.sglFjern)}`, { method: 'DELETE' }));
}, true);
