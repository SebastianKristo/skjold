import { useEffect, useState } from 'react';
import { platform, setStatusBar } from './native.js';

// Innstillinger som gjelder denne enheten (ikke synkes): tema, kontrast, skriftstørrelse m.m.
const KEY = 'marg:prefs';
export const DEFAULT_PREFS = { theme: 'system', contrast: 'system', font: 'standard', fullWidth: false, enterNewBlock: true, sbHome: true, sbInbox: true, sbCal: true, sbEvents: true, sbWidth: 300, sbRecent: true, sbFav: true, sort: 'manual', notifyDesktop: false, mentions: true, reminders: true };
const read = () => { try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { ...DEFAULT_PREFS }; } };

export function usePrefs() {
  const [prefs, setPrefs] = useState(read);
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* privat modus */ }
    const r = document.documentElement;
    r.dataset.theme = prefs.theme;
    window.margDesktop?.setTheme?.(prefs.theme);   // Mac: vibrancy og systemmenyene følger temaet
    const hc = prefs.contrast === 'on' || (prefs.contrast === 'system' && window.matchMedia('(prefers-contrast: more)').matches);
    r.dataset.contrast = hc ? 'high' : 'normal';
    r.style.setProperty('--zoom', { small: .92, standard: 1, large: 1.1 }[prefs.font] || 1);
    // Fargen på statuslinjen (appene) og nettleserens verktøylinje følger temaet, også når systemet bytter
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const paint = () => {
      const light = prefs.theme === 'light' || (prefs.theme === 'system' && mq.matches);
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', light ? '#ffffff' : ['android', 'web'].includes(platform()) ? '#191919' : '#0b0b0c');
      setStatusBar(light);
    };
    paint();
    mq.addEventListener?.('change', paint);
    return () => mq.removeEventListener?.('change', paint);
  }, [prefs]);
  return [prefs, (k, v) => setPrefs(p => ({ ...p, [k]: v }))];
}
