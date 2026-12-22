// Bildesøk for offentlige motiver. Logoer bruker det eksisterende, kontrollerte logobiblioteket.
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

function logoHit(motif) {
  const name = normalize(motif);
  const item = registry().items.find(it => [it.navn, ...(it.alias ?? [])].some(a => normalize(a) === name) && it.kilde !== 'bokstav' && filePath(it.id));
  if (!item) return null;
  return { title: item.navn + ' – logo', url: item.commonsFil ? 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(item.commonsFil.replace(/ /g, '_')) : 'https://' + item.domene, logo: item.id, source: item.commonsFil ? ['Wikimedia Commons', item.lisens].filter(Boolean).join(' · ') : item.domene };
}

// World Press Photo har ett kort per pris, med både fotograf og forhåndsvisning.
// Søk lokalt i årgangen, uten å sende fotografnavnet til arkivet.
let contestCache;
async function pressPhoto(name, fetcher, signal) {
  const origin = 'https://www.worldpressphoto.org';
  const year = 1963;
  let entries = fetcher === safeFetch73 && contestCache?.until > Date.now() ? contestCache.entries : null;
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
        image: origin + photo + '?maxsidesize=1000&resizemode=force', source: 'World Press Photo ' + year });
    }
    if (fetcher === safeFetch73 && entries.size) contestCache = { entries, until: Date.now() + 3600_000 };
  }
  return entries.get(name.toLowerCase());
}

export async function findPublicImage(user, request, { fetcher = safeFetch73, signal } = {}) {
  const { motif, logo } = request;
  if (request.photographer) {
    const timeout = AbortSignal.timeout(4500);
    const press = await pressPhoto(motif, fetcher, signal ? AbortSignal.any([signal, timeout]) : timeout).catch(() => null);
    if (press) return press;
    // Bare krediterte fotografier. Et portrett eller et treff i filnavnet er ikke nok.
    const params = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2',
      generator: 'search', gsrnamespace: '6', gsrsearch: '"' + motif + '"', gsrlimit: '12',
      prop: 'imageinfo', iiprop: 'url|extmetadata', iiextmetadatafilter: 'Artist', iiurlwidth: '1000' });
    const res = await fetcher('https://commons.wikimedia.org/w/api.php?' + params, {
      headers: { 'User-Agent': UA77, Accept: 'application/json' }, redirect: 'error',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(5000)]) : AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    for (const page of (await res.json()).query?.pages ?? []) {
      const info = page.imageinfo?.[0];
      const author = info?.extmetadata?.Artist?.value?.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
      if (!author || author.toLowerCase() !== motif.toLowerCase() || !publicImage(info.thumburl)) continue;
      if (!/^File:.+\.(?:jpe?g|png|webp|tiff?)$/i.test(page.title)) continue;
      return { title: 'Foto av ' + author, image: info.thumburl, source: 'Wikimedia Commons',
        url: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(page.title.slice(5)) };
    }
    return null;
  }
  if (logo) {
    const hit = logoHit(motif);
    if (hit) return hit;
  }
  // Velg hovedbildet til den mest relevante leksikonartikkelen. Filnavnet gir også kilden til selve bildet.
  if (!logo) {
    for (const lang of ['no', 'en']) {
      try {
        const params = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: motif, gsrlimit: '1', prop: 'pageimages|info', inprop: 'url', piprop: 'thumbnail|name', pithumbsize: '1000' });
        const res = await fetcher('https://' + lang + '.wikipedia.org/w/api.php?' + params, { headers: { 'User-Agent': UA77, Accept: 'application/json' }, redirect: 'error', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(5000)]) : AbortSignal.timeout(5000) });
        if (!res.ok) continue;
        const page = (await res.json()).query?.pages?.[0];
        if (!page?.pageimage || !publicImage(page.thumbnail?.source) || !wikiHost.test(new URL(page.fullurl).hostname)) continue;
        const words = normalize(motif).split(' ').filter(w => w.length > 2 && !['the', 'det', 'den'].includes(w));
        const names = normalize(page.title + ' ' + page.pageimage);
        if (!words.length || !words.every(w => names.includes(w) || (w.length > 4 && names.includes(w.replace(/(?:ene|en|et|a)$/, ''))))) continue;
        const thumb = new URL(page.thumbnail.source); thumb.search = '';
        return { title: page.title, url: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(page.pageimage), image: thumb.href, source: 'Wikimedia Commons' };
      } catch { /* Prøv neste kilde. */ }
    }
  }
  // Gjenbruk det eksisterende bildesøket for motiver uten et leksikonbilde.
  const result = await searchImages77(user, motif + (logo ? ' logo' : ''));
  for (const item of (result.items ?? []).slice(0, 3)) {
    const candidate = openId77(item.id, user);
    if (!candidate || !safeHttps(candidate.url)) continue;
    const thumbnail = safeHttps(candidate.thumb) ? candidate.thumb : candidate.url;
    let source = candidate.page;
    if (!safeHttps(source) && publicImage(candidate.url)) {
      const filename = decodeURIComponent(new URL(candidate.url).pathname.split('/').pop());
      source = 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(filename);
    }
    if (!safeHttps(source)) continue;
    const hit = { title: item.title, url: source, image: thumbnail, source: item.source };
    if (await loadPublicImage(hit)) return hit;
  }
  return null;
}

const imageCache = new Map();
export async function loadPublicImage(hit) {
  const key = hit.logo || hit.image;
  const cached = imageCache.get(key);
  if (cached && Date.now() - cached.at < 5 * 60_000) return cached;
  const result = await fetchPublicImage(hit);
  if (result) {
    imageCache.set(key, { ...result, at: Date.now() });
    if (imageCache.size > 12) imageCache.delete(imageCache.keys().next().value);
  }
  return result;
}

async function fetchPublicImage(hit) {
  try {
    if (hit.logo) {
      if (!itemById(hit.logo) || !filePath(hit.logo)) return null;
      const bytes = await readFile(filePath(hit.logo));
      return sniffImage50(bytes) === 'image/png' ? { bytes, type: 'image/png' } : null;
    }
    if (!safeHttps(hit.image)) return null;
    const r = await guardedGet73(hit.image, { kind: 'img', maxBytes: 4 * 1024 * 1024, headers: { 'User-Agent': UA77 } });
    const type = sniffImage50(r.buf);
    return ['image/png', 'image/jpeg', 'image/webp'].includes(type) ? { bytes: r.buf, type } : null;
  } catch { return null; }
}
