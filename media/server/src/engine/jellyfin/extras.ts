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

/** Ekstramateriale på personsiden: hvilken tittel det hører til og når det hadde premiere. */
export type PersonExtra = Extra & { premiereDate: string | null; parentId: string; parentTitle: string };

const extrasCache = new Map<string, { at: number; p: Promise<PersonExtra[]> }>();

/**
 * «Utvalgte videoer» på personsiden: trailere og ekstramateriale fra titlene personen er med i (de første `probe`
 * titlene, nyeste først). Svarene huskes i ti minutter per bruker og tittel, så siden er rask å åpne igjen.
 */
export async function extrasForItems(jfUserId: string, items: Dto[], probe = 8, limit = 12): Promise<PersonExtra[]> {
  const lists = await Promise.all(
    items.slice(0, probe).map((d) => {
      const key = `${jfUserId}:${d.Id}`;
      const hit = extrasCache.get(key);
      if (hit && Date.now() - hit.at < 600_000) return hit.p;
      const query = { userId: jfUserId, fields: 'PremiereDate,DateCreated' };
      const p = Promise.all([
        jf<unknown>('GET', `/Items/${d.Id}/LocalTrailers`, { query }).then(asList, () => [] as Dto[]),
        jf<unknown>('GET', `/Items/${d.Id}/SpecialFeatures`, { query }).then(asList, () => [] as Dto[]),
      ]).then(([trailers, features]) => {
        const raw = new Map<string, Dto>([...trailers, ...features].map((x) => [x.Id, x]));
        return extrasFrom(trailers, features).map((e) => {
          const x = raw.get(e.id);
          const date = x?.PremiereDate ?? d.PremiereDate ?? x?.DateCreated ?? null;
          return { ...e, premiereDate: date ? String(date).slice(0, 10) : null, parentId: d.Id as string, parentTitle: (d.Name as string) ?? '' };
        });
      });
      extrasCache.set(key, { at: Date.now(), p });
      if (extrasCache.size > 2000) extrasCache.clear();
      p.catch(() => extrasCache.delete(key));
      return p.catch(() => [] as PersonExtra[]);
    }),
  );
  return lists.flat().slice(0, limit);
}

export function registerExtras() {
  on('GET', '/api/items/:id/extras', async (req, _r, p) => {
    const id = p.id!;
    if (!/^[0-9a-f]{32}$/i.test(id.replace(/-/g, ''))) throw new HttpError(404, 'Ikke funnet');
    const userId = await jfUser(req.user.id);
    const query = { userId };
    // Elementet må finnes for brukeren (biblioteker / barnefilter) – ellers 404, ikke en tom liste. Sjekken går
    // samtidig med de to listene; feiler den, kastes svaret.
    const [, trailers, features] = await Promise.all([
      jf<Dto>('GET', `/Items/${id}`, { query: { userId, fields: 'ParentId' } }),
      jf<unknown>('GET', `/Items/${id}/LocalTrailers`, { query }).then(asList, () => [] as Dto[]),
      jf<unknown>('GET', `/Items/${id}/SpecialFeatures`, { query }).then(asList, () => [] as Dto[]),
    ]);
    return extrasFrom(trailers, features);
  });
}
