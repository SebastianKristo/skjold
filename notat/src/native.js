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
  } catch { /* eldre app uten tillegget */ }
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
