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

/** Statusteksten for en ferdig nedlasting. Eldre servere sender ikke `library`: da står det som før. */
export function ferdigTekst(j: YubalJob): string {
  if (!j.library) return 'Ferdig · ligger i biblioteket';
  if (j.library.state === 'ready') {
    const n = j.library.tracks.length;
    return n > 1 ? `Ferdig · ${n} sanger i biblioteket` : 'Ferdig · ligger i biblioteket';
  }
  if (j.library.state === 'scanning') return 'Ferdig · venter på skanning';
  return 'Ferdig · finnes ikke i biblioteket';
}
