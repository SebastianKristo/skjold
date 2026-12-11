// Værvideoene: «Vær nå» som levende bakgrunn (9 s sømløse løkker, 1080p, uten lyd).
//
// Filene ligger ikke i git. De lastes ned én gang fra GitHub-releasen «vaerbakgrunner-1» til DATA_DIR/backgrounds/video,
// sjekkes mot SHA-256 under og serveres herfra til web og appene (GET /api/background/video/<nøkkel>.mp4|jpg, med Range).
// Mangler releasen eller nettet, prøves det igjen tidligst etter en time; da viser klientene fotoet som før.
//
// Serveren velger videoen (værtype × tid på døgnet i Oslo), klientene spiller bare av det de får:
//   type: torden · sno · regn · take · klart · sky (samme som Wx52Bg på iOS)
//   tid:  morgen 5–9, dag 9–17, kveld 17–21, natt
// Mangler kombinasjonen, lånes nabotiden (morgen→dag, kveld→natt, natt→kveld, dag→morgen), så dag, så natt, så typen
// alene (torden), så sky_dag.
import { createReadStream } from 'node:fs';
import { mkdir, rename, stat, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { config } from '../config.js';
import { osloParts } from '../dates/oslo.js';

export const VIDEO_KEYS = ['klart_morgen', 'klart_dag', 'klart_kveld', 'klart_natt', 'sky_morgen', 'sky_dag', 'sky_kveld', 'sky_natt',
  'regn_dag', 'regn_natt', 'sno_dag', 'sno_natt', 'take_dag', 'torden'];

// SHA-256 for filene i releasen «vaerbakgrunner-1». En fil som ikke stemmer, lagres ikke.
let SUMS = {
  'vaer-klart_dag.jpg': '9539adc13c4d1f7f65b2e8ef7191b343428ee34edcd10f0c853f61254faaabfb',
  'vaer-klart_dag.mp4': '62a2271c96683ff9c0bf45b75e53587e3a66faa9871663c2438c0ecc09308050',
  'vaer-klart_kveld.jpg': '1ec2493302495c24ce96b29a84e2306f4f56769198e2e2aad43448fd7ea10fe6',
  'vaer-klart_kveld.mp4': '6237ef7fc29f05255ff17e0ab01fbe20cf950ef0e031be8566b31e8d29a1fd92',
  'vaer-klart_morgen.jpg': '981867ef80473fdede3c8ef6b14e6abd164d98b4ae6d7d9cadd4940d672ed2c4',
  'vaer-klart_morgen.mp4': '3257cea88ef53b769559cd383ee4dfbf89ac62a58016646d168a7324b4193d79',
  'vaer-klart_natt.jpg': '293496ed96392b3396fe78911fb22a5a9bb0d22718ab171019e97767f293c509',
  'vaer-klart_natt.mp4': 'f02dcac0c3a7e429adf65ffa4d6cf244d2294004e90289ea0296cf890972eecd',
  'vaer-regn_dag.jpg': '3d6ea2b691ddc92b8c61ff175b17e74e0df932657440f20350be17f34053ed23',
  'vaer-regn_dag.mp4': 'a25c7cd74dc99a3a84f2076bcc2d58be10cc30734e3025aaa899018e493ac3d7',
  'vaer-regn_natt.jpg': '130cf3c772862a7367ce66ff8c9f1b93c47692366d8d86616204f846bf38dc86',
  'vaer-regn_natt.mp4': '2dbef5367d534908aba58334c6236ca903adc653f5e0e46f385faca2d48496d0',
  'vaer-sky_dag.jpg': 'ede3146b2bf870c89754cae6068e76be38809508ef634da344f25321d5857f9d',
  'vaer-sky_dag.mp4': 'e47a4ea0b1ad4055fbb66764b64625dcd5a7123aff242fd58ecc5ac10574f6d6',
  'vaer-sky_kveld.jpg': 'c9165fd74e2f744f4a2f3ab1d223a1757b3b74be75ff4921c25502c5fc6b5566',
  'vaer-sky_kveld.mp4': 'e05f0bf8d5aed83058ad06b50b8cc7804b2874e6cd05d0177a6331a9e97dff7d',
  'vaer-sky_morgen.jpg': '690a8bda9ef5f9d2d85cf07d585840b8506e1cbe97cb8fcfdde9da6455967a95',
  'vaer-sky_morgen.mp4': 'c47f0d80b9bf263c0fa67c2ed6d3c4ea11f33bff672bc764bb28c12cd6e915f9',
  'vaer-sky_natt.jpg': '589483d0a0bccc56478874f327aa0efd1a648c785c5bf107de79ac20d36ff71e',
  'vaer-sky_natt.mp4': '02f25ec1c9796fd782cb8fdc3c8d44d283ddd5e4ee6440b4d819e7a81b7016f5',
  'vaer-sno_dag.jpg': 'e852f58058207ada70f7bd2623f2ae49c70a2df4e1e3e8df1e09f9741735f230',
  'vaer-sno_dag.mp4': '8b479cb74b56056c6ac6a679758fedeb74eb80a19b915a258ef70cfe423bd8ef',
  'vaer-sno_natt.jpg': '01fe8499e8f3046acc4b4250afed5ddce5f9660f07fa3379607bbdaa77bbf773',
  'vaer-sno_natt.mp4': '18c3033ec4b9b4d40ae38d1ea7690a71d3c9fb105a204e76ca12d120529e5cfc',
  'vaer-take_dag.jpg': 'c2a48433c618c02f2c5f94994da1be5a7b6ce25f82813ea577c0b972db4c1581',
  'vaer-take_dag.mp4': 'e58c283934bc775d86eeaabdc4955b2c038c3471d53ce549637bf01b71edac3d',
  'vaer-torden.jpg': '160c978c0b5d8f3459244524962cf15d793300fa7997a04a53589ca115c84500',
  'vaer-torden.mp4': 'd1c97e145db43ff0dd11b23894a0df953a12228f0ab176dedcf3878f5d059f46',
};
const RELEASE = 'https://github.com/SebastianKristo/torskenes-verden/releases/download/vaerbakgrunner-1';
const base = () => process.env.BG_VIDEO_BASE || RELEASE;
const dir = () => join(config.dataDir, 'backgrounds', 'video');
const RETRY = 3600_000;

/** Værtypen fra MET-symbolet eller serverens weather.kind. */
export function videoType(symbol = '', kind = '') {
  const s = `${symbol ?? ''} ${kind ?? ''}`.toLowerCase();
  if (/thunder|torden/.test(s)) return 'torden';
  if (/snow|snø/.test(s)) return 'sno';
  if (/rain|sleet|drizzle|regn/.test(s)) return 'regn';
  if (/fog|tåke/.test(s)) return 'take';
  if (/clear|fair|klart/.test(s)) return 'klart';
  return 'sky';
}

/** Tid på døgnet i Oslo: morgen 5–9, dag 9–17, kveld 17–21, natt. */
export function videoPeriod(now = Date.now()) {
  const h = osloParts(now)?.hour ?? 12;
  return h >= 5 && h < 9 ? 'morgen' : h >= 9 && h < 17 ? 'dag' : h >= 17 && h < 21 ? 'kveld' : 'natt';
}

/** Nøkkelen som finnes blant have, med lån fra nabotiden. null når verken den eller sky_dag finnes. */
export function videoKey(type, period, have = VIDEO_KEYS) {
  const near = { morgen: 'dag', kveld: 'natt', natt: 'kveld', dag: 'morgen' }[period] ?? 'dag';
  for (const k of [`${type}_${period}`, `${type}_${near}`, `${type}_dag`, `${type}_natt`, type, 'sky_dag']) if (have.includes(k)) return k;
  return null;
}

/* ---------------- Nedlasting ---------------- */

const ready = new Set(); // nøkler der både .mp4 og .jpg ligger på disk med riktig sum
let checked = false, running = null, failedAt = 0;

const sha = (buf) => createHash('sha256').update(buf).digest('hex');

async function scan() {
  if (checked) return;
  checked = true;
  for (const k of VIDEO_KEYS) {
    const ok = await Promise.all(['mp4', 'jpg'].map((ext) => stat(join(dir(), `vaer-${k}.${ext}`)).then((s) => s.size > 0, () => false)));
    if (ok.every(Boolean)) ready.add(k);
  }
}

async function fetchOne(name) {
  const r = await fetch(`${base()}/${name}`, { redirect: 'follow', signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (SUMS[name] && sha(buf) !== SUMS[name]) throw new Error(`${name}: feil kontrollsum`);
  const tmp = join(dir(), `.${name}.tmp`);
  await writeFile(tmp, buf);
  await rename(tmp, join(dir(), name));
}

/** Laster ned det som mangler, én fil om gangen. Én kjøring av gangen; etter en feil ventes det en time. */
export async function ensureVideos(now = Date.now()) {
  await scan();
  if (ready.size === VIDEO_KEYS.length) return ready.size;
  if (running) return running;
  if (failedAt && now - failedAt < RETRY) return ready.size;
  running = (async () => {
    await mkdir(dir(), { recursive: true });
    try {
      for (const k of VIDEO_KEYS) {
        if (ready.has(k)) continue;
        for (const ext of ['jpg', 'mp4']) {
          const name = `vaer-${k}.${ext}`;
          if (!(await stat(join(dir(), name)).then((s) => s.size > 0, () => false))) await fetchOne(name);
        }
        ready.add(k);
      }
      failedAt = 0;
    } catch (e) {
      failedAt = Date.now();
      console.warn('[bakgrunn] værvideo:', e.message);
    } finally { running = null; }
    return ready.size;
  })();
  return running;
}

/** Videoen for været nå, eller null når ingen passende video er lastet ned ennå (da startes nedlastingen i bakgrunnen). */
export async function videoFor({ symbol, kind, now = Date.now() } = {}) {
  await scan();
  if (ready.size < VIDEO_KEYS.length && process.env.MOCK_DATA !== '1') ensureVideos(now).catch(() => {});
  const key = videoKey(videoType(symbol, kind), videoPeriod(now), [...ready]);
  if (!key) return null;
  return { key, url: `/api/background/video/${key}.mp4`, poster_url: `/api/background/video/${key}.jpg`, loop: true, muted: true };
}

/* ---------------- Vær-siden: video for stedet som vises ---------------- */
// Vær-siden kan vise et hvilket som helst sted. Typen kommer fra WMO-koden, og tiden på døgnet fra soloppgang og -nedgang der
// (Oslo-tid, som alle tidene i /weather/full): natt når solen er nede, morgen de første to timene etter soloppgang, kveld de siste to før
// solnedgang, ellers dag. Samme 14 videoer som «Vær nå».

/** Værtypen fra WMO-koden. */
export function videoTypeOfCode(code) {
  const c = Number(code);
  if (c >= 95) return 'torden';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'sno';
  if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return 'regn';
  if (c === 45 || c === 48) return 'take';
  if (c <= 1) return 'klart';
  return 'sky';
}

const MIN = (s) => { const m = /^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})/.exec(s ?? ''); return m ? +m[1] * 60 + +m[2] : null; };

/** Tid på døgnet på stedet. now, sunrise og sunset er Oslo-tider uten sone («2026-12-11T08:54»). */
export function videoPeriodAt({ isDay, sunrise, sunset, now }) {
  if (!isDay) return 'natt';
  const t = MIN(now), up = MIN(sunrise), down = MIN(sunset);
  if (t == null || up == null || down == null) return 'dag';
  if (t < up + 120) return 'morgen';
  if (t > down - 120) return 'kveld';
  return 'dag';
}

/** video {key, url, poster_url} for svaret fra /weather/full, eller null når ingen video er lastet ned. */
export async function videoForWeather(w, now = Date.now()) {
  const cur = w?.current;
  if (!cur) return null;
  await scan();
  if (ready.size < VIDEO_KEYS.length && process.env.MOCK_DATA !== '1') ensureVideos(now).catch(() => {});
  const p = osloParts(now);
  const local = p ? `${p.date}T${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}` : null;
  const period = videoPeriodAt({ isDay: cur.isDay, sunrise: w.today?.sunrise, sunset: w.today?.sunset, now: local });
  const key = videoKey(videoTypeOfCode(cur.code), period, [...ready]);
  if (!key) return null;
  return { key, url: `/api/background/video/${key}.mp4`, poster_url: `/api/background/video/${key}.jpg`, loop: true, muted: true };
}

/* ---------------- Servering ---------------- */

const FILE = /^(?<key>[a-z_]+)\.(?<ext>mp4|jpg)$/;

/** Hono-handler for /video/:file, med Range (Safari spiller ikke video uten). */
export async function serveVideo(c) {
  const m = FILE.exec(c.req.param('file') ?? '');
  if (!m || !VIDEO_KEYS.includes(m.groups.key)) return c.json({ error: 'Fant ikke videoen' }, 404);
  const path = join(dir(), `vaer-${m.groups.key}.${m.groups.ext}`);
  const s = await stat(path).catch(() => null);
  if (!s) return c.json({ error: 'Videoen er ikke lastet ned ennå', code: 'NOT_CACHED' }, 404, { 'Cache-Control': 'no-store' });
  const type = m.groups.ext === 'mp4' ? 'video/mp4' : 'image/jpeg';
  const etag = `"${m.groups.key}-${s.size}-${Math.round(s.mtimeMs)}"`;
  const head = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=604800', ETag: etag, 'X-Content-Type-Options': 'nosniff' };
  if (c.req.header('if-none-match') === etag) return c.body(null, 304, { ETag: etag });
  const range = /^bytes=(\d*)-(\d*)$/.exec(c.req.header('range') ?? '');
  if (range && (range[1] || range[2])) {
    let start = range[1] ? +range[1] : Math.max(0, s.size - +range[2]);
    let end = range[1] && range[2] ? Math.min(+range[2], s.size - 1) : s.size - 1;
    if (start >= s.size || start > end) return c.body(null, 416, { 'Content-Range': `bytes */${s.size}` });
    return new Response(Readable.toWeb(createReadStream(path, { start, end })), { status: 206, headers: { ...head, 'Content-Range': `bytes ${start}-${end}/${s.size}`, 'Content-Length': String(end - start + 1) } });
  }
  return new Response(Readable.toWeb(createReadStream(path)), { status: 200, headers: { ...head, 'Content-Length': String(s.size) } });
}

/** Bare for tester. */
export const _videoReset = (sums) => { ready.clear(); checked = false; running = null; failedAt = 0; if (sums) SUMS = sums; };
export const _videoDir = dir;
