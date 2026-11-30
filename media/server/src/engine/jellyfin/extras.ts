/** GET /api/items/:id/extras fra Jellyfin: lokale trailere (LocalTrailers) og ekstramateriale (SpecialFeatures). */
import { on } from '../router.js';
import { jf, seconds } from './client.js';
import { jfUser } from './users.js';
import { imageRefs, type Dto } from './map.js';
import { kindFromJellyfin, sortExtras, type Extra } from '../../extras.js';
import { HttpError } from '../../util/misc.js';

const asList = (r: unknown): Dto[] => (Array.isArray(r) ? r : Array.isArray((r as Dto)?.Items) ? (r as Dto).Items : []);

/** Jellyfin-elementer → `Extra[]` (temasanger, temavideoer og «Sample» tas ut). */
export function extrasFrom(trailers: Dto[], features: Dto[]): Extra[] {
  const seen = new Set<string>();
  const out: Extra[] = [];
  const all: Dto[] = [...trailers.map((t): Dto => ({ ...t, ExtraType: t.ExtraType ?? 'Trailer' })), ...features];
  for (const d of all) {
    if (!d?.Id || seen.has(d.Id)) continue;
    const kind = kindFromJellyfin(d.ExtraType, d.Type);
    if (!kind) continue;
    seen.add(d.Id);
    // Ekstramateriale har som regel bare et Primary-bilde (et bilde fra videoen)
    const refs = imageRefs(d);
    const thumbUrl = refs.poster?.id === d.Id ? `/api/images/items/${d.Id}/poster` : refs.thumb ? `/api/images/items/${d.Id}/thumb` : null;
    out.push({ id: d.Id, title: d.Name || 'Ekstra', kind, runtime: d.RunTimeTicks ? Math.round(seconds(d.RunTimeTicks)) : null, thumbUrl });
  }
  return sortExtras(out);
}

export function registerExtras() {
  on('GET', '/api/items/:id/extras', async (req, _r, p) => {
    const id = p.id!;
    if (!/^[0-9a-f]{32}$/i.test(id.replace(/-/g, ''))) throw new HttpError(404, 'Ikke funnet');
    const userId = await jfUser(req.user.id);
    const query = { userId };
    // Elementet må finnes for brukeren (biblioteker / barnefilter) – ellers 404, ikke en tom liste
    await jf<Dto>('GET', `/Items/${id}`, { query: { userId, fields: 'ParentId' } });
    const [trailers, features] = await Promise.all([
      jf<unknown>('GET', `/Items/${id}/LocalTrailers`, { query }).then(asList, () => [] as Dto[]),
      jf<unknown>('GET', `/Items/${id}/SpecialFeatures`, { query }).then(asList, () => [] as Dto[]),
    ]);
    return extrasFrom(trailers, features);
  });
}
