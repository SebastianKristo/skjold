// Appene: Capacitor (iPhone, iPad og Android) og Electron (Mac).
// Her ligger det som gjør at web-appen oppfører seg som en app: statuslinje, tastatur,
// tilbake-knappen på Android, lenker til nettleseren og retur etter «Logg inn med Skjold».
import { useEffect, useState } from 'react';
import { registerPlugin } from '@capacitor/core';
import { openExternal } from './api.js';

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
  externalLinks();
  if (!isCapacitor()) return;
  document.documentElement.dataset.app = platform();
  try {
    const [{ App }, { Keyboard }] = await Promise.all([import('@capacitor/app'), import('@capacitor/keyboard')]);
    App.addListener('backButton', () => { if (!backHandler?.()) App.minimizeApp(); });
    // skjoldnotat://… : brukeren kom tilbake fra innloggingen. Tokenet hentes av pollingen i Auth.jsx.
    App.addListener('appUrlOpen', () => closeBrowser());
    // iOS: Apples linje med piler og «Ferdig» over tastaturet erstattes av verktøylinjen i appen
    if (platform() === 'ios') Keyboard.setAccessoryBarVisible({ isVisible: false }).catch(() => {});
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
export async function openLoginWindow(url) {
  if (isCapacitor() && platform() === 'ios') {
    let lukket;
    const ferdig = new Promise(r => { lukket = r; });
    let feil = null;
    const svar = Utskrift.loggInn({ url, skjema: APP_SCHEME }).then(r => lukket(r?.avbrutt ? 'avbrutt' : 'retur'), e => { feil = e; lukket('feil'); });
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

// Venter på svaret fra serveren (/api/sso/poll) mens innloggingsvinduet er åpent.
// Gir JSON-svaret (status 200), eller kaster med feilen. Lukker brukeren vinduet uten å logge inn, kastes «avbrutt».
export async function waitForLogin(base, state, vindu) {
  let avbrutt = false;
  vindu.lukket.then(h => { if (h === 'avbrutt' || h === 'feil') avbrutt = true; });
  try {
    for (let i = 0; i < 200; i++) {
      await new Promise(r => setTimeout(r, i < 3 ? 600 : 1500));
      const r = await fetch(`${base}/api/sso/poll?state=${state}`).catch(() => null);
      if (r && r.status === 200) return await r.json();
      if (r && r.status !== 202) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'Innloggingen feilet'); }
      // Vinduet er lukket: spør én gang til (svaret kan ha kommet akkurat nå), så gi opp.
      if (avbrutt) {
        const s = await fetch(`${base}/api/sso/poll?state=${state}`).catch(() => null);
        if (s && s.status === 200) return await s.json();
        throw Object.assign(new Error('Innloggingen ble avbrutt'), { avbrutt: true });
      }
    }
    throw new Error('Innloggingen tok for lang tid. Prøv igjen.');
  } finally { vindu.lukk(); }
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
    if (platform() === 'android') await StatusBar.setBackgroundColor({ color: light ? '#ffffff' : '#0b0b0c' });
    // iPhone/iPad: appen tegnes helt opp under statuslinjen, så toppen får samme grå som resten.
    // Fargen er reserve hvis appen er eldre og ikke kan legge seg under.
    if (platform() === 'ios') {
      await StatusBar.setBackgroundColor({ color: light ? '#ffffff' : '#1f1f1f' }).catch(() => {});
      await StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
    }
  } catch { /* eldre app uten tillegget */ }
  // iPhone/iPad: samme farge bak appvisningen (synes bak tastaturet og i de runde hjørnene på det).
  // scripts/native-app.py setter en farge som følger systemet; denne retter den når temaet i appen er valgt for hånd.
  // Samme som --bg for iPhone/iPad i styles.css.
  if (platform() === 'ios') Utskrift.bakgrunn({ farge: light ? '#ffffff' : '#1f1f1f' }).catch(() => { /* eldre app */ });
}

// ---------- Utskrift og PDF på mobil ----------
export const Utskrift = registerPlugin('Utskrift');

// ---------- Tastaturet ----------
// Hvor mye av bunnen av vinduet tastaturet dekker (0 når det er skjult, eller når appvisningen
// allerede krymper for tastaturet). Brukes for menyer og verktøylinjen som skal ligge over tastaturet.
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
