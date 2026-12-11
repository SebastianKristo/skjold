// Felles bakgrunn for Homelab web (begge temaene): Vær, Planeter, Oslo, Eget bilde eller Ingen.
// Valget og visningen (uskarphet, mørklegging, animasjon) lagres per bruker i /api/me/layout (bgType, bgPlanet, …) og deles
// med mobilappene. Bildet kommer fra GET /api/background (serveren laster ned, skalerer og cacher). Feiler kallet eller
// alle bildene, vises gradienten.
// Bildene er alltid ekte fotografier (Wikimedia Commons / NASA); ingenting tegnes eller genereres i nettleseren.
import { api } from './util.js';

export const BG_TYPES = [
  ['weather', 'Vær nå', 'Følger været ute, dag og natt'], // prompt 57: «Vær nå» og «Gradient» (ordlisten)
  ['planets', 'Planeter', 'Jorda, Månen, Jupiter, Mars og Saturn fra NASA'],
  ['oslo', 'Oslo', 'Oslo fra lufta · skifter gjennom dagen'],
  ['custom', 'Eget bilde', 'Ditt opplastede bilde'],
  ['gphoto', 'Google Photos-album', 'Delt album · bytter bilde hver time'], // prompt 46
  ['none', 'Gradient', 'Bare fargeovergang'],
];
export const PLANETS = [['auto', 'Bytt automatisk'], ['earth', 'Jorda'], ['moon', 'Månen'], ['jupiter', 'Jupiter'], ['mars', 'Mars'], ['saturn', 'Saturn']];
const TYPES = BG_TYPES.map((t) => t[0]);
// Reserven når ingen bilder lastes (prompt 21): en rolig gradient, aldri en tegnet planet.
export const FALLBACK_GRAD = 'linear-gradient(170deg,#4a5a6a,#2a3440 60%,#1d242c)';

// Standardvalg. 'cur' (eldre «Ingen bilde» i Vindu og papir) leses som 'none'.
const bg = { type: 'oslo', planet: 'auto', rotate: 'daily', blur: 0, dim: 0, animate: true };
/* Prompt 46 (claude-code-bakgrunn-google-photos-album.md): Google Photos-album (GET/POST/DELETE /api/bg/gphoto, DATA46).
   Godtar ikke serveren bgType «gphoto» i /me/layout ennå (400), huskes valget lokalt – men bare så lenge layout ellers
   står på samme type som da det ble valgt (byttes bakgrunnen på en annen enhet, gjelder det). */
const GP_LS = 'hl_bg_gphoto46';
const gpLocal = () => { try { return JSON.parse(localStorage.getItem(GP_LS) || 'null'); } catch { return null; } };
const gpSetLocal = (v) => { try { if (v) localStorage.setItem(GP_LS, JSON.stringify(v)); else localStorage.removeItem(GP_LS); } catch { /* privat modus */ } };
let gpAlbum = null; // siste svar fra GET /api/bg/gphoto
export const gphotoAlbum = () => gpAlbum;
export async function loadGphoto(force) {
  if (gpAlbum && !force) return gpAlbum;
  try { gpAlbum = await api('/bg/gphoto'); } catch (e) { gpAlbum = { configured: false, error: e.message }; }
  return gpAlbum;
}
/** Lagrer albumlenken (serveren henter bildene). Kaster med serverens melding ved ugyldig lenke. */
export async function setGphoto(url) {
  const r = await api('/bg/gphoto', { method: 'POST', json: { url } }).catch((e) => { throw e; });
  gpAlbum = r; forgetBg('gphoto');
  return r;
}
export async function clearGphoto() {
  await api('/bg/gphoto', { method: 'DELETE' }).catch(() => {});
  gpAlbum = { configured: false }; forgetBg('gphoto');
  if (bg.type === 'gphoto') await saveBg({ type: 'oslo' });
}
export async function nextGphoto() { try { gpAlbum = await api('/bg/gphoto/next', { method: 'POST' }); forgetBg('gphoto'); } catch { /* */ } return gpAlbum; }
export const bgState = () => ({ ...bg });
let known = false; // true når valget er lest fra layout (da brukes ikke det eldre klassiske valget)
export const bgKnown = () => known;

const clamp = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, Math.round(+v))) : d);
const typeOf = (v) => (v === 'cur' ? 'none' : TYPES.includes(v) ? v : null);

