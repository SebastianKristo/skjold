// Skjold-tjenestene (rutenettknappen øverst til høyre i Skjold Kalender og Skjold Huske): GET /api/apps?her=kalender|huske|lab
//   → { cloud_url, apps: [{ id, name, description, color, url|null, her? }] }, samme form som de andre Skjold-tjenestene
//   (glimt/src/appvelger.js, drive/server/src/appvelger.ts). Panelet tegnes av public/js/kalender-topp.js.
//
// - Lab, Kalender og Huske ligger alltid på denne serveren: Lab er «/», Kalender er «/kalender/», Huske er «/huske/».
//   Finnes Skjold Huske som egen tjeneste (kind skjold-huske, huske/ i repoet), går Huske-flisen dit i stedet.
// - De andre tjenestene får adressen fra Skjold Cloud: GET {cloud}/api/cloud/servers/<lab-id>/naboer (som serveren selv,
//   Basic server_id:server_secret). Den offentlige adressen går foran den første lokale. Uten adresse blir flisen nedtonet.
// - Cloud går til {cloud}/konto/?side=cloud og Konto til {cloud}/konto/. Kontor åpnes gjennom Drive ({drive}/kontor/ny).
// - Ikke koblet til Skjold Cloud: bare Lab og Kalender har adresse, og cloud_url er null.
// Bare for innloggede brukere. Hemmeligheten sendes aldri hit; naboene huskes i 5 minutter (1 minutt når Cloud ikke svarte).
import { Hono } from 'hono';
import { sessionUser } from '../auth/session.js';
import { cloudUrl, erKoblet, kallSomServer } from './kobling.js';
import { KALENDER_STI, KALENDER_LAB_STI } from './adresser.js';

export const SKJOLD_TJENESTER = [
  { id: 'musikk', name: 'Musikk', description: 'Biblioteket og podkastene', color: '#d9a441', kind: 'skjold-musikk' },
  { id: 'media', name: 'Media', description: 'Filmer og serier', color: '#b04a9a', kind: 'skjold-media' },
  { id: 'bilder', name: 'Bilder', description: 'Bilder og video', color: '#e0705a', kind: 'skjold-bilder' },
  { id: 'drive', name: 'Drive', description: 'Filene dine', color: '#e0705a', kind: 'skjold-drive' },
  { id: 'kontor', name: 'Kontor', description: 'Dokument, regneark og presentasjon', color: '#5b8cff', kind: 'skjold-kontor' },
  { id: 'skriv', name: 'Skriv', description: 'Rapporter i LaTeX', color: '#7a8cff', kind: 'skjold-skriv' },
  { id: 'notat', name: 'Notat', description: 'Notater og databaser', color: '#5fb3a1', kind: 'skjold-notat' },
  { id: 'glimt', name: 'Glimt', description: 'KI-chat med dine egne modeller', color: '#e3b04b', kind: 'skjold-glimt' },
  { id: 'torden', name: 'Torden', description: 'Været for stedene dine', color: '#7aa7e0', kind: 'skjold-torden' },
  { id: 'stack', name: 'Stack', description: 'Dashbordet for homelabben', color: '#e8c46a', kind: 'skjold-stack' },
  { id: 'backup', name: 'Backup', description: 'Versjonerte backuper', color: '#2f9e6e', kind: 'skjold-backup' },
  { id: 'lab', name: 'Lab', description: 'Homelaben din', color: '#7fb069', kind: 'skjold-lab' },
  { id: 'kalender', name: 'Kalender', description: 'Avtalene dine', color: '#e0705a', kind: 'skjold-kalender' },
  { id: 'huske', name: 'Huske', description: 'Påminnelser og huskelister', color: '#d9a441', kind: 'skjold-huske' },
  { id: 'cloud', name: 'Cloud', description: 'Serverne og Skjold-adressene', color: '#f0c46a' },
  { id: 'konto', name: 'Konto', description: 'Skjold-kontoen din', color: '#8b8b86' },
];
const LOKALE = { lab: '/', kalender: KALENDER_STI, huske: '/huske/' };

const trim = (s) => (typeof s === 'string' ? s.trim().replace(/\/+$/, '') : '');
const gyldig = (s) => /^https?:\/\/[^\s/?#]+/i.test(s);
/** Adressen til en nabo: den offentlige (remote), ellers den første lokale, ellers null. */
function naboAdresse(n) {
  const u = n?.urls ?? {};
  if (gyldig(trim(u.remote))) return trim(u.remote);
  for (const l of u.local ?? []) if (gyldig(trim(l))) return trim(l);
  return null;
}
function adresseFor(naboer, kind) {
  const like = naboer.filter((n) => n && n.kind === kind);
  const medRemote = like.find((n) => gyldig(trim(n.urls?.remote)));
  for (const n of medRemote ? [medRemote, ...like] : like) { const a = naboAdresse(n); if (a) return a; }
  return null;
}

/** Lager lista. Ren funksjon (testene). her: 'kalender', 'huske' eller 'lab'. cloud: Cloud-adressen når serveren er koblet, ellers null. */
export function byggTjenester(her, cloud, naboer = []) {
  const c = cloud ? trim(cloud) : null;
  const adresse = (a) => {
    if (a.id === 'huske') { const h = adresseFor(naboer, 'skjold-huske'); if (h) return `${h}/huske/`; }
    if (her === 'lab' && a.id === 'kalender') return KALENDER_LAB_STI;
    if (LOKALE[a.id]) return LOKALE[a.id];
    if (a.id === 'cloud') return c ? `${c}/konto/?side=cloud` : null;
    if (a.id === 'konto') return c ? `${c}/konto/` : null;
    if (a.id === 'kontor') { const d = adresseFor(naboer, 'skjold-drive'); return d ? `${d}/kontor/ny` : null; }
    return a.kind ? adresseFor(naboer, a.kind) : null;
  };
  return { cloud_url: c, apps: SKJOLD_TJENESTER.map(({ kind, ...a }) => ({ ...a, url: adresse({ ...a, kind }), ...(a.id === her ? { her: true } : {}) })) };
}

let buffer = null;
const TTL = 5 * 60_000;
/** Tester: glem naboene. */
export const _tomTjenester = () => { buffer = null; };
async function naboer() {
  if (buffer && Date.now() - buffer.at < (buffer.ok ? TTL : 60_000)) return buffer.liste;
  let liste = [], ok = false;
  try {
    const r = await kallSomServer('lab', 'GET', '/naboer');
    if (r && r.status === 200) {
      const d = r.data;
      liste = (Array.isArray(d) ? d : Array.isArray(d?.servers) ? d.servers : []).filter((n) => n && typeof n === 'object');
      ok = true;
    }
  } catch { /* Skjold Cloud svarer ikke: flisene uten adresse blir nedtonet */ }
  buffer = { at: Date.now(), liste, ok };
  return liste;
}

export const tjenesterApi = new Hono();
tjenesterApi.get('/', async (c) => {
  if (!sessionUser(c)) return c.json({ error: 'unauthorized' }, 401);
  const her = ['lab', 'huske'].includes(c.req.query('her')) ? c.req.query('her') : 'kalender';
  const koblet = erKoblet('lab');
  c.header('Cache-Control', 'no-store');
  return c.json(byggTjenester(her, koblet ? cloudUrl() : null, koblet ? await naboer() : []));
});
