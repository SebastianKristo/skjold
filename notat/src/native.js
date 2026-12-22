// Appene: Capacitor (iPhone, iPad og Android) og Electron (Mac).
// Her ligger det som gjør at web-appen oppfører seg som en app: statuslinje, tastatur,
// tilbake-knappen på Android, lenker til nettleseren og retur etter «Logg inn med Skjold».
import { useEffect, useState } from 'react';
import { registerPlugin } from '@capacitor/core';
import { openExternal } from './api.js';
import { lagPkce } from './pkce.js';
import { startTastatur } from './tastatur.js';

export const isCapacitor = () => !!window.Capacitor?.isNativePlatform?.();
export const platform = () => isCapacitor() ? window.Capacitor.getPlatform() : window.margDesktop ? 'mac' : 'web';
export const desktop = () => window.margDesktop || null;
// Fingeren er hovedpekeren (telefon, nettbrett)
export const coarse = () => window.matchMedia?.('(pointer: coarse)').matches;

// Adressen appen åpnes med etter innlogging i nettleseren (se server/collab.js og scripts/native-app.py)
export const APP_SCHEME = 'skjoldnotat';

// ---------- Tilbake-knappen på Android ----------
// App setter én funksjon som lukker det øverste som er åpent (meny, dialog, side) og svarer true.
// Svarer den false, legges appen i bakgrunnen, slik Android gjør på startsiden.
let backHandler = null;
export const setBackHandler = f => { backHandler = f; };

// ---------- Oppstart ----------
let started = false;
export async function initNative() {
  if (started) return; started = true;
  if (platform() === 'web') document.documentElement.dataset.web = '';
  externalLinks();
  // Mac: skjoldnotat://… kommer fra systemet via electron/main.cjs (open-url), for eksempel svaret fra Skjold Cloud
  desktop()?.onAppUrl?.(tilbake);
  if (!isCapacitor()) return;
  document.documentElement.dataset.app = platform();
  try {
    const [{ App }, { Keyboard }] = await Promise.all([import('@capacitor/app'), import('@capacitor/keyboard')]);
    App.addListener('backButton', () => { if (!backHandler?.()) App.minimizeApp(); });
    // skjoldnotat://… : brukeren kom tilbake fra innloggingen med engangskoden (se loggInnINettleser under).
    let mottatt = false, startUrl, startTid;
    // Capacitor kan levere samme kaldstart via både getLaunchUrl og appUrlOpen.
    const widget = url => {
      if (!url?.startsWith('skjoldnotat://widget/')) return false;
      window.dispatchEvent(new CustomEvent('notat-widget',{detail:url}));
      return true;
    };
    App.addListener('appUrlOpen', e => {
      mottatt = true;
      if (e?.url === startUrl && performance.now()-startTid < 1000) {
        startUrl = null;
        return;
      }
      if (!widget(e?.url)) { closeBrowser(); tilbake(e?.url); }
    });
    App.getLaunchUrl().then(e => {
      if (!mottatt && widget(e?.url)) { startUrl=e.url; startTid=performance.now(); }
    }).catch(()=>{});
    // iOS: Apples linje med piler og «Ferdig» over tastaturet erstattes av verktøylinjen i appen
    if (platform() === 'ios') Keyboard.setAccessoryBarVisible({ isVisible: false }).catch(() => {});
    // iPhone og iPad: tastaturet flyter over appen, og bare det du skriver i, får plass (src/tastatur.js)
    if (platform() === 'ios') startTastatur();
  } catch (e) { console.warn('Appoppstart', e); }
}

