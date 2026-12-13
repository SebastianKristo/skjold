'use strict';
/**
 * Appvelgeren («Skjold-tjenestene», rutenettknappen øverst til høyre): listen over Skjold-tjenestene, med lenker rett
 * til hver tjeneste. GET /api/apps → { cloud_url, apps: [{ id, name, description, color, url|null, her? }] }.
 *
 * Lenkene kommer fra Skjold Cloud: GET {cloud}/api/cloud/servers/<id>/naboer (Basic server_id:server_secret) gir de
 * andre serverne på samme konto, med { server_id, kind, navn, urls: { remote, local[], tailscale? } }.
 *
 * - En tjeneste får den offentlige adressen (urls.remote), ellers den første lokale adressen, ellers null (nedtonet).
 * - Cloud går til {cloud}/konto/?side=cloud, Konto til {cloud}/konto/.
 * - Kontor åpnes i Drive: {drive}/kontor/ny.
 * - Kalender: Skjold Kalender (skjold-kalender), ellers {lab}/kalender/ på Lab-serveren (når Kalender ikke er meldt for seg).
 * - Huske: Skjold Huske (skjold-huske), ellers {lab}/huske/ på Lab-serveren.
 * - Tjenesten man står i, har her: true og url «/».
 *
 * JavaScript-utgaven av drive/server/src/appvelger.ts. Den samme fila ligger i Backup og Stack (CommonJS) og i Notat og Skriv (ESM). Hold dem like.
 */

const SKJOLD_APPER = [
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

const trim = s => (typeof s === 'string' ? s.trim().replace(/\/+$/, '') : '');
const gyldig = s => /^https?:\/\/[^\s/?#]+/i.test(s);

/** Adressen til en nabo: den offentlige (remote), ellers den første lokale, ellers null. */
function naboAdresse(n) {
  const u = (n && n.urls) || {};
  const r = trim(u.remote);
  if (gyldig(r)) return r;
  for (const l of u.local || []) { const t = trim(l); if (gyldig(t)) return t }
  return null;
}

/** Den beste adressen for en type: en nabo med offentlig adresse går foran en med bare lokal adresse. */
function adresseFor(naboer, kind) {
  const like = naboer.filter(n => n && n.kind === kind);
  const medRemote = like.find(n => gyldig(trim(n.urls && n.urls.remote)));
  for (const n of medRemote ? [medRemote, ...like] : like) { const a = naboAdresse(n); if (a) return a }
  return null;
}

/** Lager listen ut fra naboene. Ren funksjon (brukes av testene). */
function byggListe(her, cloudUrl, naboer, overstyr = {}) {
  const cloud = cloudUrl ? trim(cloudUrl) : null;
  const adresse = a => {
    if (a.id === her) return '/';
    const o = trim(overstyr[a.id]);
    if (o) return o;
    if (a.id === 'cloud') return cloud ? cloud + '/konto/?side=cloud' : null;
    if (a.id === 'konto') return cloud ? cloud + '/konto/' : null;
    if (a.id === 'kontor') {
      // Kontor åpnes gjennom Drive (startvinduet for Dokument, Regneark og Presentasjon).
      const drive = her === 'drive' ? '' : adresseFor(naboer, 'skjold-drive');
      return drive === null ? null : drive + '/kontor/ny';
    }
    if (a.id === 'kalender') {
      // Skjold Kalender melder seg som egen server med /kalender/ i adressen. Er den slått av, ligger Kalender
      // fortsatt på Lab-serveren.
      const kalender = adresseFor(naboer, 'skjold-kalender');
      if (kalender) return kalender;
      const lab = adresseFor(naboer, 'skjold-lab');
      return lab === null ? null : lab + '/kalender/';
    }
    if (a.id === 'huske') {
      // Skjold Huske ligger på Lab-serveren (/huske/), med mindre den melder seg som egen server.
      const huske = adresseFor(naboer, 'skjold-huske');
      if (huske) return huske;
      const lab = adresseFor(naboer, 'skjold-lab');
      return lab === null ? null : lab + '/huske/';
    }
    return a.kind ? adresseFor(naboer, a.kind) : null;
  };
  return { cloud_url: cloud, apps: SKJOLD_APPER.map(a => ({ ...a, url: adresse(a), ...(a.id === her ? { her: true } : {}) })) };
}

/**
 * Appvelgeren for én server. Valg:
 * - her: tjenesten denne serveren er ('backup', 'stack', 'notat', 'glimt' …)
 * - kobling(): { url, server_id, server_secret } eller null (henter naboene selv), eller
 * - naboer() og cloudUrl(): serverens egen henting av naboene (f.eks. cloud.naboer('') i Backup)
 * - fetch, ttlMs (standard 5 minutter; 1 minutt når Skjold Cloud ikke svarte), overstyr()
 */
function lagAppvelger(valg) {
  const ttl = valg.ttlMs || 5 * 60000;
  let buffer = null;
  async function hent(k) {
    const base = trim(k.url);
    const r = await (valg.fetch || fetch)(base + '/api/cloud/servers/' + encodeURIComponent(k.server_id) + '/naboer', {
      headers: { authorization: 'Basic ' + Buffer.from(k.server_id + ':' + k.server_secret).toString('base64'), accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    return (Array.isArray(j) ? j : Array.isArray(j && j.servers) ? j.servers : []).filter(n => n && typeof n === 'object' && n.server_id !== k.server_id);
  }
  async function naboer(nøkkel, henter) {
    if (buffer && buffer.nøkkel === nøkkel && Date.now() - buffer.at < (buffer.ok ? ttl : Math.min(ttl, 60000))) return buffer.naboer;
    let liste = [], ok = false;
    try { liste = (await henter()) || []; ok = true } catch (e) { /* Skjold Cloud svarer ikke: flisene uten adresse blir nedtonet */ }
    buffer = { at: Date.now(), nøkkel, naboer: liste, ok };
    return liste;
  }
  return {
    async liste() {
      const overstyr = (valg.overstyr && valg.overstyr()) || {};
      if (valg.naboer) {
        const cloud = (valg.cloudUrl && valg.cloudUrl()) || null;
        return byggListe(valg.her, cloud, cloud ? await naboer(cloud, valg.naboer) : [], overstyr);
      }
      const k = valg.kobling ? await valg.kobling() : null;
      const koblet = k && k.url && k.server_id && k.server_secret ? k : null;
      return byggListe(valg.her, koblet ? koblet.url : null, koblet ? await naboer(trim(koblet.url) + ' ' + koblet.server_id, () => hent(koblet)) : [], overstyr);
    },
    tøm() { buffer = null },
  };
}

module.exports = { SKJOLD_APPER, naboAdresse, adresseFor, byggListe, lagAppvelger };
