/**
 * Metadata-redigering («Rediger …») med Jellyfin som motor: hvilke felt som kan endres, låser, og bilder
 * (kandidater fra metadata-kildene, valg, opplasting og adresse). Se «Fixing wrong matches / editing metadata» i docs/API.md.
 */
import { badRequest, notFound } from '../../util/misc.js';
import { fetchRemoteImage, parseImageUrl, remoteThumbUrl, smallerVariant, sniffImageType, REMOTE_IMAGE_MAX_BYTES } from '../../util/remoteImage.js';
import { on } from '../router.js';
import { jf } from './client.js';
import { DETAIL_FIELDS, forgetRefs, imageRefs, type Dto } from './map.js';
import { forgetItem, getDto, itemById } from './items.js';
import { currentValue, lockedFieldsOf } from './browse.js';

export type EditKind = 'poster' | 'backdrop' | 'logo' | 'thumb';
type JfImageType = 'Primary' | 'Backdrop' | 'Logo' | 'Thumb';

/** Bildetypene som kan byttes per elementtype, og hva de heter i Jellyfin. Episoder: stillbildet er Primary. */
export function imageKindsFor(type: string): Partial<Record<EditKind, JfImageType>> {
  if (type === 'Movie' || type === 'Series') return { poster: 'Primary', backdrop: 'Backdrop', logo: 'Logo' };
  if (type === 'Season') return { poster: 'Primary' };
  if (type === 'Episode') return { thumb: 'Primary' };
  return {};
}

/** Feltene redigeringen viser per elementtype (Jellyfin-motoren). */
export function fieldsFor(type: string): string[] {
  if (type === 'Movie' || type === 'Series') {
    return ['title', 'sortTitle', 'originalTitle', 'premiereDate', 'year', 'officialRating', 'rating', 'studios', 'tagline', 'overview', 'genres', 'tags'];
  }
  if (type === 'Season') return ['title', 'sortTitle', 'overview'];
  if (type === 'Episode') return ['title', 'premiereDate', 'year', 'overview'];
  return [];
}

let ratingCache: { at: number; p: Promise<string[]> } | null = null;
function ratingOptions(): Promise<string[]> {
  if (ratingCache && Date.now() - ratingCache.at < 3600_000) return ratingCache.p;
  const p = jf<Dto[]>('GET', '/Localization/ParentalRatings')
    .then((r) => [...new Set((r ?? []).map((x) => String(x.Name ?? '')).filter(Boolean))])
    .catch(() => [] as string[]);
  ratingCache = { at: Date.now(), p };
  return p;
}

/** Kandidater vi har vist for et element – valg av en av dem lastes ned av Jellyfin selv. */
const shown = new Map<string, { at: number; urls: Set<string> }>();
const shownKey = (id: string, kind: string) => `${id}:${kind}`;

async function target(userId: string, id: string, kind: string) {
  const d = await getDto(userId, id, { fresh: true });
  const type = imageKindsFor(d.Type)[kind as EditKind];
  if (!type) throw notFound('Denne bildetypen kan ikke endres for dette elementet');
  return { d, type };
}

/** Etter et bildebytte: tøm hurtigbuffere og returner en ny adresse (med versjon, så nettleseren ikke viser det gamle). */
async function changed(id: string, kind: EditKind) {
  forgetItem(id);
  forgetRefs(id);
  const fresh = await itemById(id, 'ParentId').catch(() => null);
  const ref = fresh ? imageRefs(fresh)[kind] : null;
  return { kind, url: ref ? `/api/images/items/${id}/${kind}?v=${encodeURIComponent(ref.tag)}` : null };
}

/** Jellyfin legger nye bakgrunner sist – flytt den nye fremst så den blir hovedbakgrunnen. */
async function backdropFirst(id: string) {
  const d = await itemById(id, 'ParentId');
  const n = d?.BackdropImageTags?.length ?? 0;
  if (n > 1) await jf('POST', `/Items/${id}/Images/Backdrop/${n - 1}/Index`, { query: { newIndex: 0 } });
}

async function upload(d: Dto, type: JfImageType, bytes: Buffer, contentType: string) {
  await jf('POST', `/Items/${d.Id}/Images/${type}`, { body: bytes.toString('base64'), headers: { 'Content-Type': contentType }, timeoutMs: 120_000 });
  if (type === 'Backdrop') await backdropFirst(d.Id);
}

