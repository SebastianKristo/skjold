import type { Track, YubalJob } from './types';

// Nedlastinger (Yubal): hva som kan spilles, og hva raden skal si.
// Serveren slår opp ferdige nedlastinger i biblioteket (`library` på jobben, se yubalBibliotek.ts i serveren).

/** Sporene en ferdig nedlasting kan spille (tom når den ikke er funnet i biblioteket ennå). */
export function sporFor(j: YubalJob): Track[] {
  return j.status === 'completed' && j.library?.state === 'ready' ? j.library.tracks : [];
}

/** «Spill alle ferdige»: alle ferdige sanger og album i samme rekkefølge som køen, uten doble spor. */
export function alleFerdige(jobs: YubalJob[]): Track[] {
  const sett = new Set<string>();
  const ut: Track[] = [];
  for (const j of jobs) {
    for (const t of sporFor(j)) {
      if (sett.has(t.id)) continue;
      sett.add(t.id);
      ut.push(t);
    }
  }
  return ut;
}

/** Venter noen ferdige nedlastinger på at biblioteket skanner dem inn? Da spør siden på nytt etter en stund. */
export const venterPaSkanning = (jobs: YubalJob[]) => jobs.some((j) => j.status === 'completed' && j.library?.state === 'scanning');

export function kanPrøveIgjen(j: YubalJob, kø: YubalJob[]): boolean {
  if (j.status !== 'failed' || !j.url) return false;
  // Køen kommer med nyeste først. En eldre feil skal ikke gi en ny dobbeltbestilling.
  return kø.find(x => x.url === j.url)?.id === j.id;
}

/** Bare et bekreftet oppslag kan si at sporet ligger i biblioteket. */
export function ferdigTekst(j: YubalJob): string {
  const feil = j.download_stats?.failed;
  if (feil) return `Delvis fullført · ${feil} spor feilet`;
  if (!j.library) return 'Venter på biblioteket';
  if (j.library.state === 'ready') {
    const n = j.library.tracks.length;
    if (j.library.kind === 'playlist') return n === 1 ? 'Ferdig · spillelista har én sang' : `Ferdig · spillelista har ${n} sanger`;
    return n > 1 ? `Ferdig · ${n} sanger i biblioteket` : 'Ferdig · ligger i biblioteket';
  }
  if (j.library.state === 'scanning') return 'Ferdig · venter på skanning';
  return 'Ferdig · finnes ikke i biblioteket';
}

/** Ferdige nedlastinger som ikke finnes i biblioteket (lenge etter at Yubal ble ferdig). */
export const manglerIBiblioteket = (jobs: YubalJob[]) => jobs.filter((j) => j.status === 'completed' && j.library?.state === 'missing').length;

/** Hjelpeteksten når noe fortsatt ikke finnes etter en ny skanning. */
export const MAPPE_HJELP = 'Sjekk at Yubal lagrer i samme musikkmappe som Navidrome leser.';

/** Hva appen sier etter «Skann biblioteket på nytt». */
export function skanneTekst(state: 'startet' | 'venter' | 'feilet' | 'ingenting'): string {
  if (state === 'startet') return 'Navidrome skanner biblioteket. Sangene dukker opp her når de er funnet.';
  if (state === 'venter') return 'Navidrome skanner allerede. Vi skanner på nytt når den er ferdig.';
  if (state === 'feilet') return 'Fikk ikke startet skanningen. Sjekk at Navidrome er oppe.';
  return 'Ingen Navidrome-kilde å skanne. Legg den inn under Mediekilder.';
}
