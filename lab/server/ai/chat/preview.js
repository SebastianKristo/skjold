// Kun artikkeladresser fra lagrede nettsøk. Ingen URL fra nettleseren eller modellen.
import { loadPublicImage } from './image-search.js';
import { createHash } from 'node:crypto';

const publishers = ['nrk.no', 'vg.no', 'minmote.no', 'aftenposten.no', 'tv2.no', 'dagbladet.no',
  'nettavisen.no', 'nationen.no', 'abcnyheter.no', 'e24.no', 'regjeringen.no', 'senterpartiet.no', 'dn.no',
  'bt.no', 'dagsavisen.no', 'tek.no', 'tu.no', 'wikipedia.org', 'snl.no', 'bbc.com', 'bbc.co.uk'];
const hosts = [...publishers, 'vgc.no', 'acdn.no', 'gfx.no', 'abcmedia.no', 'wikimedia.org', 'bbci.co.uk'];
function allowed(value, domains) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.port && !u.username && !u.password &&
      domains.some(d => u.hostname === d || u.hostname.endsWith('.' + d));
  } catch { return false; }
}
export const directPreviewKey = hit => createHash('sha256').update(JSON.stringify(['direct', hit.url, hit.image ?? null, hit.logo ?? null])).digest('hex').slice(0, 32);
export const previewKey = url => allowed(url, publishers) ? createHash('sha256').update(url).digest('hex').slice(0, 32) : null;

async function read(res, limit, prefix) {
  const reader = res.body.getReader();
  const chunks = [];
  let n = 0;
  try {
    while (n < limit) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks);
      chunks.push(value.subarray(0, limit - n));
      n += value.length;
    }
    return prefix ? Buffer.concat(chunks) : null;
  } finally { await reader.cancel().catch(() => {}); }
}

export async function articleImage(url, fetcher) {
  if (!allowed(url, publishers)) return null;
  const { safeFetch73, extract73 } = await import('../../nyheter/saved.js');
  const get = fetcher ?? safeFetch73;
  const opts = { redirect: 'error', signal: AbortSignal.timeout(6000) };
  try {
    const page = await get(url, opts);
    if (!page.ok || !/^text\/html\b/i.test(page.headers.get('content-type'))) { await page.body?.cancel(); return null; }
    const html = (await read(page, 512 * 1024, true)).toString('utf8').split(/<\/head>/i, 1)[0];
    const { image } = extract73(html, url);
    if (!allowed(image, hosts)) return null;
    const res = await get(image, { ...opts, headers: { accept: 'image/jpeg,image/png,image/webp' } });
    const type = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (!res.ok || !['image/jpeg', 'image/png', 'image/webp'].includes(type)) { await res.body?.cancel(); return null; }
    const bytes = await read(res, 4 * 1024 * 1024, false);
    if (!bytes) return null;
    const sig = bytes.toString('hex', 0, 12);
    if (type === 'image/jpeg' && sig.startsWith('ffd8ff') ||
        type === 'image/png' && sig.startsWith('89504e470d0a1a0a') ||
        type === 'image/webp' && /^52494646.{8}57454250/.test(sig)) return { bytes, type };
  } catch { /* Kildelenken fungerer også uten bilde. */ }
  return null;
}

const pending = new Map();
export async function previewResponse(c, messages) {
  const key = c.req.param('key');
  const hit = messages.filter(m => m.role === 'assistant').flatMap(m => m.meta?.web?.hits ?? [])
    .find(h => h.preview === key && (h.direct ? directPreviewKey(h) : previewKey(h.url)) === key);
  if (!hit) return c.notFound();
  if (!pending.has(key)) {
    if (pending.size >= 8) return c.body(null, 503);
    pending.set(key, (hit.direct ? loadPublicImage(hit) : articleImage(hit.url)).finally(() => pending.delete(key)));
  }
  const img = await pending.get(key);
  const headers = { 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' };
  return img ? c.body(img.bytes, 200, { ...headers, 'Content-Type': img.type }) : c.body(null, 204, headers);
}
