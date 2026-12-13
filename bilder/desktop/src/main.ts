// Oppsettet i Skjold Bilder og Skjold Musikk for Mac: serveradressen. Samme fil i bilder/desktop og musikk/desktop;
// navnet og eksempelet kommer fra Rust (src-tauri/src/program.rs).
//
// - Første gang: skjemaet. «Koble til» sjekker serveren (Rust), lagrer adressen og viser web-appen i vinduet.
// - Senere: «Kobler til …» med den lagrede adressen, og skjemaet med feilen hvis serveren ikke svarer.
// - «Bytt server …» (⌘,): skjemaet med adressen som er i bruk, og en rund tilbakeknapp som går tilbake dit.
// Uten Tauri (npm run dev:web) vises skjemaet med eksempeldata, så utseendet kan sjekkes i en nettleser.
import '@fontsource/sora/400.css';
import '@fontsource/sora/600.css';
import '@fontsource/sora/700.css';
import '@fontsource/sora/800.css';
import '@fontsource/ibm-plex-mono/500.css';
import './stil.css';

type Tilstand = { id: string; navn: string; eksempel: string; server: string };

const tauri = '__TAURI_INTERNALS__' in window;
const rot = document.getElementById('app')!;
const q = new URLSearchParams(location.search);
const ikon = new URL('./ikon.png', import.meta.url).href;

async function invoke<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

const tekst = (e: unknown) => (typeof e === 'string' ? e : e instanceof Error ? e.message : 'Noe gikk galt.');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// Ikonene (strek, 24 × 24)
const GLOBUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/></svg>';
const INFO = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';
const TILBAKE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';

function kobler(t: Tilstand) {
  rot.className = 'oppsett';
  rot.innerHTML = `
    <div class="glod" aria-hidden="true"></div>
    <header class="topp"><img src="${ikon}" width="40" height="40" alt=""></header>
    <section class="kobler" aria-live="polite">
      <div class="snurr" aria-hidden="true"></div>
      <h1>Kobler til</h1>
      <p class="dempet mono">${esc(t.server)}</p>
    </section>`;
}

function skjema(t: Tilstand, bytt: boolean, feil = '') {
  rot.className = 'oppsett';
  rot.innerHTML = `
    <div class="glod" aria-hidden="true"></div>
    <header class="topp">
      ${bytt ? `<button type="button" class="rund" data-avbryt aria-label="Tilbake til ${esc(t.server)}" title="Tilbake">${TILBAKE}</button>` : ''}
      <img src="${ikon}" width="40" height="40" alt="">
    </header>
    <form class="skjema" novalidate>
      <h1>${bytt ? 'Bytt server' : `Velkommen til ${esc(t.navn)}`}</h1>
      <p class="dempet">Skriv adressen til ${esc(t.navn)}-serveren din. Appen viser serverens egen web-app, og du logger inn der.</p>
      <label class="felt">
        <span class="etikett">Serveradresse</span>
        <span class="inndata">${GLOBUS}<input name="adresse" type="url" inputmode="url" autocomplete="url" spellcheck="false" autocapitalize="off"
          placeholder="${esc(t.eksempel)}" value="${esc(t.server)}" aria-describedby="feil"></span>
      </label>
      <p class="feil" id="feil" role="alert" hidden>${INFO}<span></span></p>
      <p class="dempet liten">Uten https:// eller http:// prøver appen HTTPS først, så HTTP. Eksempel: <span class="mono">${esc(t.eksempel)}</span> eller <span class="mono">192.168.1.20:${t.id === 'musikk' ? '4747' : '2283'}</span>.</p>
      <button class="kapsel" type="submit">Koble til</button>
    </form>`;
  const f = rot.querySelector('form')!;
  const felt = f.querySelector('input')!;
  const feilLinje = f.querySelector<HTMLParagraphElement>('.feil')!;
  const knapp = f.querySelector<HTMLButtonElement>('.kapsel')!;
  const visFeil = (m: string) => {
    feilLinje.hidden = !m;
    feilLinje.querySelector('span')!.textContent = m;
    f.querySelector('.inndata')!.classList.toggle('ugyldig', Boolean(m));
  };
  visFeil(feil);
  felt.addEventListener('input', () => visFeil(''));
  f.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const adresse = felt.value.trim();
    if (!adresse) return visFeil(`Skriv adressen til ${t.navn}.`);
    visFeil('');
    knapp.disabled = true;
    knapp.textContent = 'Kobler til …';
    if (!tauri) {
      setTimeout(() => { knapp.disabled = false; knapp.textContent = 'Koble til'; visFeil(`Fant ingen ${t.navn} på «${adresse}». (Eksempel uten Tauri.)`); }, 600);
      return;
    }
    // Lykkes det, bytter Rust siden i vinduet til serveren.
    invoke('koble_til', { adresse }).catch((e) => {
      knapp.disabled = false;
      knapp.textContent = 'Koble til';
      visFeil(tekst(e));
      felt.focus();
    });
  });
  rot.querySelector('[data-avbryt]')?.addEventListener('click', () => void invoke('avbryt').catch((e) => visFeil(tekst(e))));
  felt.focus();
  felt.select();
}

async function start() {
  const bytt = q.get('bytt') === '1';
  if (!tauri) {
    const id = q.get('app') === 'musikk' ? 'musikk' : 'bilder';
    const t = { id, navn: id === 'musikk' ? 'Skjold Musikk' : 'Skjold Bilder', eksempel: `https://${id}.eksempel.no`, server: bytt ? `https://${id}.eksempel.no` : '' };
    document.title = t.navn;
    return skjema(t, bytt);
  }
  const t = await invoke<Tilstand>('tilstand');
  document.title = t.navn;
  if (!t.server || bytt) return skjema(t, bytt && Boolean(t.server));
  kobler(t);
  try {
    await invoke('koble_til', { adresse: t.server });
  } catch (e) {
    skjema(t, false, tekst(e));
  }
}

void start().catch((e) => { rot.textContent = tekst(e); });
