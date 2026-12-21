import { erLokal } from '../adressevalg.ts';

// Godta en kopiert nettside fra Lyrion, men behold bare lokal vert og port.
// Med full URL skal vi bruke samme port som nettleseren, også ved port 80.
export function lyrionAdresse(tekst: string): string | null {
  const verdi = tekst.trim();
  if (!verdi || /[\\\s]/.test(verdi)) return null;
  const full = /^https?:\/\//i.test(verdi);
  if (!full && /[/?#]/.test(verdi)) return null;
  try {
    const url = new URL(full ? verdi : 'http://' + verdi);
    const vert = url.hostname.replace(/^\[|\]$/g, '');
    if (url.username || url.password || !erLokal(vert) || vert === 'localhost' || vert.startsWith('127.') || url.port === '0') return null;
    if (!full && !/:\d+$/.test(verdi)) url.port = '9000';
    return url.origin;
  } catch { return null; }
}

// På samme maskin som Musikk kan Lyrion nås på standardporten uten UDP.
export function lokalLyrionVert(server: string) {
  const lokal = lyrionAdresse(server);
  if (!lokal) return null;
  const host = new URL(lokal).hostname.replace(/^\[|\]$/g, '');
  return { host, port: 9000 };
}
