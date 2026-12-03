/**
 * Hvem vinner? (docs/PLEX-SYNK.md «Konflikter»). Ren funksjon – testes uten nett.
 *
 * Hver side sammenlignes med sin egen siste synkede tilstand (plex_state). Bare sider som faktisk endret seg teller,
 * så en verdi Skjold selv skrev til Plex (eller omvendt) aldri sendes tilbake (ingen ping-pong).
 *  - Ingen endring            → ingenting
 *  - Én side endret           → den siden vinner
 *  - Begge endret / første gang → nyeste tidsstempel vinner (Plex lastViewedAt mot Jellyfin LastPlayedDate)
 * Retningen («Bare fra Plex» / «Bare til Plex») kan stoppe skrivingen; da lagres ingenting, så endringen ligger klar
 * til retningen tillater den.
 */
import type { WatchState } from './store.js';

export type Direction = 'both' | 'from-plex' | 'to-plex';

/** Fremdrift innenfor 10 s regnes som lik (Plex og Jellyfin runder forskjellig). */
export const POS_TOLERANCE_MS = 10_000;

export function sameState(a: WatchState, b: WatchState) {
  return a.played === b.played && Math.abs(a.posMs - b.posMs) <= POS_TOLERANCE_MS;
}

export function changed(now: WatchState, snap: WatchState | null) {
  if (!snap) return true;
  return !sameState(now, snap) || now.count > snap.count;
}

/** «Sist sett» i Jellyfin regnes som lik Plex innenfor ett minutt. */
export const DATE_TOLERANCE_MS = 60_000;

export const empty = (s: WatchState) => !s.played && s.posMs <= POS_TOLERANCE_MS && s.count === 0;

export type Decision =
  | { action: 'none' }
  | { action: 'record' } // like – bare lagre tilstanden
  | { action: 'skip'; winner: 'plex' | 'skjold' } // retningen stopper det
  | { action: 'to-plex' | 'to-skjold'; target: WatchState; rewatch: boolean };

export function decide(o: {
  plex: WatchState;
  skjold: WatchState;
  plexSnap: WatchState | null;
  skjoldSnap: WatchState | null;
  direction: Direction;
}): Decision {
  const { plex, skjold, plexSnap, skjoldSnap } = o;
  const first = !plexSnap || !skjoldSnap;
  const pc = first ? true : changed(plex, plexSnap);
  const sc = first ? true : changed(skjold, skjoldSnap);
  if (!pc && !sc) return { action: 'none' };

  let winner: 'plex' | 'skjold';
  if (pc && !sc) winner = 'plex';
  else if (sc && !pc) winner = 'skjold';
  else {
    // Begge (eller første gang): en tom side har ingenting å si; ellers nyeste tidsstempel. Har en side endret seg uten
    // nytt tidsstempel (f.eks. «ikke sett» i Plex), regnes endringen som like gammel som forrige synk.
    if (first && empty(plex) !== empty(skjold)) winner = empty(plex) ? 'skjold' : 'plex';
    else {
      const pAt = plexSnap && plex.at <= plexSnap.at ? plexSnap.at : plex.at;
      const sAt = skjoldSnap && skjold.at <= skjoldSnap.at ? skjoldSnap.at : skjold.at;
      winner = pAt > sAt ? 'plex' : 'skjold';
    }
  }
  const w = winner === 'plex' ? plex : skjold;
  const l = winner === 'plex' ? skjold : plex;
  const wSnap = winner === 'plex' ? plexSnap : skjoldSnap;
  // Sett én gang til siden sist (begge var sett fra før): Plex får en ny avspilling, Jellyfin får antallet
  const rewatch = !first && w.played && l.played && !!wSnap && w.count > wSnap.count && w.count > l.count;
  const countBehind = winner === 'plex' && w.played && w.count > l.count; // Jellyfin kan få antallet direkte
  // Like (sett / fremdrift), men Jellyfin mangler «sist sett» eller har en eldre dato: Jellyfin kan få datoen direkte.
  // Uten den kommer serien aldri i «Neste episode» (Jellyfin krever LastPlayedDate) og havner sist i «Fortsett å se».
  const dateBehind = winner === 'plex' && !empty(w) && w.at > 0 && w.at - l.at > DATE_TOLERANCE_MS;
  if (sameState(w, l) && !rewatch && !countBehind && !dateBehind) return { action: 'record' };
  if (winner === 'plex' && o.direction === 'to-plex') return { action: 'skip', winner };
  if (winner === 'skjold' && o.direction === 'from-plex') return { action: 'skip', winner };
  return { action: winner === 'plex' ? 'to-skjold' : 'to-plex', target: w, rewatch };
}

/** Kort norsk beskrivelse av endringen til loggen («sett», «ikke sett», «fremdrift 12:30»). */
export function describe(target: WatchState, before: WatchState, rewatch: boolean): string {
  if (rewatch) return 'sett igjen';
  if (sameState(target, before) && target.count === before.count && target.at !== before.at) return 'sist sett';
  if (target.played && !before.played) return 'sett';
  if (target.played) return 'sett';
  if (target.posMs > POS_TOLERANCE_MS) {
    const s = Math.floor(target.posMs / 1000);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return `fremdrift ${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(r).padStart(2, '0')}`;
  }
  return 'ikke sett';
}