/** Leser valget fra layout. bgType vinner; ellers brukes det eldre feltet photo. */
export function setBgFromLayout(l = {}) {
  if (typeOf(l.bgType) || typeOf(l.photo)) known = true;
  bg.type = typeOf(l.bgType) ?? typeOf(l.photo) ?? bg.type;
  const gl = gpLocal();
  if (bg.type !== 'gphoto' && gl?.on && gl.base === bg.type) bg.type = 'gphoto'; else if (bg.type !== 'gphoto' && gl) gpSetLocal(null);
  if (PLANETS.some((p) => p[0] === l.bgPlanet)) bg.planet = l.bgPlanet;
  if (l.bgRotate === 'daily' || l.bgRotate === 'hourly') bg.rotate = l.bgRotate;
  bg.blur = clamp(l.bgBlur, 0, 20, bg.blur);
  bg.dim = clamp(l.bgDim, 0, 60, bg.dim);
  if (typeof l.bgAnimate === 'boolean') bg.animate = l.bgAnimate;
  applyVars();
}

/** Klassisk tema lagrer i tillegg et eldre valg (store.me.bg); oversett mellom dem. */
export const legacyToType = (k) => ({ mane: ['planets', 'moon'], jorda: ['planets', 'earth'], saturn: ['planets', 'saturn'], oslo: ['oslo'], vaer: ['weather'], egen: ['custom'], ingen: ['none'] }[k] ?? null);
export const typeToLegacy = (t, planet) => (t === 'weather' ? 'vaer' : t === 'planets' ? (planet === 'earth' ? 'jorda' : planet === 'saturn' ? 'saturn' : 'mane') : t === 'oslo' ? 'oslo' : t === 'custom' ? 'egen' : 'ingen');

/** Lagrer endringer (patch med bgType/bgPlanet/…). photo speiles for eldre klienter. */
export async function saveBg(patch) {
  known = true;
  if (patch.type !== undefined) bg.type = typeOf(patch.type) ?? bg.type;
  if (patch.planet !== undefined) bg.planet = patch.planet;
  if (patch.rotate !== undefined) bg.rotate = patch.rotate;
  if (patch.blur !== undefined) bg.blur = clamp(patch.blur, 0, 20, 0);
  if (patch.dim !== undefined) bg.dim = clamp(patch.dim, 0, 60, 0);
  if (patch.animate !== undefined) bg.animate = !!patch.animate;
  applyVars();
  const json = { bgType: bg.type, bgPlanet: bg.planet, bgRotate: bg.rotate, bgBlur: bg.blur, bgDim: bg.dim, bgAnimate: bg.animate, photo: bg.type === 'none' ? 'cur' : bg.type };
  if (bg.type === 'gphoto') {
    // Prompt 46: prøv bgType «gphoto»; avviser serveren den, lagres resten og valget huskes lokalt (se gpLocal).
    const base = (await api('/me/layout').catch(() => null))?.bgType ?? 'oslo';
    const ok = await api('/me/layout', { method: 'PUT', json: { ...json, mob2a_bg: 'gphoto', papir_bg_gphoto: gpAlbum?.url ?? undefined } }).then(() => true).catch(() => false);
    if (!ok) { const { bgType, photo, ...rest } = json; await api('/me/layout', { method: 'PUT', json: rest }).catch(() => {}); gpSetLocal({ on: true, base: base === 'gphoto' ? 'oslo' : base }); }
    else gpSetLocal(null);
    document.dispatchEvent(new Event('hl:bg'));
    return;
  }
  gpSetLocal(null);
  await api('/me/layout', { method: 'PUT', json }).catch(() => {});
  document.dispatchEvent(new Event('hl:bg'));
}

/** Uskarphet og mørklegging som CSS-variabler på roten; brukes av fotovinduet og den klassiske bakgrunnen. */
function applyVars() {
  const r = document.documentElement.style;
  r.setProperty('--bg-blur', `${bg.blur}px`);
  document.documentElement.classList.toggle('bg-blurred', bg.blur > 0);
  r.setProperty('--bg-dim', String(bg.dim / 100));
}

/* ---------- Henting ---------- */

const cache = new Map(); // nøkkel → { at, r, url, failed, pending }
const keyOf = (type) => `${type}|${type === 'planets' ? bg.planet : type === 'oslo' ? osloKey41() : ''}`;

/* ---------- Prompt 41 (claude-code-bakgrunn-oslo-dognet.md): Oslo fra lufta, bilde etter tid på døgnet ----------
   Frie Wikimedia Commons-bilder (Getty krever kjøpt lisens), hentet fra serverens bildebuffer (GET /api/background/file/:navn,
   B-B10), aldri direkte fra Commons. Morgen/dag/kveld/natt fra lokal klokke, eller fra soloppgang og
   solnedgang når Vær har dem (setSun41). Innenfor tidsrommet byttes bilde hver hele time (time % antall). Egne opplastede
   Oslo-bilder (serveren) går foran. Kreditering vises i Innstillinger → Tilpass → Bakgrunn, ikke på Hjem. */
