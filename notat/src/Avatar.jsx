import React, { useEffect, useState } from 'react';
import { api, fileUrl, loggedIn } from './api.js';

// Skjold-ringen rundt profilbilder: fem buer på 72° med 7° åpning, første bue sentrert øverst.
// Ytre padding = ring + luft (border-box). Luften tegnes som box-shadow i bakgrunnsfargen innenfor ringen,
// så ringen blir synlig max(2, round(px/18)) tykk.
// Brukes overalt der Notat viser en person: egen avatar, medlemmer, delte sider, kommentarer og innboks.
// Ringen vises bare med ring={true}: for deg selv når økten er startet med «Logg inn med Skjold» (me.ring fra /api/me),
// og for andre i lister når de har Skjold-konto. Lokale kontoer får et vanlig rundt bilde eller forbokstaver.
export const SKJOLD_RING = 'conic-gradient(from -36deg, transparent 0deg 3.5deg, #f0c46a 3.5deg 68.5deg, transparent 68.5deg 75.5deg, #e0705a 75.5deg 140.5deg, transparent 140.5deg 147.5deg, #b04a9a 147.5deg 212.5deg, transparent 212.5deg 219.5deg, #7a8cff 219.5deg 284.5deg, transparent 284.5deg 291.5deg, #5fb3a1 291.5deg 356.5deg, transparent 356.5deg 360deg)';
export const ringWidth = px => Math.max(2, Math.round(px / 18));
export const ringGap = px => Math.max(1.5, Math.round(px / 28));

const FALLBACK = ['#80590f', '#9a4b3c', '#7a3a6e', '#4a5aa8', '#3f7d70'];
const colorFor = s => { let h = 0; for (const c of String(s || '')) h = (h * 31 + c.charCodeAt(0)) | 0; return FALLBACK[Math.abs(h) % FALLBACK.length]; };
const initialOf = s => (String(s || '?').trim()[0] || '?').toUpperCase();

export function Avatar({ src, name, email, size = 32, bg = 'var(--bg)', color, title, style, ring = false }) {
  const [broken, setBroken] = useState(false);
  const url = src ? fileUrl(src) : '';
  useEffect(() => setBroken(false), [url]);   // ny adresse (også ny filnøkkel): prøv igjen
  const label = name || email || '';
  const img = url && !broken ? url : '';
  return <span title={title ?? label} style={{ width: size, height: size, flex: 'none', boxSizing: 'border-box', borderRadius: '50%', padding: ring ? ringWidth(size) + ringGap(size) : 0, background: ring ? SKJOLD_RING : 'none', display: 'inline-block', ...style }}>
    <span style={{ width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden', boxShadow: ring ? `0 0 0 ${ringGap(size)}px ${bg}` : 'none', display: 'grid', placeItems: 'center', background: img ? bg : color || colorFor(email || name), color: '#fff', fontWeight: 600, fontSize: Math.round(size * .42), lineHeight: 1 }}>
      {img ? <img src={img} alt="" onError={() => setBroken(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : initialOf(label)}
    </span>
  </span>;
}

// Navn og profilbilder for personene på serveren (fra /api/users). Hentes én gang og deles.
let cache = null, listeners = new Set();
export function loadPeople(force) {
  if (!loggedIn()) { cache = null; return Promise.resolve({}); }
  if (!cache || force) cache = api('/api/users').then(list => Object.fromEntries(list.map(u => [u.email.toLowerCase(), u]))).catch(() => ({}));
  const hentet = cache;
  hentet.then(m => { if (hentet === cache) listeners.forEach(f => f(m)); });
  return cache;
}
export function usePeople() {
  const [people, setPeople] = useState({});
  useEffect(() => { listeners.add(setPeople); loadPeople().then(setPeople); return () => listeners.delete(setPeople); }, []);
  return people;
}
// Avatar for en e-post, med bilde og navn fra personlisten hvis det finnes. Ring når personen har Skjold-konto.
export function PersonAvatar({ email, name, src, ring, ...rest }) {
  const p = usePeople()[String(email || '').toLowerCase()] || {};
  return <Avatar email={email} name={name || p.name} src={src || p.picture} ring={ring ?? !!p.skjold} {...rest} />;
}

// Den som er logget inn (fra /api/me): navn, bilde, rolle, skjold, skjold_session og ring. Hentes på nytt ved ny innlogging.
let meCache = null; const meListeners = new Set();
export function loadMe(force) {
  if (!loggedIn()) { meCache = Promise.resolve({}); meCache.then(m => meListeners.forEach(f => f(m))); return meCache; }
  if (!meCache || force) meCache = api('/api/me').catch(() => ({}));
  const hentet = meCache;
  hentet.then(m => { if (hentet === meCache) meListeners.forEach(f => f(m)); });
  return meCache;
}
export function useMe() {
  const [me, setMe] = useState({});
  useEffect(() => { meListeners.add(setMe); loadMe().then(setMe); return () => meListeners.delete(setMe); }, []);
  return me;
}
// Din egen avatar. Ringen vises bare i en Skjold-økt.
export function MyAvatar({ email, ...rest }) {
  const me = useMe();
  return <Avatar email={me.email || email} name={me.name} src={me.picture} ring={!!me.ring} {...rest} />;
}
