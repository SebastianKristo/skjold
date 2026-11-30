/** Felles sjekk av PATCH /api/items/:id for begge motorene (docs/API.md). */
import { badRequest } from './misc.js';

export const EDITABLE = ['title', 'sortTitle', 'originalTitle', 'year', 'overview', 'tagline', 'genres', 'tags', 'officialRating', 'studios', 'rating', 'premiereDate'];

/** ÅÅÅÅ-MM-DD (eller full ISO-tid) → ÅÅÅÅ-MM-DD; null for tom. Kaster 400 for ugyldige datoer. */
export function dateOnly(v: unknown): string | null {
  if (v == null || v === '') return null;
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
  const iso = m ? `${m[1]}-${m[2]}-${m[3]}` : '';
  if (!m || new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) !== iso) throw badRequest('Ugyldig dato');
  return iso;
}

const strings = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map((x) => String(x).trim()).filter(Boolean))] : []);

/** Bare kjente felt, ryddet og sjekket (400 ved ugyldige verdier). Ukjente nøkler (lock, unlock …) hoppes over. */
export function cleanPatch(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v0] of Object.entries(raw)) {
    if (!EDITABLE.includes(k)) continue;
    const v = typeof v0 === 'string' ? v0.trim() : v0;
    switch (k) {
      case 'title':
        if (!v) throw badRequest('Tittel kan ikke være tom');
        out[k] = String(v);
        break;
      case 'year': {
        if (v == null || v === '') {
          out[k] = null;
          break;
        }
        const y = Number(v);
        if (!Number.isInteger(y) || y < 1800 || y > 2200) throw badRequest('Ugyldig år');
        out[k] = y;
        break;
      }
      case 'rating': {
        if (v == null || v === '') {
          out[k] = null;
          break;
        }
        const r = Number(v);
        if (!Number.isFinite(r) || r < 0 || r > 10) throw badRequest('Vurderingen må være mellom 0 og 10');
        out[k] = Math.round(r * 10) / 10;
        break;
      }
      case 'premiereDate':
        out[k] = dateOnly(v);
        break;
      case 'genres':
      case 'studios':
      case 'tags':
        out[k] = strings(v);
        break;
      default:
        out[k] = v == null || v === '' ? null : String(v);
    }
  }
  return out;
}

/** `lock` / `unlock` i en PATCH: bare kjente felt. */
export const fieldList = (v: unknown) => (Array.isArray(v) ? v.map(String).filter((f) => EDITABLE.includes(f)) : []);
