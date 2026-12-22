// Bildesøk for offentlige motiver. Logoer bruker det eksisterende, kontrollerte logobiblioteket.
import { searchPhotoPages } from './photo-credit.js';
import { readFile } from 'node:fs/promises';
import { registry, normalize, filePath, itemById } from '../../logos/match.js';
import { safeFetch73, guardedGet73 } from '../../nyheter/saved.js';
import { sniffImage50 } from '../../bilder/convert.js';
import { UA77, searchImages77, openId77 } from '../../skjold/image-search.js';

const wikiHost = /^(?:no|en)\.wikipedia\.org$/;
function safeHttps(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port;
  } catch { return false; }
}
function publicImage(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && ['upload.wikimedia.org', 'thumb.wikimedia.org'].includes(u.hostname);
  } catch { return false; }
}

// Lagre adressen til filen som faktisk kan vises, også ved senere åpning av chatten.
async function bestFile(hit, urls, load, signal) {
  for (const image of new Set(urls.filter(safeHttps))) {
    if (signal?.aborted) break;
    const candidate = { ...hit, image };
    if (await load(candidate, signal)) return candidate;
  }
  return null;
}

function logoHit(motif) {
  const name = normalize(motif);
  const item = registry().items.find(it => [it.navn, ...(it.alias ?? [])].some(a => normalize(a) === name) && it.kilde !== 'bokstav' && filePath(it.id));
  if (!item) return null;
  return { title: item.navn + ' – logo', url: item.commonsFil ? 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(item.commonsFil.replace(/ /g, '_')) : 'https://' + item.domene, logo: item.id, source: item.commonsFil ? ['Wikimedia Commons', item.lisens].filter(Boolean).join(' · ') : item.domene };
}

// World Press Photo har ett kort per pris, med både fotograf og forhåndsvisning.
// Søk lokalt i årgangen, uten å sende fotografnavnet til arkivet.
const contestCache = new Map();
async function pressPhoto(name, fetcher, signal) {
  const origin = 'https://www.worldpressphoto.org';
  // Profilen gir årstall som kan sjekkes. Bare priskortet avgjør hvem som tok bildet.
  const slug = name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!slug) return null;
  const profile = await fetcher(origin + '/' + slug, { redirect: 'error', signal });
  if (!profile.ok || !profile.headers.get('content-type')?.startsWith('text/html')) return null;
  const bio = (await profile.text()).split('</h1>')[1]?.split('</section>')[0] ?? '';
  const years = new Map();
  for (const year of bio.match(/\b(?:19[5-9]\d|20\d{2})\b/g) ?? []) years.set(year, (years.get(year) ?? 0) + 1);
  for (const [year] of [...years].sort((a, b) => b[1] - a[1]).slice(0, 3)) {
    const hit = await contestPhoto(origin, year, name, fetcher, signal).catch(() => null);
    if (hit || signal.aborted) return hit;
  }
}

async function contestPhoto(origin, year, name, fetcher, signal) {
  const cache = contestCache.get(year);
  let entries = fetcher === safeFetch73 && cache?.until > Date.now() ? cache.entries : null;
  if (!entries) {
    const res = await fetcher(origin + '/collection/photocontest/' + year, { redirect: 'error', signal });
    if (!res.ok || !res.headers.get('content-type')?.startsWith('text/html')) return null;
    const html = await res.text();
    entries = new Map();
    for (const [,path,card] of html.matchAll(/<a href="(\/collection\/photo-contest\/\d{4}\/[a-z0-9-]+\/\d+)">([\s\S]*?)<\/a>/gi)) {
      const author = card.match(/class="winners-grid__item-photographer">([^<>]+)<\/p>/)?.[1].trim();
      const photo = card.match(/background:\s*url\('(\/getmedia\/[\w()-]+\/[\w().%-]+)\?/i)?.[1];
      if (!author || !photo || !path.startsWith('/collection/photo-contest/' + year + '/')) continue;
      entries.set(author.toLowerCase(), { title: 'Foto av ' + author, url: origin + path,
        image: origin + photo, source: 'World Press Photo ' + year });
    }
    if (fetcher === safeFetch73 && entries.size) contestCache.set(year, { entries, until: Date.now() + 3600_000 });
  }
  return entries.get(name.toLowerCase());
}

async function commonsPhoto(motif, fetcher, signal, load) {
  // Bare krediterte fotografier. Et portrett eller et treff i filnavnet er ikke nok.
  const params = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2',
    generator: 'search', gsrnamespace: '6', gsrsearch: '"' + motif + '"', gsrlimit: '20',
    prop: 'imageinfo', iiprop: 'url|extmetadata', iiextmetadatafilter: 'Artist', iiurlwidth: '1000' });
  let attempts = 0;
  for (const category of [false, true]) {
    if (category) {
      for (const key of ['gsrsearch', 'gsrlimit', 'gsrnamespace']) params.delete(key);
      const name = motif.split(' ').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
      params.set('generator', 'categorymembers');
      params.set('gcmtitle', 'Category:Photographs by ' + name);
      params.set('gcmtype', 'file');
      params.set('gcmlimit', '12');
    }
    const res = await fetcher('https://commons.wikimedia.org/w/api.php?' + params, {
      headers: { 'User-Agent': UA77, Accept: 'application/json' }, redirect: 'error',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(5000)]) : AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    for (const page of (await res.json()).query?.pages ?? []) {
      const info = page.imageinfo?.[0];
      const author = info?.extmetadata?.Artist?.value?.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
      if (!author || author.toLowerCase() !== motif.toLowerCase() || !publicImage(info.url) && !publicImage(info.thumburl)) continue;
      if (!/^File:.+\.(?:jpe?g|png|webp|tiff?)$/i.test(page.title)) continue;
      const hit = { title: 'Foto av ' + author, source: 'Wikimedia Commons',
        url: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(page.title.slice(5)) };
      const found = await bestFile(hit, [info.url, info.thumburl].filter(publicImage), load, signal);
      if (found) return found;
      if (++attempts >= 3 || signal.aborted) return null;
    }
  }
  return null;
}