// Lenker til andre nettsteder åpnes i nettleseren, ikke inne i appvinduet.
// Capacitor: i appens nettleservindu (@capacitor/browser). Mac: main.cjs sender dem til standardnettleseren.
function externalLinks() {
  if (!isCapacitor()) return;
  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button) return;
    const a = e.target.closest?.('a[href]'); if (!a) return;
    const href = a.getAttribute('href') || '';
    if (!/^https?:\/\//i.test(href)) return;
    try { if (new URL(href).origin === location.origin) return; } catch { return; }
    e.preventDefault();
    openExternal(href);
  });
}
// ---------- Innloggingsvinduet («Logg inn med Skjold», egen SSO, koble Skjold-konto) ----------
// iPhone og iPad: Apples eget innloggingsvindu (ASWebAuthenticationSession, tillegget i native/utskrift), som i de andre
// Skjold-appene. Det lukker seg selv når siden går til skjoldnotat://. Android og eldre apper: appens nettleservindu.
// Nettleser og Mac: et nytt vindu. Gir { lukket } (løses når brukeren lukker vinduet) og lukk().
// Kaster hvis vinduet ikke kunne åpnes, så skjemaet kan vise feilen i stedet for å vente.
const passkey = registerPlugin('SkjoldPasskey');
export async function openLoginWindow(url) {
  if (platform() === 'android' && window.Capacitor.isPluginAvailable('SkjoldPasskey')) {
    const r = await passkey.login({ url });
    if (r.url === '') throw AVBRUTT();
    if (r.url) {
      // Registrer lytteren i ventPaaKode/finnViaSkjold før returen sendes.
      const id = setTimeout(() => tilbake(r.url), 0);
      return { lukket: Promise.resolve('retur'), lukk: () => clearTimeout(id) };
    }
  }
  if (isCapacitor() && platform() === 'ios') {
    let lukket;
    const ferdig = new Promise(r => { lukket = r; });
    let feil = null;
    const svar = Utskrift.loggInn({ url, skjema: APP_SCHEME }).then(r => { if (r?.url) tilbake(r.url); lukket(r?.avbrutt ? 'avbrutt' : 'retur'); }, e => { feil = e; lukket('feil'); });
    // Feiler det med en gang (eldre app uten innloggingsvinduet), brukes nettleservinduet.
    const tidlig = await Promise.race([svar.then(() => feil), new Promise(r => setTimeout(() => r(null), 400))]);
    if (!tidlig) return { lukket: ferdig, lukk: () => Utskrift.lukkInnlogging().catch(() => {}) };
    console.warn('Innloggingsvinduet', tidlig);
  }
  if (isCapacitor()) {
    const { Browser } = await import('@capacitor/browser');
    let lukket;
    const ferdig = new Promise(r => { lukket = r; });
    const lytter = await Browser.addListener('browserFinished', () => lukket('avbrutt')).catch(() => null);
    await Browser.open({ url });
    return { lukket: ferdig, lukk: () => { lytter?.remove?.(); return closeBrowser(); } };
  }
  await openExternal(url);
  return { lukket: new Promise(() => {}), lukk: () => {} };
}

