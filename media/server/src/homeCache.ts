/**
 * Hurtigbuffer for Hjem (GET /api/home) per bruker. Hjem er den tyngste siden (mange Jellyfin-spørringer), og appene
 * henter den hver gang brukeren går tilbake dit. Fersk i 30 s; eldre (opptil 10 min) vises med en gang mens den lages
 * på nytt i bakgrunnen. Alt brukeren endrer (POST/PUT/PATCH/DELETE, også fremdrift under avspilling) gjør bufferen
 * gammel, så neste visning venter på ferske data – «Fortsett å se» er alltid riktig. Endringer fra en administrator
 * (metadata, bilder, skanning) gjør alle brukernes Hjem gamle.
 */
const FRESH_MS = 30_000;
const KEEP_MS = 10 * 60_000;

/** `gen` øker ved hver endring: en bygging som startet før endringen, regnes ikke som fersk. */
interface Entry<T> { at: number; stale: boolean; gen: number; value?: T; running?: Promise<T>; runningGen?: number }
const entries = new Map<string, Entry<unknown>>();

function build<T>(key: string, e: Entry<T>, make: () => Promise<T>): Promise<T> {
  if (e.running) return e.running;
  const gen = e.gen;
  const p = make()
    .then((v) => {
      if (entries.get(key) === e) {
        e.value = v;
        e.at = Date.now();
        e.stale = e.gen !== gen;
      }
      return v;
    })
    .finally(() => {
      if (e.running === p) e.running = undefined;
    });
  e.running = p;
  e.runningGen = gen;
  return p;
}

export async function cachedHome<T>(userId: string, make: () => Promise<T>): Promise<T> {
  let e = entries.get(userId) as Entry<T> | undefined;
  if (!e) {
    if (entries.size > 200) entries.clear();
    e = { at: 0, stale: true, gen: 0 };
    entries.set(userId, e);
  }
  const age = Date.now() - e.at;
  if (e.value !== undefined && !e.stale && age < KEEP_MS) {
    if (age > FRESH_MS) void build(userId, e, make).catch(() => undefined);
    return e.value;
  }
  // Gammel etter en endring: start på nytt også om en bygging med gamle data allerede går
  if (e.running && e.runningGen !== e.gen) e.running = undefined;
  return build(userId, e, make);
}

/** Brukeren (eller alle, `null`) har endret noe: neste visning av Hjem venter på ferske data. */
export function markHomeStale(userId: string | null) {
  if (userId === null) {
    for (const e of entries.values()) {
      e.stale = true;
      e.gen++;
    }
    return;
  }
  const e = entries.get(userId);
  if (e) {
    e.stale = true;
    e.gen++;
  }
}

/** Bare for testene. */
export function clearHomeCache() {
  entries.clear();
}