export const OSLO41 = {
  morgen: ['Oslo_sett_fra_Nesoddtangen,_2020.jpg', 'Oslo_from_east_IMG_7642_aerial.JPG', 'Oslo_S_aerial.jpg'],
  dag: ['Oslo_Skyline,_drone.jpg', 'Rodeløkka_(7._september_2018).jpg', 'Holmenkollen_aerial.jpg', '2010-10-25_Oslo.jpg', 'Operahuset.jpg', 'Oslo_S_aerial.jpg'],
  kveld: ['Bjørvika_-_Oslo,_Norway_2020-12-23.jpg', 'Oslo_sunset_-_33885192918.jpg', 'Oslo_view.jpg'],
  natt: ['Oslo_at_night.jpg', 'Oslo_night_skyline_2011.jpg', 'Oslo_-_Bjørvika_-_2026.jpg'],
};
const COMMONS41 = 'https://commons.wikimedia.org/wiki/';
export const osloUrl41 = (f, w = 2000) => `/api/background/file/${encodeURIComponent(f)}?w=${w}`;
let sun41 = null; // { rise: ms, set: ms } for i dag
export function setSun41(rise, set) {
  const r = Date.parse(rise), s = Date.parse(set);
  sun41 = Number.isFinite(r) && Number.isFinite(s) ? { rise: r, set: s } : null;
}
/** Tidsrom for et tidspunkt: soloppgang−1 t til +3 t = morgen, solnedgang−2 t til +1 t = kveld, mørkt = natt. */
export function osloSlot41(now = new Date()) {
  const t = now.getTime(), H = 3600_000;
  if (sun41 && new Date(sun41.rise).toDateString() === now.toDateString()) {
    const { rise, set } = sun41;
    if (t >= rise - H && t < rise + 3 * H) return 'morgen';
    if (t >= set - 2 * H && t < set + H) return 'kveld';
    if (t >= rise + 3 * H && t < set - 2 * H) return 'dag';
    return 'natt';
  }
  const h = now.getHours();
  return h >= 5 && h < 10 ? 'morgen' : h >= 10 && h < 16 ? 'dag' : h >= 16 && h < 20 ? 'kveld' : 'natt';
}
export function osloKey41(now = new Date()) { return `${osloSlot41(now)}${now.getHours()}`; }
/** Bildelisten for et tidspunkt: tidsrommets bilder fra timens indeks, så dag-settet. Én adresse per bilde: serveren skalerer selv. */
export function osloUrls41(now = new Date()) {
  const slot = osloSlot41(now), L = OSLO41[slot], i = now.getHours() % L.length;
  const order = [...L.slice(i), ...L.slice(0, i)], rest = slot === 'dag' ? [] : OSLO41.dag.filter((f) => !order.includes(f));
  const files = [...order, ...rest], urls = [];
  for (const f of files) urls.push(osloUrl41(f, 2000));
  return { slot, files, urls };
}
const osloFileOf41 = (url) => { const m = /\/api\/background\/file\/([^?]+)/.exec(url ?? ''); return m ? decodeURIComponent(m[1]) : null; };

function norm(r) {
  if (!r) return null;
  const credit = typeof r.credit === 'string' ? { text: r.credit } : r.credit ?? null;
  return { ...r, credit, fallbacks: r.fallbacks ?? [], gradient: r.gradient || FALLBACK_GRAD, theme_hint: r.theme_hint === 'light' ? 'light' : 'dark' };
}

function tryLoad(urls) {
  return new Promise((res) => {
    const next = (i) => {
      if (i >= urls.length) return res(null);
      const img = new Image();
      img.onload = () => res(urls[i]);
      img.onerror = () => { console.warn('[bakgrunn] fikk ikke lastet', urls[i]); next(i + 1); };
      img.src = urls[i];
    };
    next(0);
  });
}