// ---------- Svaret fra innloggingen ----------
// Serveren gir bare tokenet til den som har både engangskoden og hemmeligheten (verifier) fra starten.
// Koden kommer tilbake slik: mobilappene via skjoldnotat://innlogget?state=…&kode=…, Mac-appen via en liten server på
// 127.0.0.1 (electron/main.cjs), og web-appen via siden /api/sso/ferdig i samme nettleser (BroadcastChannel eller opener).
const lyttere = new Set();
const AVBRUTT = () => Object.assign(new Error('Innloggingen ble avbrutt'), { avbrutt: true });
function tilbake(url) {
  try { const u = new URL(url); if (u.protocol === APP_SCHEME + ':') for (const f of lyttere) f({ ...Object.fromEntries(u.searchParams), _url: url }); } catch { /* ikke vår adresse */ }
}
function ventPaaKode(state, vindu) {
  return new Promise((ok, fail) => {
    const rydd = []; let ferdig = false;
    const slutt = (fn, x) => { if (ferdig) return; ferdig = true; rydd.forEach(f => { try { f(); } catch { /* ignorer */ } }); fn(x); };
    const motta = m => {
      if (!m || m.state !== state) return;
      if (m.kode) slutt(ok, m.kode);
      else if (m.avbrutt) slutt(fail, AVBRUTT());
      else slutt(fail, new Error(m.feil || 'Innloggingen feilet'));
    };
    lyttere.add(motta); rydd.push(() => lyttere.delete(motta));
    if (typeof BroadcastChannel !== 'undefined') { const k = new BroadcastChannel('skjold-notat-sso'); k.onmessage = e => motta(e.data); rydd.push(() => k.close()); }
    const melding = e => { if (e.origin === location.origin && e.data?.type === 'skjold-notat-sso') motta(e.data); };
    window.addEventListener('message', melding); rydd.push(() => window.removeEventListener('message', melding));
    const av = desktop()?.onSsoRetur?.(motta); if (av) rydd.push(av);
    const t = setTimeout(() => slutt(fail, new Error('Innloggingen tok for lang tid. Prøv igjen.')), 10 * 60000); rydd.push(() => clearTimeout(t));
    // Lukket brukeren vinduet? Svaret kan komme rett etter (Android lukker nettleservinduet når appen åpnes).
    vindu.lukket.then(h => { if (h === 'avbrutt' || h === 'feil') setTimeout(() => slutt(fail, AVBRUTT()), 2000); });
  });
}
const enhet = () => {
  if (platform() === 'android') return 'Android';
  const ua = navigator.userAgent || '';
  return /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' : 'iPhone';
};

// Innlogging (eller «Koble til Skjold-konto») i nettleseren. start: adressen på serveren, med state (og challenge for
// innlogging). Gir svaret fra /api/sso/token: { token, email } eller { linked: true }. Kaster ved feil og avbrudd.
export async function loggInnINettleser(base, { start, state, verifier }) {
  let ekstra = '';
  if (isCapacitor()) ekstra = '&app=1&enhet=' + encodeURIComponent(enhet());
  else if (desktop()) {
    if (!desktop().ssoRetur) throw new Error('Oppdater Skjold Notat for Mac for å logge inn med Skjold.');
    ekstra = '&retur=' + encodeURIComponent(await desktop().ssoRetur()) + '&enhet=Mac';
  }
  const vindu = await openLoginWindow(base + start + ekstra);
  try {
    const kode = await ventPaaKode(state, vindu);
    const r = await fetch(`${base}/api/sso/token`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state, kode, verifier }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Innloggingen feilet');
    return j;
  } finally { vindu.lukk(); }
}
// Ny hemmelighet og state for én innlogging (synkron, se pkce.js).
export function nyInnlogging() {
  const { verifier, challenge } = lagPkce();
  const state = Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(16).padStart(2, '0')).join('');
  return { state, verifier, challenge };
}

export async function closeBrowser() {
  if (!isCapacitor()) return;
  try { const { Browser } = await import('@capacitor/browser'); await Browser.close(); } catch { /* Android lukker selv når appen åpnes */ }
}

// ---------- Statuslinjen ----------
// Mørk tekst på lyst tema, lys tekst på mørkt. Android får også samme bakgrunn som appen.
export async function setStatusBar(light) {
  if (!isCapacitor()) return;
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({ style: light ? Style.Light : Style.Dark });
    if (platform() === 'android') await StatusBar.setBackgroundColor({ color: light ? '#ffffff' : '#191919' });
    // iPhone/iPad: appen tegnes helt opp under statuslinjen, så toppen får samme grå som resten.
    // Fargen er reserve hvis appen er eldre og ikke kan legge seg under.
    if (platform() === 'ios') {
      await StatusBar.setBackgroundColor({ color: light ? '#ffffff' : '#0b0b0c' }).catch(() => {});
      await StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
    }
  } catch { /* eldre app uten tillegget */ }
  // iPhone/iPad: samme farge bak appvisningen (synes bak tastaturet og i de runde hjørnene på det).
  // scripts/native-app.py setter en farge som følger systemet; denne retter den når temaet i appen er valgt for hånd.
  // Samme som --bg for iPhone/iPad i styles.css.
  if (platform() === 'ios') Utskrift.bakgrunn({ farge: light ? '#ffffff' : '#191919' }).catch(() => { /* eldre app */ });
}