let openverseRetryAt = 0;
async function openversePhoto(name, fetcher, signal, load) {
  if (fetcher === safeFetch73 && Date.now() < openverseRetryAt) return null;
  const params = new URLSearchParams({ creator: name, category: 'photograph', page_size: '20' });
  const res = await fetcher('https://api.openverse.org/v1/images/?' + params, { signal, redirect: 'error' });
  if (res.status === 429 && fetcher === safeFetch73) {
    const seconds = Number(res.headers.get('retry-after')) || 60;
    openverseRetryAt = Date.now() + Math.min(86400, Math.max(60, seconds)) * 1000;
  }
  if (!res.ok) return null;
  const matches = (await res.json()).results.filter(x => x.creator?.trim().toLowerCase() === name.toLowerCase()
    && safeHttps(x.foreign_landing_url) && (safeHttps(x.url) || safeHttps(x.thumbnail)) && !x.mature);
  for (const x of matches.slice(0, 2)) {
    const hit = { title: 'Foto av ' + x.creator, url: x.foreign_landing_url,
      source: ['Openverse', x.source, x.license, x.license_version].filter(Boolean).join(' · ') };
    const found = await bestFile(hit, [x.url, x.thumbnail], load, signal);
    if (found) return found;
  }
  return null;
}

async function photographerHits({ motif, multiple }, { fetcher = safeFetch73, signal, search, get, load = loadPublicImage }) {
  const stop = new AbortController();
  const limit = AbortSignal.any([stop.signal, AbortSignal.timeout(12000), ...(signal ? [signal] : [])]);
  const checked = async candidate => {
    const hit = await candidate;
    return hit && await load(hit, limit) ? hit : null;
  };
  const sources = [
    searchPhotoPages(motif, { signal: limit, search, get, load }),
    checked(pressPhoto(motif, fetcher, limit)),
    commonsPhoto(motif, fetcher, limit, load),
    openversePhoto(motif, fetcher, limit, load)
  ];
  try {
    if (multiple) {
      const hits = [];
      for (const result of await Promise.allSettled(sources)) {
        const hit = result.status === 'fulfilled' && result.value;
        if (hit && !hits.some(h => h.image === hit.image || h.url === hit.url)) hits.push(hit);
      }
      return hits.slice(0, 3);
    }
    return [await Promise.any(sources.map(async task => {
      const hit = await task;
      if (!hit) throw new Error('Ingen treff');
      return hit;
    }))];
  } catch { return []; }
  finally { stop.abort(); }
}

export async function findPublicImages(user, request, options = {}) {
  if (request.photographer) return photographerHits(request, options);
  const hit = await findPublicImage(user, request, options);
  return hit && (!hit.logo || await loadPublicImage(hit, options.signal)) ? [hit] : [];
}