async function fetchBg(type) {
  if (type === 'gphoto') {
    const a = await loadGphoto(true);
    const cur = a?.current;
    if (!a?.configured || !cur) return { type, image_url: null, fallbacks: [], credit: null, theme_hint: 'dark', gradient: FALLBACK_GRAD, error: a?.error ?? null, unconfigured: !a?.configured };
    return { type, image_url: cur.large, fallbacks: [cur.mobile].filter(Boolean), thumb: cur.thumb, credit: { text: 'Google Photos-album' }, theme_hint: cur.light === 'light' ? 'light' : 'dark', gradient: FALLBACK_GRAD, next: a.nextChangeAt ?? null, error: a.error ?? null };
  }
  const w = Math.round(Math.min(2560, (innerWidth || 1440) * (devicePixelRatio || 1)));
  const h = Math.round(Math.min(2560, (innerHeight || 900) * (devicePixelRatio || 1)));
  try {
    const q = new URLSearchParams({ type, w: String(w), h: String(h), dpr: String(devicePixelRatio || 1) });
    if (type === 'planets') q.set('planet', bg.planet);
    return norm(await api(`/background?${q}`));
  } catch { return null; } // gradienten vises
}

/** Bildet for en type. force henter på nytt; vær og planeter («hver time») byttes også av seg selv. */
export async function resolveBg(type = bg.type, force = false) {
  const key = keyOf(type), hit = cache.get(key);
  const maxAge = type === 'weather' ? 30 * 60_000 : type === 'planets' && bg.rotate === 'hourly' ? 60 * 60_000 : 6 * 3600_000;
  const due = hit?.r?.next ? Date.parse(hit.r.next) <= Date.now() : false;
  if (hit && !force && (hit.pending || (Date.now() - hit.at < maxAge && !due))) return hit.pending ?? hit;
  const ent = { at: Date.now(), r: null, url: null, failed: false };
  ent.pending = (async () => {
    if (type !== 'none') {
      ent.r = await fetchBg(type);
      let urls = [ent.r?.image_url, ...(ent.r?.fallbacks ?? [])].filter(Boolean);
      // Oslo: egne opplastede bilder fra serveren først, ellers Commons-settet for tiden på døgnet (serverens bilder som siste reserve).
      if (type === 'oslo' && !/eget bilde/i.test(ent.r?.credit?.source ?? '')) urls = [...osloUrls41().urls, ...urls];
      ent.url = urls.length ? await tryLoad(urls) : null;
      const f41 = type === 'oslo' ? osloFileOf41(ent.url) : null;
      if (f41) {
        const title = f41.replace(/\.[a-z]+$/i, '').replace(/_/g, ' ');
        ent.r = { ...(ent.r ?? {}), theme_hint: 'dark', credit: { text: `Foto: ${title} · Wikimedia Commons`, author: null, license: null, source: 'Wikimedia Commons', url: `${COMMONS41}File:${encodeURIComponent(f41)}` } };
      }
      ent.failed = !ent.url && (urls.length > 0 || !ent.r);
    }
    ent.pending = null;
    return ent;
  })();
  cache.set(key, ent);
  return ent.pending;
}
export const cachedBg = (type = bg.type) => cache.get(keyOf(type));
export const forgetBg = (type) => { for (const k of [...cache.keys()]) if (k.startsWith(`${type}|`)) cache.delete(k); };

/** Kreditering som tekst (og lenke). */
export function creditOf(ent) {
  const c = ent?.r?.credit;
  if (!c || ent.failed) return { text: '', url: null };
  // Prompt 41: «Foto: {forfatter} · {lisens} · Wikimedia Commons» når forfatter og lisens er kjent.
  const text = c.author && c.license ? `Foto: ${[c.author, c.license, c.source || 'Wikimedia Commons'].filter(Boolean).join(' · ')}` : c.text || [c.author, c.source].filter(Boolean).join(' · ');
  return { text, url: c.url ?? null };
}

/* ---------- Værvideo («Vær nå» som levende bakgrunn) ---------- */
// Serveren velger videoen (værtype × tid på døgnet i Oslo) og sender video {url, poster_url} når den er lastet ned. Her
// spilles den bare av: dempet, i løkke, over bildet, som står som reserve til videoen faktisk spiller. Ingen video når
// brukeren har slått av animasjon, ber om redusert bevegelse eller sparer data.
const saveData = () => !!navigator.connection?.saveData;
export const videoAllowed = () => bg.animate && !reduced() && !saveData();

