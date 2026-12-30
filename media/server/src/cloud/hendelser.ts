// Skjold Cloud: statussiden, varslingssenteret og oppdateringer (kontrakten i skjold/sky/README.md).
// Selve klienten er status.ts (lik i Media, Bilder og Drive). Her kobles den til Skjold Media:
// - hjerteslag hvert 2. minutt med disk (data, nedlastinger og bibliotekene) og siste kjente versjon;
// - varsler for hendelser som betyr noe for eieren: Jellyfin svarer ikke, transkoding eller nedlasting feilet,
//   opptak feilet, skanning feilet og disken er (nesten) full. Kommer fra «Varsler» i admin (admin/alerts.ts).
// Skjold Media kan ikke oppdatere seg selv (Docker-bildet hentes på serveren): kan_oppdatere er alltid false.
import { all, get, run } from '../db.js';
import { config, paths } from '../config.js';
import { getSettings } from '../settings.js';
import { onAlert, type AlertLevel, type AlertSource } from '../admin/alerts.js';
import { localUrls } from '../localAddress.js';
import { CloudStatus, type StatusLager, type Varsel } from './status.js';

let sisteVersjon: string | null = null;

/** Siste versjon fra GitHub-utgivelsene, når admin har sjekket (routes/adminExtra.ts). Ingen egne kall. */
export function settSisteVersjon(v: string) {
  const ren = v.trim().replace(/^v/i, '');
  sisteVersjon = /^[0-9A-Za-z.+_-]{1,40}$/.test(ren) ? ren : null;
}

/** Innstillinger som ikke er en del av Settings (settings-tabellen tåler andre nøkler). */
const lager: StatusLager = {
  hent: <T>(k: string) => {
    const r = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', k);
    try {
      return r ? (JSON.parse(r.value) as T) : undefined;
    } catch {
      return undefined;
    }
  },
  lagre: (k, v) => {
    run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, JSON.stringify(v));
  },
};

/** En lenke til en side i Skjold Media: Skjold-adressen, ellers adressen på hjemmenettet. */
export function mediaLenke(sti: string): string | undefined {
  const s = getSettings();
  const base = (s.remoteUrl?.trim() || localUrls()[0] || '').replace(/\/+$/, '');
  return /^https?:\/\//i.test(base) ? `${base}${sti}` : undefined;
}

function disker() {
  // paths.downloads følger innstillingen «downloadsDir» (admin/index.ts).
  const ut = [
    { navn: 'data', sti: config.dataDir },
    { navn: 'nedlastinger', sti: paths.downloads },
  ];
  try {
    for (const l of all<{ name: string; paths: string }>('SELECT name, paths FROM libraries')) {
      let liste: unknown;
      try {
        liste = JSON.parse(l.paths);
      } catch {
        liste = [];
      }
      for (const p of Array.isArray(liste) ? liste : []) if (typeof p === 'string' && p) ut.push({ navn: l.name, sti: p });
    }
  } catch {
    /* uten bibliotekene */
  }
  return ut;
}

export const cloudStatus = new CloudStatus({
  kobling: () => {
    const s = getSettings();
    if (!s.cloudServerId || !s.cloudServerSecret || !s.cloudUrl?.trim()) return null;
    return { url: s.cloudUrl.trim(), server_id: s.cloudServerId, server_secret: s.cloudServerSecret };
  },
  // Lastes når den trengs: pairing.ts drar inn OIDC-klienten, og hendelser.ts brukes også fra admin.
  felt: async () => (await import('./pairing.js')).serverBody(),
  disker,
  oppdatering: () => ({ ...(sisteVersjon ? { siste_versjon: sisteVersjon } : {}), kan_oppdatere: false, kan_rulle_tilbake: false }),
  lager,
  tjeneste: 'Skjold Media',
  diskLenke: () => mediaLenke('/settings'),
});

const kort = (s: string, n = 300) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Hvilke varsler i admin som også går til Skjold Cloud. null = bare i admin. */
export function varselFraAlert(level: AlertLevel, source: AlertSource, message: string, data?: Record<string, unknown>): Varsel | null {
  const lenke = mediaLenke('/settings');
  if (source === 'server' && data?.action === 'media-issue') {
    return { nivå: 'advarsel', tittel: 'Ny feilrapport i Media', tekst: 'Åpne Meldinger og samlinger for å lese rapporten.', lenke: mediaLenke('/settings/meldinger'), nokkel: 'media-issue' };
  }
  if (source === 'jellyfin' && message.startsWith('Medie-motoren:')) {
    return { nivå: 'kritisk', tittel: 'Jellyfin svarer ikke', tekst: kort(`Skjold Media: ${message.replace(/^Medie-motoren:\s*/, '')}`), lenke, nokkel: 'jellyfin' };
  }
  if (source === 'ffmpeg' && data?.action === 'download') {
    return { nivå: 'advarsel', tittel: 'En nedlasting feilet', tekst: kort(`Skjold Media: ${message}`), lenke, nokkel: 'nedlasting' };
  }
  if (source === 'ffmpeg' && level === 'error') {
    return { nivå: 'advarsel', tittel: 'Transkoding feilet', tekst: kort(`Skjold Media: ${message}`), lenke, nokkel: 'transkoding' };
  }
  if (source === 'dvr' && level === 'error') {
    return { nivå: 'advarsel', tittel: 'Et opptak feilet', tekst: kort(message), lenke, nokkel: 'opptak' };
  }
  if (source === 'scan' && level === 'error' && data?.taskId) {
    return { nivå: 'advarsel', tittel: 'Skanningen feilet', tekst: kort(`Skjold Media: ${message}`), lenke, nokkel: 'skanning' };
  }
  return null;
}

let startet = false;

/** Start hjerteslaget og varslene (index.ts). Gjør ingenting før serveren er koblet til Skjold Cloud. */
export function startCloudStatus() {
  if (startet) return;
  startet = true;
  onAlert((level, source, message, data) => {
    const v = varselFraAlert(level, source, message, data);
    if (v) void cloudStatus.varsel(v).catch(() => undefined);
  });
  cloudStatus.start();
}