export async function findPublicImage(user, request, options = {}) {
  if (request.photographer) return (await photographerHits({ ...request, multiple: false }, options))[0] ?? null;
  const { fetcher = safeFetch73, signal, load = loadPublicImage } = options;
  const { motif, logo } = request;
  if (logo) {
    const hit = logoHit(motif);
    if (hit) return hit;
  }
  // Velg hovedbildet til den mest relevante leksikonartikkelen. Filnavnet gir også kilden til selve bildet.
  if (!logo) {
    for (const lang of ['no', 'en']) {
      try {
        const params = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: motif, gsrlimit: '1', prop: 'pageimages|info', inprop: 'url', piprop: 'original|thumbnail|name', pithumbsize: '1000' });
        const res = await fetcher('https://' + lang + '.wikipedia.org/w/api.php?' + params, { headers: { 'User-Agent': UA77, Accept: 'application/json' }, redirect: 'error', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(5000)]) : AbortSignal.timeout(5000) });
        if (!res.ok) continue;
        const page = (await res.json()).query?.pages?.[0];
        if (!page?.pageimage || (!publicImage(page.original?.source) && !publicImage(page.thumbnail?.source)) || !wikiHost.test(new URL(page.fullurl).hostname)) continue;
        const words = normalize(motif).split(' ').filter(w => w.length > 2 && !['the', 'det', 'den'].includes(w));
        const names = normalize(page.title + ' ' + page.pageimage);
        if (!words.length || !words.every(w => names.includes(w) || (w.length > 4 && names.includes(w.replace(/(?:ene|en|et|a)$/, ''))))) continue;
        const hit = { title: page.title, url: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(page.pageimage), source: 'Wikimedia Commons' };
        const found = await bestFile(hit, [page.original?.source, page.thumbnail?.source].filter(publicImage), load, signal);
        if (found) return found;
      } catch { /* Prøv neste kilde. */ }
    }
  }
  // Gjenbruk det eksisterende bildesøket for motiver uten et leksikonbilde.
  const result = await searchImages77(user, motif + (logo ? ' logo' : ''));
  const reserves = [];
  for (const item of (result.items ?? []).slice(0, 3)) {
    const candidate = openId77(item.id, user);
    if (!candidate || !safeHttps(candidate.url)) continue;
    let source = candidate.page;
    if (!safeHttps(source) && publicImage(candidate.url)) {
      const filename = decodeURIComponent(new URL(candidate.url).pathname.split('/').pop());
      source = 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(filename);
    }
    if (!safeHttps(source)) continue;
    const hit = { title: item.title, url: source, source: item.source };
    const found = await bestFile(hit, [candidate.url], load, signal);
    if (found) return found;
    if (candidate.thumb !== candidate.url) reserves.push({ hit, thumb: candidate.thumb });
  }
  // Gå først gjennom de tre mest relevante originalene før en miniatyr får vinne.
  for (const { hit, thumb } of reserves) {
    const found = await bestFile(hit, [thumb], load, signal);
    if (found) return found;
  }
  return null;
}

const imageCache = new Map();
export async function loadPublicImage(hit, signal) {
  const key = hit.logo || hit.image;
  const cached = imageCache.get(key);
  if (cached && Date.now() - cached.at < 5 * 60_000) return cached;
  const result = await fetchPublicImage(hit, signal);
  if (result) {
    imageCache.set(key, { ...result, at: Date.now() });
    let bytes = [...imageCache.values()].reduce((n, item) => n + item.bytes.length, 0);
    for (const [id, item] of imageCache) {
      if (imageCache.size <= 12 && bytes <= 48 * 1024 * 1024) break;
      bytes -= item.bytes.length;
      imageCache.delete(id);
    }
  }
  return result;
}

async function fetchPublicImage(hit, signal) {
  try {
    if (hit.logo) {
      if (!itemById(hit.logo) || !filePath(hit.logo)) return null;
      const bytes = await readFile(filePath(hit.logo));
      return sniffImage50(bytes) === 'image/png' ? { bytes, type: 'image/png' } : null;
    }
    if (!safeHttps(hit.image)) return null;
    const headers = { 'User-Agent': UA77, Accept: 'image/jpeg,image/png,image/webp' };
    // Openverse svarer 406 på Accept med bare bildetyper. Kontroller fortsatt MIME og filsignatur.
    if (new URL(hit.image).hostname === 'api.openverse.org') headers.Accept = '*/*';
    const r = await guardedGet73(hit.image, { kind: 'img', signal, maxBytes: 10 * 1024 * 1024, headers });
    const type = sniffImage50(r.buf);
    return ['image/png', 'image/jpeg', 'image/webp'].includes(type) ? { bytes: r.buf, type } : null;
  } catch { return null; }
}
