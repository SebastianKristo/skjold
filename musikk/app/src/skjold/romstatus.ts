import type { EnhetStatus } from './logikk';

// /api/ws sender {type: 'state', status: ...}. /api/transport og /api/volume
// svarer med samme status direkte. Ikke tolk en kvittering som stopp eller null volum.
export function statusmelding(data: unknown) {
  if (!data || typeof data !== 'object') return;
  const s = 'type' in data && data.type === 'state' && 'status' in data ? data.status : data;
  if (!s || typeof s !== 'object' || !('playing' in s) || !('volume' in s || 'eff_volume' in s)) return;
  return s;
}

// Posisjonen endres flere ganger per sekund, men vises ikke i romlisten.
export function sammeKort(a: EnhetStatus | undefined, b: EnhetStatus) {
  return a && a.id === b.id && a.spiller === b.spiller && a.volum === b.volum && a.demp === b.demp &&
    a.pa === b.pa && a.kilde === b.kilde && a.tittel === b.tittel && a.artist === b.artist &&
    a.omslag === b.omslag && a.navn === b.navn && a.lyrionServer === b.lyrionServer && a.lyrionSpiller === b.lyrionSpiller;
}

export function romstrom(hent: () => Promise<EnhetStatus>, vis: (s: EnhetStatus) => void) {
  let versjon = 0, stoppet = false, henter = false;
  function motta(s: EnhetStatus) {
    if (stoppet) return;
    versjon++;
    vis(s);
  }
  async function les() {
    if (stoppet || henter) return;
    const start = versjon;
    henter = true;
    try {
      const s = await hent();
      if (start === versjon) motta(s);
    } catch { /* Enhetslisten avgjør om rommet er frakoblet. */ }
    finally { henter = false; }
  }
  return { motta, les, stopp: () => { stoppet = true; } };
}
