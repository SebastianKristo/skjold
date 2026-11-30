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
  | { view: 'hjem' }
  | { view: 'mappe'; id: string }
  | { view: 'prosjekt'; id: string }
  | { view: 'etikett'; key: string }
  | { view: 'disk'; id: string; path: string }
  | { view: 'aktivitet' | 'prosjekter' | 'delt' | 'delt-av-meg' | 'nylige' | 'stjerne' | 'papirkurv' | 'lagring' | 'innstillinger' | 'admin' }
  | { view: 'sok'; q: string; type: string; source: string; after: number; label: string };

const SIMPLE: Record<string, Route['view']> = {
  aktivitet: 'aktivitet', prosjekter: 'prosjekter', 'delt-med-meg': 'delt', 'delt-av-meg': 'delt-av-meg', nylige: 'nylige',
  stjernemerket: 'stjerne', papirkurv: 'papirkurv', lagring: 'lagring', innstillinger: 'innstillinger', admin: 'admin',
};

export function parse(path: string): Route {
  const [p, s] = path.split('?');
  const seg = (p ?? '/').split('/').filter(Boolean);
  if (!seg.length) return { view: 'hjem' };
  if (seg[0] === 'min-drive') return { view: 'mappe', id: 'root' };
  if (seg[0] === 'mappe' && seg[1]) return { view: 'mappe', id: decodeURIComponent(seg[1]) };
  if (seg[0] === 'prosjekt' && seg[1]) return { view: 'prosjekt', id: decodeURIComponent(seg[1]) };
  if (seg[0] === 'etikett' && seg[1]) return { view: 'etikett', key: decodeURIComponent(seg[1]) };
  if (seg[0] === 'disk' && seg[1]) return { view: 'disk', id: decodeURIComponent(seg[1]), path: new URLSearchParams(s ?? '').get('sti') || '/' };
  if (seg[0] === 'sok') {
    const u = new URLSearchParams(s ?? '');
    return { view: 'sok', q: u.get('q') ?? '', type: u.get('type') ?? '', source: u.get('kilde') ?? '', after: Number(u.get('etter')) || 0, label: u.get('etikett') ?? '' };
  }
  const v = SIMPLE[seg[0]!];
  if (v) return { view: v } as Route;
  return { view: 'hjem' };
}

export const folderUrl = (id: string) => {
  // Mapper på en ekstern disk (`disk:<disk>:<sti>`) har egen side.
  const m = /^disk:([^:]+):(.*)$/.exec(id);
  if (m) return diskUrl(m[1]!, m[2] || '/');
  return id === 'root' ? '/min-drive' : `/mappe/${encodeURIComponent(id)}`;
};

export const diskUrl = (id: string, path = '/') => `/disk/${encodeURIComponent(id)}${path === '/' ? '' : `?sti=${encodeURIComponent(path)}`}`;

/** Lenke til et søk (med filtre). */
export function searchUrl(o: { q?: string; type?: string; source?: string; after?: number; label?: string }) {
  const u = new URLSearchParams();
  if (o.q) u.set('q', o.q);
  if (o.type) u.set('type', o.type);
  if (o.source) u.set('kilde', o.source);
  if (o.after) u.set('etter', String(o.after));
  if (o.label) u.set('etikett', o.label);
  return `/sok?${u.toString()}`;
}