// ---------- Utskrift og PDF på mobil ----------
export const Utskrift = registerPlugin('Utskrift');

// ---------- Tastaturet ----------
// Hvor mye av bunnen av vinduet tastaturet dekker (0 når det er skjult). Appvisningen krymper ikke for tastaturet
// på iPhone og iPad (src/tastatur.js). Brukes for menyer og verktøylinjen som skal ligge over tastaturet.
const zoom = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--zoom')) || 1;
const measure = () => {
  const vv = window.visualViewport, z = zoom();
  if (!vv) return { kb: 0, h: window.innerHeight / z };
  return { kb: Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) / z, h: vv.height / z };
};
export function useViewport() {
  const [v, setV] = useState(measure);
  useEffect(() => {
    const vv = window.visualViewport; if (!vv) return;
    const f = () => setV(o => { const n = measure(); return n.kb === o.kb && n.h === o.h ? o : n; });
    vv.addEventListener('resize', f); vv.addEventListener('scroll', f); window.addEventListener('resize', f);
    return () => { vv.removeEventListener('resize', f); vv.removeEventListener('scroll', f); window.removeEventListener('resize', f); };
  }, []);
  return v;
}
// Høyden som faktisk er synlig (uten tastaturet), for menyer som plasserer seg selv
export const visibleHeight = () => window.visualViewport ? window.visualViewport.height + window.visualViewport.offsetTop : window.innerHeight;

// Hvilken blokk som har markøren, og om tastaturet er i bruk (et tekstfelt har fokus)
export function useEditingFocus() {
  const [st, setSt] = useState({ blk: null, typing: false });
  useEffect(() => {
    const read = () => {
      const a = document.activeElement;
      const typing = !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) && a.type !== 'checkbox' && a.type !== 'range';
      const blk = typing && a.isContentEditable ? a.closest('.blk')?.dataset.bid || null : null;
      setSt(o => o.blk === blk && o.typing === typing ? o : { blk, typing });
    };
    let t; const later = () => { clearTimeout(t); t = setTimeout(read, 0); };
    document.addEventListener('focusin', later); document.addEventListener('focusout', later);
    return () => { document.removeEventListener('focusin', later); document.removeEventListener('focusout', later); clearTimeout(t); };
  }, []);
  return st;
}

// ---------- «Logg inn med Skjold» uten serveradresse ----------
// Åpner Skjold Cloud (finn-tjeneste, se finnTjeneste.mjs) i innloggingsvinduet og venter på skjoldnotat://finn?…
// med samme state. Gir hele adressen appen ble åpnet med. Kaster ved avbrudd (avbrutt: true) og tidsavbrudd.
export async function finnViaSkjold(url, state) {
  const vindu = await openLoginWindow(url);
  try {
    return await new Promise((ok, fail) => {
      const rydd = []; let ferdig = false;
      const slutt = (fn, x) => { if (ferdig) return; ferdig = true; rydd.forEach(f => { try { f(); } catch { /* ignorer */ } }); fn(x); };
      const motta = m => { if (m?.state === state && m._url) slutt(ok, m._url); };
      lyttere.add(motta); rydd.push(() => lyttere.delete(motta));
      const t = setTimeout(() => slutt(fail, new Error('Skjold Cloud svarte ikke. Prøv igjen.')), 10 * 60000); rydd.push(() => clearTimeout(t));
      vindu.lukket.then(h => { if (h === 'avbrutt' || h === 'feil') setTimeout(() => slutt(fail, AVBRUTT()), 2000); });
    });
  } finally { vindu.lukk(); }
}
