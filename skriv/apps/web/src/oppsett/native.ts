// iPhone- og iPad-appen (Capacitor): innloggingsvinduet og svarene som kommer tilbake til skjoldskriv://.
// Skjold Cloud (finn-tjeneste) svarer til skjoldskriv://finn, serveren (Logg inn med Skjold) til skjoldskriv://innlogget.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { isNativeApp } from '../api';

export const APP_SKJEMA = 'skjoldskriv';

const lyttere = new Set<(url: string) => void>();
let startet = false;

/** Lytter etter skjoldskriv://-adresser. Kalles én gang ved oppstart. */
export async function startNative() {
  if (startet || !isNativeApp()) return;
  startet = true;
  try {
    const { App } = await import('@capacitor/app');
    await App.addListener('appUrlOpen', e => {
      lukkVindu();
      lyttere.forEach(f => f(e?.url || ''));
    });
  } catch (e) {
    console.warn('Appoppstart', e);
  }
}

async function lukkVindu() {
  try {
    const { Browser } = await import('@capacitor/browser');
    await Browser.close();
  } catch {
    /* Android lukker vinduet selv når appen åpnes */
  }
}

const verdi = (url: string, navn: string) => {
  const m = new RegExp('[?&]' + navn + '=([^&#]*)').exec(url);
  try { return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : ''; } catch { return ''; }
};
export const avbrutt = () => Object.assign(new Error('Innloggingen ble avbrutt.'), { avbrutt: true });

/**
 * Åpner `url` i appens innloggingsvindu og venter på skjoldskriv://<sti>?…&state=<state>.
 * Gir hele adressen appen ble åpnet med. Kaster ved avbrudd (avbrutt: true) og etter ti minutter.
 */
export async function åpneOgVent(url: string, sti: string, state: string): Promise<string> {
  await startNative();
  if (Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('SkjoldPasskey')) {
    const plugin = registerPlugin<{ login(options: { url: string }): Promise<{url?: string}> }>('SkjoldPasskey');
    const result = await plugin.login({ url });
    if (result.url === '') throw avbrutt();
    if (result.url) {
      if (!result.url.startsWith(APP_SKJEMA + '://' + sti + '?') || verdi(result.url, 'state') !== state)
        throw new Error('Innloggingssvaret stemte ikke. Prøv igjen.');
      return result.url;
    }
  }
  const { Browser } = await import('@capacitor/browser');
  const rydd: (() => void)[] = [];
  let ferdig = false;
  const svar = new Promise<string>((ok, feil) => {
    const slutt = (f: (x: any) => void, x: any) => {
      if (ferdig) return;
      ferdig = true;
      rydd.forEach(r => { try { r(); } catch { /* ignorer */ } });
      f(x);
    };
    const motta = (u: string) => { if (u.startsWith(`${APP_SKJEMA}://${sti}`) && verdi(u, 'state') === state) slutt(ok, u); };
    lyttere.add(motta);
    rydd.push(() => lyttere.delete(motta));
    const t = setTimeout(() => slutt(feil, new Error('Fikk ikke svar. Prøv igjen.')), 10 * 60000);
    rydd.push(() => clearTimeout(t));
    // Vinduet lukket uten svar: avbrutt (litt senere, så svaret rekker frem hvis det kom samtidig)
    Browser.addListener('browserFinished', () => setTimeout(() => slutt(feil, avbrutt()), 1500)).then(l => rydd.push(() => l.remove()), () => {});
  });
  await Browser.open({ url, presentationStyle: 'popover' });
  return svar;
}

export { verdi as lesVerdi };

const tilfeldig = (n: number) => {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const nyState = () => tilfeldig(18);

/** Hemmeligheten (verifier) og utfordringen (sha256 av den, base64url) for engangskoden fra serveren. */
export async function nyttPar() {
  const verifier = tilfeldig(32);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const utfordring = btoa(String.fromCharCode(...h)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return { verifier, utfordring };
}