/** Legger (eller fjerner) videoen i host. host har position:absolute/relative; videoen fyller den. */
export function bgVideo(host, video) {
  if (!host) return;
  let v = host.querySelector(':scope > video.bg-video');
  const url = video?.url && videoAllowed() ? video.url : null;
  if (!url) { if (v) { v.pause(); v.remove(); } host.classList.remove('has-video'); return; }
  if (v?.dataset.src === url) { if (v.paused && !document.hidden) v.play().catch(() => {}); return; }
  const nv = document.createElement('video');
  nv.className = 'bg-video';
  Object.assign(nv, { muted: true, defaultMuted: true, loop: true, playsInline: true, autoplay: true, preload: 'auto', disablePictureInPicture: true });
  nv.setAttribute('aria-hidden', 'true'); nv.setAttribute('playsinline', ''); nv.setAttribute('muted', '');
  if (video.poster_url) nv.poster = video.poster_url;
  nv.dataset.src = url;
  // Tones inn når den spiller; den gamle videoen står til da, så det aldri blinker.
  nv.addEventListener('playing', () => { nv.classList.add('on'); host.classList.add('has-video'); if (v && v !== nv) setTimeout(() => v.remove(), 700); }, { once: true });
  nv.addEventListener('error', () => { nv.remove(); if (!host.querySelector('video.bg-video')) host.classList.remove('has-video'); }, { once: true });
  nv.src = url;
  host.appendChild(nv);
  nv.play().catch(() => {}); // autoplay kan nektes; da står bildet
}
// Spar batteri: pause når fanen er skjult.
document.addEventListener('visibilitychange', () => {
  document.querySelectorAll('video.bg-video').forEach((v) => { if (document.hidden) v.pause(); else v.play().catch(() => {}); });
});

/* ---------- Partikler (regn og snø) ---------- */

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const parts = new WeakMap();

/** Tegner diskret regn eller snø i host (et element med position:relative). Fjernes når kind er null.
 *  Bevegelsen regnes fra tiden som har gått (ikke per bilde), så den er like rask på 60 og 120 Hz og tegnes i full bildefrekvens.
 *  Før var den låst til 30 bilder i sekundet (hakket på mobil), leste bredden hvert bilde (tvungen layout under sidebytter), var
 *  uskarp på Retina og gikk videre når fotovinduet var rullet ut av syne. */
export function particles(host, kind) {
  if (!host) return;
  const old = parts.get(host);
  const want = kind && bg.animate && !reduced() ? kind : null;
  if (old?.kind === want) return;
  if (old) { old.stop(); parts.delete(host); }
  if (!want) return;
  const cv = document.createElement('canvas');
  cv.className = 'bg-particles'; cv.setAttribute('aria-hidden', 'true');
  host.appendChild(cv);
  const ctx = cv.getContext('2d');
  const rain = want === 'rain';
  let w = 1, h = 1, raf = 0, last = 0, seen = true;
  const drops = [];
  const size = () => {
    const r = host.getBoundingClientRect(), dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const nw = Math.max(1, Math.round(r.width)), nh = Math.max(1, Math.round(r.height));
    for (const p of drops) { p.x *= nw / w; p.y *= nh / h; }
    w = nw; h = nh;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  size();
  // Fart i px per bilde ved 60 Hz, som før.
  for (let i = 0; i < (rain ? 90 : 60); i++) drops.push({ x: Math.random() * w, y: Math.random() * h, v: rain ? 7 + Math.random() * 6 : 0.6 + Math.random() * 1.2, r: rain ? 10 + Math.random() * 12 : 1 + Math.random() * 2.2, d: Math.random() * Math.PI * 2 });
  const step = (t) => {
    raf = 0;
    if (!host.isConnected) { parts.get(host)?.stop(); parts.delete(host); return; } // siden er tegnet på nytt uten dette fotovinduet
    if (document.hidden || !seen) { last = 0; return; }
    const k = last ? Math.min(3, (t - last) / (1000 / 60)) : 1; // etter en pause hopper ikke dråpene
    last = t;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1;
    if (rain) ctx.beginPath();
    for (const p of drops) {
      if (rain) { ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - 1.5, p.y + p.r); p.y += p.v * k; p.x -= 0.3 * k; }
      else { p.d += 0.02 * k; ctx.beginPath(); ctx.arc(p.x + Math.sin(p.d) * 6, p.y, p.r, 0, Math.PI * 2); ctx.fill(); p.y += p.v * k; }
      if (p.y > h + 20) { p.y = -20; p.x = Math.random() * w; }
    }
    if (rain) ctx.stroke(); // én strek for alle dråpene i stedet for 90
    raf = requestAnimationFrame(step);
  };
  const run = () => { if (!raf && seen && !document.hidden) raf = requestAnimationFrame(step); };
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(size) : null;
  ro?.observe(host);
  const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }) : null;
  io?.observe(host);
  const vis = () => run();
  document.addEventListener('visibilitychange', vis);
  parts.set(host, { kind: want, stop() { cancelAnimationFrame(raf); raf = 0; ro?.disconnect(); io?.disconnect(); document.removeEventListener('visibilitychange', vis); cv.remove(); } });
  run();
}
