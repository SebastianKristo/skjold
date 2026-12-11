// Backup fra telefonen: hvilke av bildene på telefonen har serveren fra før, uten at telefonen må regne sjekksummer?
//
// Telefonen sender id-en bildet har på telefonen (iOS: PHAsset-id, Android: MediaStore-id), filnavnet og når det ble
// tatt. Serveren svarer med id-ene den kjenner igjen:
//  1. Samme device_asset_id (lastet opp av Skjold Bilder, eller importert fra Immich, som bruker samme id).
//  2. Ellers samme filnavn og samme tidspunkt (innenfor TID_SLINGRING_MS). Det fanger bilder som kom inn fra Immich
//     før vi tok vare på id-en.
// Det serveren ikke kjenner igjen, sjekker telefonen som før (SHA-1 mot /api/assets/check).

export interface Etterspurt { id: string; name: string | null; taken: number | null }
export interface Rad { device_asset_id: string | null; original_name: string | null; taken_at: Date | string | null }

/** EXIF har hele sekunder, telefonen har millisekunder. */
export const TID_SLINGRING_MS = 1500;
export const MAKS_PER_KALL = 5000;

/** Les og rens det telefonen sendte. Ugyldige rader hoppes over. */
export function lesEtterspurt(input: unknown): Etterspurt[] {
  if (!Array.isArray(input)) return [];
  const ut: Etterspurt[] = [];
  for (const x of input.slice(0, MAKS_PER_KALL)) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    if (typeof o.id !== 'string' || !o.id || o.id.length > 500) continue;
    const name = typeof o.name === 'string' && o.name ? o.name.slice(0, 500) : null;
    const taken = typeof o.taken === 'number' && Number.isFinite(o.taken) ? o.taken : null;
    ut.push({ id: o.id, name, taken });
  }
  return ut;
}

const tid = (v: Date | string | null) => (v === null ? null : v instanceof Date ? v.getTime() : Date.parse(v));

/** Hvilke av de etterspurte id-ene finnes? Radene er serverens bilder med samme id eller samme filnavn. */
export function finnesFraFor(etterspurt: Etterspurt[], rader: Rad[]): string[] {
  const ider = new Set(rader.map((r) => r.device_asset_id).filter((x): x is string => Boolean(x)));
  const navn = new Map<string, number[]>();
  for (const r of rader) {
    const t = tid(r.taken_at);
    if (!r.original_name || t === null || !Number.isFinite(t)) continue;
    const k = r.original_name.toLowerCase();
    navn.set(k, [...(navn.get(k) ?? []), t]);
  }
  return etterspurt
    .filter((e) => {
      if (ider.has(e.id)) return true;
      if (!e.name || e.taken === null) return false;
      return (navn.get(e.name.toLowerCase()) ?? []).some((t) => Math.abs(t - e.taken!) <= TID_SLINGRING_MS);
    })
    .map((e) => e.id);
}
