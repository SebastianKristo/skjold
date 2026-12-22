// Bare kreditering som tilhører ett bestemt bilde. Artikkelforfatter, trefftekst,
// filnavn og navn på motivet er ikke bevis på hvem som tok bildet.
import { parseDocument, DomUtils } from 'htmlparser2';
import { webSearch } from '../../web-search.js';
import { webSearch53 } from '../desertant/text.js';
import { guardedGet73 } from '../../nyheter/saved.js';

const norm = s => s.normalize('NFC').replace(/’/gu, "'").replace(/\s+/gu, ' ').trim().toLowerCase();
const byline = /(?:^|[\s(])(?:(?:foto(?:graf)?|photo(?:graph)?(?: credit)?|photographer|bild|fotografía)\s*[:：]|photo(?:graph)? by\s+|©)\s*(?:©\s*)?(.+)$/iu;
function credit(text, name, explicit = false) {
  if (typeof text !== 'string' || text.length > 2000) return false;
  const line = text.replace(/\s+/gu, ' ').trim();
  const author = line.match(byline)?.[1] ?? (explicit ? line : '');
  return norm(author.replace(/[.) ]+$/, '').split(/\s*[|/]\s*|\s+[–—-]\s+/u)[0]) === norm(name);
}
function https(value, base) {
  if (typeof value !== 'string' || !value.trim() || value.startsWith('#')) return null;
  try {
    const u = new URL(value, base);
    if (u.protocol === 'https:' && !u.username && !u.password && !u.port) return u.href;
  } catch { /* ugyldig lenke */ }
  return null;
}

export function creditedPhotos(html, page, name) {
  const doc = parseDocument(html);
  const hits = new Map();
  function add(src) {
    const image = https(src, page);
    if (image && image !== page && hits.size < 4) hits.set(image, {
      image, url: page, title: 'Foto av ' + name, source: new URL(page).hostname.replace(/^www\./, '')
    });
  }
  function addImage(a) {
    // Behold bare varianter fra samme krediterte bilde.
    const sizes = (a['data-srcset'] || a.srcset || '').split(',')
      .map(v => v.trim().match(/^(\S+)\s+(\d+(?:\.\d+)?)[wx]$/))
      .filter(Boolean).sort((a, b) => Number(b[2]) - Number(a[2]));
    if (sizes.length) add(sizes[0][1]);
    add(a['data-src'] || a.src);
  }
  function scan(obj, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 12) return;
    if (['ImageObject', 'Photograph'].includes(obj['@type'])) {
      const authors = [obj.creator, obj.author, obj.creditText].flat();
      if (authors.some(a => credit(a?.name ?? a, name, true))) add(obj.contentUrl ?? obj.url ?? obj.thumbnailUrl);
    }
    for (const val of Object.values(obj)) scan(val, depth + 1);
  }
  for (const el of DomUtils.findAll(e => ['figure', 'script', 'img'].includes(e.name), doc.children)) {
    if (el.name === 'script' && el.attribs.type === 'application/ld+json') {
      try { scan(JSON.parse(DomUtils.textContent(el))); } catch { /* ugyldig strukturert innhold */ }
    } else if (el.name === 'figure') {
      const imgs = DomUtils.getElementsByTagName('img', el, true, 2);
      const [caption, extra] = DomUtils.getElementsByTagName('figcaption', el, true).filter(c => DomUtils.textContent(c).trim());
      if (imgs.length === 1 && caption && !extra && credit(DomUtils.textContent(caption), name)) {
        addImage(imgs[0].attribs);
      }
    } else if (el.name === 'img') {
      const a = el.attribs;
      if (credit(a['data-photographer'] ?? a['data-credit'], name, true) || credit(a.alt, name)) addImage(a);
    }
  }
  return [...hits.values()];
}

export async function searchPhotoPages(name, { signal, search = webSearch, get = guardedGet73, load }) {
  // Flere motorer tolker OR som fritekst og returnerer profilsider. Søk på én
  // kreditering om gangen, og prøv engelsk bare hvis norsk ikke ga et bilde.
  const visited = new Set();
  const pages = [];
  // To samtidige sideoppslag, maksimalt fire bildeforsøk totalt.
  let attempts = 0;
  async function worker() {
    while (pages.length && attempts < 4 && !signal.aborted) {
      try {
        const { buf, finalUrl } = await get(pages.shift(), { maxBytes: 1500000, signal });
        if (!https(finalUrl) || signal.aborted) continue;
        for (const hit of creditedPhotos(buf.toString('utf8'), finalUrl, name)) {
          if (signal.aborted || attempts >= 4) break;
          attempts++;
          if (await load(hit, signal)) return hit;
        }
      } catch { /* utilgjengelig kilde */ }
    }
    throw new Error('Ingen kreditert bildefil');
  }
  for (const prefix of ['Foto: ', 'Photo by ']) {
    if (signal.aborted || attempts >= 4) break;
    const result = await webSearch53(search, '"' + prefix + name + '"', { signal, max: 6 });
    if (result.provider === 'mock') return null;
    for (const hit of result.hits.slice(0, 6)) {
      const url = https(hit.url);
      if (!url || visited.has(url)) continue;
      visited.add(url);
      pages.push(url);
    }
    const photo = await Promise.any([worker(), worker()]).catch(() => null);
    if (photo) return photo;
  }
  return null;
}