export function registerEditor() {
  on('GET', '/api/items/:id/metadata', async (req, _r, p) => {
    const d = await getDto(req.user.id, p.id!, { fresh: true, fields: [...DETAIL_FIELDS, 'Tags'] });
    const fields = fieldsFor(d.Type);
    if (!fields.length) throw notFound();
    const values = Object.fromEntries(fields.map((f) => [f, currentValue(d, f)]));
    if (typeof values.premiereDate === 'string') values.premiereDate = values.premiereDate.slice(0, 10);
    return {
      fields,
      values,
      lockedFields: lockedFieldsOf(d),
      lockAll: !!d.LockData,
      imageKinds: Object.keys(imageKindsFor(d.Type)),
      ratingOptions: await ratingOptions(),
    };
  }, { admin: true });

  on('GET', '/api/items/:id/images/:kind/candidates', async (req, _r, p) => {
    const { d, type } = await target(req.user.id, p.id!, p.kind!);
    const r = await jf<{ Images?: Dto[]; Providers?: string[] }>('GET', `/Items/${d.Id}/RemoteImages`, {
      query: { type, includeAllLanguages: true, limit: 80 },
      timeoutMs: 60_000,
    });
    const images = (r.Images ?? []).filter((i) => typeof i.Url === 'string' && /^https?:\/\//i.test(i.Url)).slice(0, 80);
    shown.set(shownKey(d.Id, p.kind!), { at: Date.now(), urls: new Set(images.map((i) => i.Url as string)) });
    if (shown.size > 500) for (const [k, v] of shown) if (Date.now() - v.at > 3600_000) shown.delete(k);
    return {
      providers: r.Providers ?? [],
      candidates: images.map((i) => ({
        url: i.Url as string,
        thumbUrl: remoteThumbUrl(smallerVariant(String(i.ThumbnailUrl || i.Url), p.kind!)),
        provider: i.ProviderName ?? null,
        width: i.Width ?? null,
        height: i.Height ?? null,
        language: i.Language ?? null,
        rating: typeof i.CommunityRating === 'number' ? Math.round(i.CommunityRating * 10) / 10 : null,
        votes: i.VoteCount ?? null,
      })),
    };
  }, { admin: true });

  // Velg en kandidat (Jellyfin laster ned) eller en adresse brukeren skrev inn (Skjold henter og sjekker den selv)
  on('POST', '/api/items/:id/images/:kind', async (req, _r, p) => {
    const raw = (req.body as { url?: unknown } | undefined)?.url;
    if (!raw) throw badRequest('url mangler');
    const { d, type } = await target(req.user.id, p.id!, p.kind!);
    const seen = shown.get(shownKey(d.Id, p.kind!));
    const candidate = typeof raw === 'string' && seen && Date.now() - seen.at < 3600_000 && seen.urls.has(raw);
    if (candidate) {
      await jf('POST', `/Items/${d.Id}/RemoteImages/Download`, { query: { type, imageUrl: raw as string }, timeoutMs: 120_000 });
      if (type === 'Backdrop') await backdropFirst(d.Id);
    } else {
      const img = await fetchRemoteImage(parseImageUrl(raw));
      if (!sniffImageType(img.bytes)) throw badRequest('Adressen er ikke et bilde Skjold kan bruke (JPEG, PNG, WebP eller GIF)');
      await upload(d, type, img.bytes, sniffImageType(img.bytes)!);
    }
    return changed(d.Id, p.kind as EditKind);
  }, { admin: true });

  // Last opp fra disk: rå bildedata med Content-Type image/*
  on('PUT', '/api/items/:id/images/:kind', async (req, _r, p) => {
    const body = req.body;
    if (!Buffer.isBuffer(body) || !body.length) throw badRequest('Send bildet som image/jpeg, image/png eller image/webp');
    if (body.length > REMOTE_IMAGE_MAX_BYTES) throw badRequest('Bildet er for stort');
    const type = sniffImageType(body);
    if (!type) throw badRequest('Filen er ikke et bilde Skjold kan bruke (JPEG, PNG, WebP eller GIF)');
    const t = await target(req.user.id, p.id!, p.kind!);
    await upload(t.d, t.type, body, type);
    return changed(t.d.Id, p.kind as EditKind);
  }, { admin: true });
}
