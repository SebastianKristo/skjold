import { useEffect, useState } from 'preact/hooks';

/** Liten ruter: pathname + søk. navigate() legger til i historikken. */
export function navigate(to: string, replace = false) {
  if (to === location.pathname + location.search) return;
  if (replace) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  window.dispatchEvent(new Event('drive:rute'));
}

export function usePath(): string {
  const [p, setP] = useState(location.pathname + location.search);
  useEffect(() => {
    const on = () => setP(location.pathname + location.search);
    window.addEventListener('popstate', on);
    window.addEventListener('drive:rute', on);
    return () => {
      window.removeEventListener('popstate', on);
      window.removeEventListener('drive:rute', on);
    };
  }, []);
  return p;
}

export type Route =
  | { view: 'mappe'; id: string }
  | { view: 'delt' | 'nylige' | 'stjerne' | 'papirkurv' | 'innstillinger' }
  | { view: 'sok'; q: string };

export function parse(path: string): Route {
  const [p, s] = path.split('?');
  const seg = (p ?? '/').split('/').filter(Boolean);
  if (seg[0] === 'mappe' && seg[1]) return { view: 'mappe', id: decodeURIComponent(seg[1]) };
  if (seg[0] === 'sok') return { view: 'sok', q: new URLSearchParams(s ?? '').get('q') ?? '' };
  if (seg[0] === 'delt-med-meg') return { view: 'delt' };
  if (seg[0] === 'nylige') return { view: 'nylige' };
  if (seg[0] === 'stjernemerket') return { view: 'stjerne' };
  if (seg[0] === 'papirkurv') return { view: 'papirkurv' };
  if (seg[0] === 'innstillinger') return { view: 'innstillinger' };
  return { view: 'mappe', id: 'root' };
}

export const folderUrl = (id: string) => (id === 'root' ? '/' : `/mappe/${encodeURIComponent(id)}`);
