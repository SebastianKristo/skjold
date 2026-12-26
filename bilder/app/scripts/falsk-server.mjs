#!/usr/bin/env node
// Falsk Skjold Bilder-server med testdata, så appen kan kjøres og testes uten den ekte serveren.
// Følger API-et i bilder/docs/KONTRAKT.md. Bildene er tegnet som SVG (landskap, strand, snø, solnedgang,
// med «personer» der ansiktsboksene er), med ekte thumbhash. Videoen lages med ffmpeg hvis den finnes.
//
//   node scripts/falsk-server.mjs                 → http://localhost:2290 (web-appen fra dist/ hvis den er bygget)
//   PORT=2291 WEB_DIR=dist FALSK_TOM=1 node …     → tom server som ber om førstegangsoppsett (needsAdmin)
//
// Innlogging: admin@eksempel.no / skjold123 (administrator) eller ola@eksempel.no / skjold123.

import http from 'node:http';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { rgbaToThumbHash } from 'thumbhash';

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 2290);
const WEB_DIR = resolve(HERE, '..', process.env.WEB_DIR ?? 'dist');
const EMPTY = process.env.FALSK_TOM === '1';
const NOW = process.env.FALSK_NA ? new Date(process.env.FALSK_NA) : new Date();

// ---------- Tilfeldig, men likt hver gang ----------
let seed = 20261129;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const between = (a, b) => a + rnd() * (b - a);

// ---------- Testdata ----------
const PLACES = [
  { city: 'Oslo', country: 'Norge', lat: 59.913, lon: 10.752, w: 6 },
  { city: 'Bergen', country: 'Norge', lat: 60.392, lon: 5.324, w: 3 },
  { city: 'Tromsø', country: 'Norge', lat: 69.649, lon: 18.956, w: 2 },
  { city: 'Trondheim', country: 'Norge', lat: 63.43, lon: 10.395, w: 2 },
  { city: 'Reine', country: 'Norge', lat: 67.932, lon: 13.089, w: 2 },
  { city: 'Stavanger', country: 'Norge', lat: 58.97, lon: 5.733, w: 1 },
  { city: 'Kristiansand', country: 'Norge', lat: 58.146, lon: 7.996, w: 2 },
  { city: 'Ålesund', country: 'Norge', lat: 62.472, lon: 6.155, w: 1 },
  { city: 'København', country: 'Danmark', lat: 55.676, lon: 12.568, w: 1 },
  { city: 'Stockholm', country: 'Sverige', lat: 59.329, lon: 18.069, w: 1 },
  { city: 'Roma', country: 'Italia', lat: 41.902, lon: 12.496, w: 1 },
  { city: 'Barcelona', country: 'Spania', lat: 41.385, lon: 2.173, w: 1 },
];
const PEOPLE_DEF = [
  ['Nora', '#e0705a'], ['Jonas', '#7a8cff'], ['Sofie', '#5fb3a1'], ['Jakob', '#f0c46a'], ['Mormor Ingrid', '#b04a9a'],
  ['Ola', '#c98f5a'], [null, '#8f9bb3'], [null, '#a3b88c'], [null, '#d28ba0'],
];
const CAMERAS = [
  { make: 'Apple', model: 'iPhone 16 Pro', lens: 'iPhone 16 Pro bakre kamera 6,8 mm f/1,78', f: 1.78, fl: 24 },
  { make: 'Apple', model: 'iPhone 13', lens: 'iPhone 13 bakre kamera 5,1 mm f/1,6', f: 1.6, fl: 26 },
  { make: 'FUJIFILM', model: 'X100V', lens: 'Fujinon 23 mm f/2', f: 2, fl: 23 },
  { make: 'Sony', model: 'ILCE-7M4', lens: 'FE 24-70 mm F2.8 GM II', f: 2.8, fl: 35 },
  { make: 'Google', model: 'Pixel 9', lens: 'Pixel 9 bakre kamera', f: 1.68, fl: 25 },
];
const SCENES = {
  sommer: { sky: ['#5aa7e8', '#bfe3ff'], ground: '#4f8f45', mount: ['#3d6d5a', '#2d5546'], label: ['fjell', 'skog', 'blomst', 'sykkel', 'hund'] },
  strand: { sky: ['#4fa3e3', '#d8f0ff'], ground: '#e8d29c', water: '#2f86b8', mount: ['#6c8fa5', '#56788d'], label: ['strand', 'båt', 'hund'] },
  vinter: { sky: ['#9fb8d6', '#e6eef7'], ground: '#f3f6fa', mount: ['#c9d6e5', '#aebfd3'], label: ['snø', 'fjell', 'ski'] },
  kveld: { sky: ['#2e2a5e', '#f08a5d'], ground: '#2d2a3a', water: '#4a3d6b', mount: ['#3c2f55', '#2a2240'], label: ['solnedgang', 'båt', 'fjell'] },
  by: { sky: ['#87a9c9', '#dbe6ee'], ground: '#7d7f86', mount: ['#9a8f84', '#6f6760'], label: ['bil', 'sykkel', 'kafé', 'bygning'] },
  fest: { sky: ['#3b2b2b', '#7a4b3a'], ground: '#5b3d30', mount: ['#6b4a3c', '#4a3328'], label: ['kake', 'bord', 'blomst'] },
};
const TAGS = ['sommer', 'jul', 'hytta', 'ferie', 'bursdag', 'familie'];

function sceneFor(date, place) {
  const m = date.getMonth();
  if (rnd() < 0.12) return 'fest';
  if (['Oslo', 'København', 'Stockholm', 'Roma', 'Barcelona'].includes(place?.city) && rnd() < 0.5) return 'by';
  if (m === 11 || m <= 2) return rnd() < 0.7 ? 'vinter' : 'kveld';
  if (m >= 5 && m <= 7) return rnd() < 0.45 ? 'strand' : rnd() < 0.3 ? 'kveld' : 'sommer';
  return rnd() < 0.25 ? 'kveld' : 'sommer';
}

const people = PEOPLE_DEF.map(([name, color], i) => ({ id: `p${i + 1}`, name, color, birth_date: null, is_hidden: false }));
const assets = [];
const faces = [];
const albums = [];
const sharedLinks = [];

function makeAsset(date, opts = {}) {
  const id = randomUUIDFrom(assets.length);
  const place = opts.noGps ? null : (opts.place ?? weighted(PLACES));
  const sceneKey = opts.scene ?? sceneFor(date, place);
  const sc = SCENES[sceneKey];
  const video = opts.video ?? rnd() < 0.07;
  const portrait = !video && rnd() < 0.3;
  const wide = video || rnd() < 0.15;
  const [w, h] = portrait ? [3024, 4032] : wide ? [1920, 1080] : [4032, 3024];
  const cam = pick(CAMERAS);
  const mounts = Array.from({ length: 2 }, (_, k) => {
    const pts = [[0, 0.62 + k * 0.06]];
    const n = 4 + Math.floor(rnd() * 4);
    for (let j = 1; j < n; j++) pts.push([j / n, between(0.28 + k * 0.08, 0.55 + k * 0.05)]);
    pts.push([1, 0.6 + k * 0.05]);
    return { color: sc.mount[k], pts };
  });
  const scene = {
    key: sceneKey, sky: sc.sky, ground: sc.ground, water: sc.water ?? null, horizon: between(0.62, 0.72), mounts,
    sun: sceneKey === 'fest' ? null : { x: between(0.15, 0.85), y: between(0.12, 0.35), r: between(0.04, 0.08), color: sceneKey === 'kveld' ? '#ffb36b' : '#fff6d6' },
  };
  const a = {
    id, type: video ? 'video' : 'image', taken_at: date.toISOString(), width: w, height: h, duration_ms: video ? Math.round(between(4, 95)) * 1000 : null,
    is_favorite: rnd() < 0.08, is_archived: rnd() < 0.015, is_trashed: false, trashed_at: null,
    lat: place ? place.lat + between(-0.04, 0.04) : null, lon: place ? place.lon + between(-0.06, 0.06) : null,
    city: place?.city ?? null, country: place?.country ?? null,
    camera_make: cam.make, camera_model: cam.model, lens: cam.lens, iso: pick([50, 64, 100, 200, 400, 800, 1600]), aperture: cam.f,
    shutter: pick(['1/60', '1/125', '1/250', '1/500', '1/1000', '1/30']), focal_length: cam.fl, file_size: Math.round(between(1.8, 6.5) * 1024 * 1024) * (video ? 12 : 1),
    original_file_name: `${video ? 'VID' : 'IMG'}_${String(1000 + assets.length).padStart(4, '0')}.${video ? 'MOV' : cam.make === 'Apple' ? 'HEIC' : 'JPG'}`,
    timezone: 'Europe/Oslo', description: null, source: 'library', scene, objects: [], tags: [], thumbhash: null,
    viewed_at: null, edited_at: null, created_at: null,
  };
  // Mappen på serveren: /bilder/familie/<år>/<sted>/<fil> (som et eksternt bibliotek).
  a.original_path = `/bilder/familie/${date.getFullYear()}/${place?.city ?? 'Diverse'}/${a.original_file_name}`;
  // Ting (objekter) og stikkord
  const labels = new Set();
  const nObj = rnd() < 0.7 ? 1 + Math.floor(rnd() * 2) : 0;
  for (let k = 0; k < nObj; k++) labels.add(pick(sc.label));
  a.objects = [...labels].map((l) => ({ label: l, label_en: l, score: Number(between(0.6, 0.98).toFixed(2)), box: null }));
  if (date.getMonth() >= 5 && date.getMonth() <= 7 && rnd() < 0.4) a.tags.push('sommer');
  if (date.getMonth() === 11 && date.getDate() >= 20 && rnd() < 0.7) a.tags.push('jul');
  if (rnd() < 0.08) a.tags.push(pick(TAGS));
  a.tags = [...new Set(a.tags)];
  // Ansikter
  if (!video && (sceneKey === 'fest' || rnd() < 0.42)) {
    const n = 1 + Math.floor(rnd() * (sceneKey === 'fest' ? 4 : 3));
    const used = new Set();
    for (let k = 0; k < n; k++) {
      const p = rnd() < 0.85 ? pick(people.slice(0, 6)) : pick(people.slice(6));
      if (used.has(p.id)) continue;
      used.add(p.id);
      const fw = between(0.09, 0.16), cx = (k + 0.5) / n + between(-0.05, 0.05), cy = between(0.42, 0.56);
      const fh = fw * (w / h);
      faces.push({ id: `f${faces.length + 1}`, asset_id: id, person_id: p.id, x1: cx - fw / 2, y1: cy - fh / 2, x2: cx + fw / 2, y2: cy + fh / 2 });
    }
  }
  a.thumbhash = thumbhashFor(a);
  assets.push(a);
  return a;
}

function weighted(list) {
  const total = list.reduce((s, x) => s + x.w, 0);
  let r = rnd() * total;
  for (const x of list) { r -= x.w; if (r <= 0) return x; }
  return list[0];
}

function randomUUIDFrom(n) {
  const hex = (n * 2654435761 >>> 0).toString(16).padStart(8, '0');
  return `${hex}-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

// ---------- Bildene: SVG og thumbhash fra samme tegning ----------
const hexToRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

function inPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function mountainPoly(m) { return [...m.pts, [1, 1], [0, 1]]; }

const facesOf = (a) => faces.filter((f) => f.asset_id === a.id);

function faceAt(a, x, y, list) {
  for (const f of list) {
    const p = people.find((q) => q.id === f.person_id);
    const cx = (f.x1 + f.x2) / 2, cy = (f.y1 + f.y2) / 2, rx = (f.x2 - f.x1) / 2, ry = (f.y2 - f.y1) / 2;
    if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) return '#e8c3a6';
    const sy = f.y2 + ry * 0.2, srx = rx * 2, sry = ry * 2.2;
    if (y > sy && ((x - cx) / srx) ** 2 + ((y - sy - sry) / sry) ** 2 <= 1) return p.color;
  }
  return null;
}

function sample(a, x, y, list) {
  const s = a.scene;
  const fc = faceAt(a, x, y, list);
  if (fc) return hexToRgb(fc);
  if (y > s.horizon) {
    if (s.water && y < s.horizon + 0.12) return hexToRgb(s.water);
    return hexToRgb(s.ground);
  }
  for (let k = s.mounts.length - 1; k >= 0; k--) if (inPoly(x, y, mountainPoly(s.mounts[k]))) return hexToRgb(s.mounts[k].color);
  if (s.sun) {
    const d = Math.hypot((x - s.sun.x) * (a.width / a.height), y - s.sun.y);
    if (d < s.sun.r) return hexToRgb(s.sun.color);
  }
  return mix(hexToRgb(s.sky[0]), hexToRgb(s.sky[1]), y / s.horizon);
}

function thumbhashFor(a) {
  if (a.skjerm) return null;
  const max = 64;
  const w = a.width >= a.height ? max : Math.round((max * a.width) / a.height);
  const h = a.height >= a.width ? max : Math.round((max * a.height) / a.width);
  const rgba = new Uint8Array(w * h * 4);
  const list = facesOf(a);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = sample(a, (x + 0.5) / w, (y + 0.5) / h, list);
    const i = (y * w + x) * 4;
    rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = b; rgba[i + 3] = 255;
  }
  return Buffer.from(rgbaToThumbHash(w, h, rgba)).toString('base64');
}

function svgFor(a, maxSide) {
  if (a.skjerm) return skjermSvg(a, maxSide);
  const s = a.scene;
  const W = a.width >= a.height ? maxSide : Math.round((maxSide * a.width) / a.height);
  const H = a.height >= a.width ? maxSide : Math.round((maxSide * a.height) / a.width);
  const P = (x, y) => `${(x * W).toFixed(1)},${(y * H).toFixed(1)}`;
  let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
  out += `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.sky[0]}"/><stop offset="1" stop-color="${s.sky[1]}"/></linearGradient></defs>`;
  out += `<rect width="${W}" height="${H}" fill="url(#s)"/>`;
  if (s.sun) out += `<circle cx="${s.sun.x * W}" cy="${s.sun.y * H}" r="${s.sun.r * H}" fill="${s.sun.color}"/>`;
  for (const m of s.mounts) out += `<polygon points="${mountainPoly(m).map(([x, y]) => P(x, y)).join(' ')}" fill="${m.color}"/>`;
  out += `<rect y="${s.horizon * H}" width="${W}" height="${H}" fill="${s.ground}"/>`;
  if (s.water) out += `<rect y="${s.horizon * H}" width="${W}" height="${0.12 * H}" fill="${s.water}"/>`;
  for (const f of faces.filter((x) => x.asset_id === a.id)) {
    const p = people.find((q) => q.id === f.person_id);
    const cx = ((f.x1 + f.x2) / 2) * W, cy = ((f.y1 + f.y2) / 2) * H, rx = ((f.x2 - f.x1) / 2) * W, ry = ((f.y2 - f.y1) / 2) * H;
    out += `<ellipse cx="${cx}" cy="${f.y2 * H + ry * 0.2 + ry * 2.2}" rx="${rx * 2}" ry="${ry * 2.2}" fill="${p.color}"/>`;
    out += `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#e8c3a6"/>`;
    out += `<ellipse cx="${cx}" cy="${cy - ry * 0.75}" rx="${rx * 1.02}" ry="${ry * 0.45}" fill="#4a3426"/>`;
  }
  return out + '</svg>';
}

/** Et skjermbilde: en enkel app med toppfelt, kort og linjer (egne former, ingen ekte apper). */
function skjermSvg(a, maxSide) {
  const W = a.width >= a.height ? maxSide : Math.round((maxSide * a.width) / a.height);
  const H = a.height >= a.width ? maxSide : Math.round((maxSide * a.height) / a.width);
  const [bg, kort, aksent] = a.skjerm;
  let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 100 ${(100 * H) / W}">`;
  const h = (100 * H) / W;
  out += `<rect width="100" height="${h}" fill="${bg}"/><rect x="6" y="${h * 0.06}" width="48" height="5" rx="2.5" fill="${aksent}"/>`;
  for (let k = 0; k < 4; k++) {
    const y = h * 0.16 + k * h * 0.2;
    out += `<rect x="6" y="${y}" width="88" height="${h * 0.16}" rx="4" fill="${kort}"/>`;
    out += `<rect x="11" y="${y + 4}" width="${40 + (k % 2) * 20}" height="3" rx="1.5" fill="${aksent}" opacity="0.9"/>`;
    out += `<rect x="11" y="${y + 10}" width="${60 - (k % 3) * 12}" height="2.5" rx="1.2" fill="#9a9a95"/>`;
  }
  return out + '</svg>';
}

function personSvg(p) {
  const initial = (p.name ?? '?').slice(0, 1);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><rect width="256" height="256" fill="${p.color}"/>` +
    `<ellipse cx="128" cy="250" rx="96" ry="70" fill="rgba(0,0,0,0.25)"/><circle cx="128" cy="112" r="62" fill="#e8c3a6"/>` +
    `<path d="M66 104c4-40 32-62 62-62s58 22 62 62c-16-18-38-26-62-26s-46 8-62 26z" fill="#4a3426"/>` +
    `<text x="128" y="236" font-family="sans-serif" font-size="34" font-weight="700" text-anchor="middle" fill="rgba(255,255,255,0.85)">${initial}</text></svg>`;
}

// ---------- Lag biblioteket ----------
function build() {
  const start = new Date(NOW.getFullYear() - 3, 0, 1).getTime();
  const end = NOW.getTime() - 3600_000;
  // Hendelser (turer, fester) med mange bilder samme dag, og spredte enkeltbilder.
  for (let e = 0; e < 90; e++) {
    const t = between(start, end);
    const place = weighted(PLACES);
    const n = 3 + Math.floor(rnd() * 18);
    for (let k = 0; k < n; k++) makeAsset(new Date(t + k * between(60_000, 1_800_000)), { place });
  }
  for (let k = 0; k < 420; k++) makeAsset(new Date(between(start, end)), { noGps: rnd() < 0.3 });
  // Minner: bilder rundt dagens dato for ett og to år siden, og noen fra i dag og i går.
  for (const yrs of [1, 2, 3]) {
    const d = new Date(NOW); d.setFullYear(d.getFullYear() - yrs);
    for (let k = 0; k < 6 + yrs; k++) makeAsset(new Date(d.getTime() + between(-2, 2) * 86400_000), { place: PLACES[0] });
  }
  for (let k = 0; k < 7; k++) makeAsset(new Date(NOW.getTime() - between(0.1, 30) * 3600_000), { place: PLACES[0] });
  assets.sort((a, b) => (a.taken_at < b.taken_at ? 1 : -1));
  // Album
  const byCity = (c) => assets.filter((a) => a.city === c).slice(0, 60).map((a) => a.id);
  const albumDefs = [
    ['Sommer i Lofoten', 'Reine, rorbuer og midnattssol', byCity('Reine')],
    ['Jul', 'Julaften hos mormor', assets.filter((a) => a.tags.includes('jul')).map((a) => a.id)],
    ['Hytta', null, assets.filter((a) => a.scene.key === 'vinter').slice(0, 40).map((a) => a.id)],
    ['Barcelona', 'Byferie', byCity('Barcelona')],
    ['Bergen', null, byCity('Bergen')],
    ['Favorittbilder av Nora', null, faces.filter((f) => f.person_id === 'p1').slice(0, 30).map((f) => f.asset_id)],
  ];
  for (const [name, description, ids] of albumDefs) {
    const uniq = [...new Set(ids)];
    albums.push({ id: `al${albums.length + 1}`, name, description, asset_ids: uniq, cover_asset_id: uniq[0] ?? null, created_at: new Date(NOW.getTime() - albums.length * 86400_000 * 20).toISOString(), members: albums.length === 0 ? [{ user_id: 'u2', name: 'Ola Nordmann', email: 'ola@eksempel.no', role: 'viewer' }, { user_id: 'u3', name: 'Ingrid', email: 'ingrid@eksempel.no', role: 'editor' }] : [] });
  }
  sharedLinks.push({ id: 'sl1', key: 'Lofoten2025abc', album_id: 'al1', asset_ids: [], password: null, expires_at: null, allow_download: true, created_at: new Date(NOW.getTime() - 40 * 86400_000).toISOString() });
  sharedLinks.push({ id: 'sl2', key: 'q8XyBursdag', album_id: null, asset_ids: assets.slice(10, 14).map((a) => a.id), password: 'hemmelig', expires_at: new Date(NOW.getTime() + 7 * 86400_000).toISOString(), allow_download: false, created_at: new Date(NOW.getTime() - 3 * 86400_000).toISOString() });
}
build();
// Levende bilder (uten å bruke rnd, så resten av testdataene blir som før): hvert tredje bilde fra iPhone og Pixel,
// og det nyeste bildet, så skjermbildene har et levende bilde øverst.
assets.forEach((a, i) => { if (a.type === 'image' && ['Apple', 'Google'].includes(a.camera_make) && i % 3 === 0) a.live = true; });
const newestImage = assets.find((a) => a.type === 'image');
if (newestImage) newestImage.live = true;
for (const a of assets) if (a.live) { a.live_photo_video_id = `${a.id.slice(0, 24)}live${a.id.slice(28)}`; a.live_duration_ms = 2500; }
// Nylig lagt til (de nyeste bildene først, med litt variasjon), sett og redigert.
assets.forEach((a, i) => { a.created_at = new Date(NOW.getTime() - (i * 37 + Math.floor(rnd() * 30)) * 60_000).toISOString(); });
for (const [k, i] of [3, 18, 41, 77, 120, 9].entries()) if (assets[i]) assets[i].viewed_at = new Date(NOW.getTime() - k * 3600_000).toISOString();
for (const [k, i] of [25, 64, 150].entries()) if (assets[i]) { assets[i].edited_at = new Date(NOW.getTime() - k * 86400_000).toISOString(); assets[i].description = 'Redigert beskrivelse'; }
albums.push({ id: 'al-ola', name: 'Turer med Ola', description: null, asset_ids: assets.filter((a) => a.city === 'Tromsø').slice(0, 20).map((a) => a.id), cover_asset_id: null, created_at: new Date(NOW.getTime() - 90 * 86400_000).toISOString(), members: [{ user_id: 'u1', name: 'Kari Nordmann', email: 'admin@eksempel.no', role: 'viewer' }], owner_id: 'u2', owner_name: 'Ola Nordmann' });

// Skjermbilder (uten rnd, så resten av testdataene blir som før): PNG uten kamera fra iPhone, Android og Mac.
const SKJERM_FARGER = [['#f4f1ea', '#ffffff', '#d9a441'], ['#101012', '#1f1f22', '#7a8cff'], ['#eaf2ef', '#ffffff', '#5fb3a1'], ['#121417', '#23262b', '#e0705a']];
for (let k = 0; k < 18; k++) {
  const mac = k % 6 === 5;
  const date = new Date(NOW.getTime() - (k * 9.5 + 0.4) * 86400_000);
  const navn = mac ? `Skjermbilde ${date.toISOString().slice(0, 10)} kl. 10.${String(10 + k).padStart(2, '0')}.00.png`
    : k % 3 === 1 ? `Screenshot_${date.toISOString().slice(0, 10).replaceAll('-', '')}-1012${String(k).padStart(2, '0')}.png` : `IMG_${8100 + k}.PNG`;
  const [w, h] = mac ? [2880, 1800] : [1179, 2556];
  const a = {
    id: randomUUIDFrom(assets.length), type: 'image', taken_at: date.toISOString(), width: w, height: h, duration_ms: null,
    is_favorite: k === 4, is_archived: false, is_trashed: false, trashed_at: null, lat: null, lon: null, city: null, country: null,
    camera_make: null, camera_model: null, lens: null, iso: null, aperture: null, shutter: null, focal_length: null,
    file_size: (mac ? 3.1 : 1.4) * 1024 * 1024, original_file_name: navn, mime_type: 'image/png', timezone: 'Europe/Oslo', description: null,
    source: 'library', scene: { key: 'skjerm' }, skjerm: SKJERM_FARGER[k % 4], objects: [], tags: [], thumbhash: null,
    viewed_at: null, edited_at: null, created_at: new Date(date.getTime() + 60_000).toISOString(),
  };
  a.original_path = `/bilder/skjermbilder/${navn}`;
  assets.push(a);
}
assets.sort((a, b) => (a.taken_at < b.taken_at ? 1 : -1));

// ---------- Filter og sortering (som server/src/bibliotekFilter.ts) ----------
const SKJERM_NAVN = /(screenshot|screen shot|skjermbilde|skjermdump|bildschirmfoto)/i;
const FILTER_FN = {
  image: (a) => a.type === 'image',
  video: (a) => a.type === 'video',
  live: (a) => Boolean(a.live),
  favorite: (a) => a.is_favorite,
  screenshot: (a) => a.type === 'image' && (SKJERM_NAVN.test(a.original_file_name) || (/\.png$/i.test(a.original_file_name) && !a.camera_make && !a.camera_model && !a.lens)),
  selfie: (a) => a.type === 'image' && /front/i.test(a.lens ?? ''),
  raw: (a) => a.type === 'image' && /\.(dng|cr2|cr3|nef|arw|raf|orf|rw2)$/i.test(a.original_file_name),
  panorama: (a) => a.type === 'image' && (/^pano/i.test(a.original_file_name) || (a.camera_model && a.width >= 2 * a.height)),
  no_location: (a) => a.lat == null && a.city == null,
};
function filtrer(list, q) {
  const f = q.filter || (['image', 'video', 'live', 'screenshot'].includes(q.type) ? q.type : '');
  return f && f !== 'all' && FILTER_FN[f] ? list.filter(FILTER_FN[f]) : list;
}
const SORT_FN = {
  newest: (a, b) => (a.taken_at < b.taken_at ? 1 : -1),
  oldest: (a, b) => (a.taken_at < b.taken_at ? -1 : 1),
  added: (a, b) => (a.created_at < b.created_at ? 1 : -1),
  size: (a, b) => b.file_size - a.file_size,
  name: (a, b) => a.original_file_name.toLowerCase().localeCompare(b.original_file_name.toLowerCase()),
};
const SIDE = 300;
function tidslinje(q) {
  const sort = SORT_FN[q.sort] ? q.sort : 'newest';
  const list = filtrer(visible(), q).sort(SORT_FN[sort]);
  if (sort === 'size' || sort === 'name') return { sort, list, nokkel: (a) => `side-${Math.floor(list.indexOf(a) / SIDE) + 1}` };
  return { sort, list, nokkel: (a) => (sort === 'added' ? a.created_at : a.taken_at).slice(0, 7) };
}

const users = EMPTY ? [] : [
  { id: 'u1', email: 'admin@eksempel.no', name: 'Kari Nordmann', role: 'admin', password: 'skjold123', skjold_sub: 'skjold-sub-1' },
  { id: 'u2', email: 'ola@eksempel.no', name: 'Ola Nordmann', role: 'user', password: 'skjold123', skjold_sub: null, quota_bytes: 200e9, used_bytes: 143e9 },
  { id: 'u3', email: 'trond@eksempel.no', name: 'Trond Berg', role: 'user', password: null, skjold_sub: 'skjold-sub-3', used_bytes: 61e9, immich: { immich_id: 'im-3', name: 'Trond', email: 'trond@eksempel.no' } },
  { id: 'u4', email: 'per@eksempel.no', name: 'Per Lund', role: 'user', password: 'skjold123', skjold_sub: null, is_disabled: true, used_bytes: 2.1e9 },
];
const tokens = new Map();
const libraries = [{ id: 'lib1', path: '/bilder/familie', exclude: ['**/@eaDir/**'], scan_cron: '0 3 * * *', asset_count: assets.length }];
const GAMMEL_TOM = { tilstand: 'tom', mappe: null, kilde: null, merknader: [], brukere: [], totalt: 0, resultat: null, feil: null, i_bruk: false };
let gammel = { ...GAMMEL_TOM };
const immich = { status: 'idle', startedAt: 0 };
const pair = { status: 'none', startedAt: 0, auto: false, key: false };

// ---------- Video ----------
const CACHE = join(tmpdir(), 'skjold-bilder-falsk');
mkdirSync(CACHE, { recursive: true });
const VIDEO = join(CACHE, 'video.mp4');
if (!existsSync(VIDEO)) {
  try {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=960x540:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100', '-t', '6', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', '-shortest', '-movflags', '+faststart', VIDEO]);
  } catch { console.warn('Fant ikke ffmpeg: videoene kan ikke spilles av.'); }
}

// ---------- Hjelpere ----------
const summary = (a) => ({
  id: a.id, type: a.type, taken_at: a.taken_at, width: a.width, height: a.height, duration_ms: a.duration_ms, is_favorite: a.is_favorite,
  is_archived: a.is_archived, is_trashed: a.is_trashed, thumbhash: a.thumbhash, lat: a.lat, lon: a.lon, city: a.city, country: a.country,
  original_name: a.original_file_name, file_size: a.file_size, source: a.source,
  live: Boolean(a.live), live_photo_video_id: a.live_photo_video_id ?? null,
});
const visible = () => assets.filter((a) => !a.is_trashed && !a.is_archived);
const personCount = (id) => new Set(faces.filter((f) => f.person_id === id).map((f) => f.asset_id)).size;
const personAssets = (id) => { const ids = new Set(faces.filter((f) => f.person_id === id).map((f) => f.asset_id)); return visible().filter((a) => ids.has(a.id)); };

function detail(a) {
  return {
    ...summary(a),
    description: a.description, file_size: a.file_size, timezone: a.timezone,
    // Bildene fra iPhone er lastet opp fra telefonen, resten ligger i en mappe på serveren.
    ...(a.camera_make === 'Apple' ? { source: 'upload', device_id: 'ios-eksempel' } : {}),
    created_at: a.created_at ?? a.taken_at, is_owner: true,
    exif: { camera_make: a.camera_make, camera_model: a.camera_model, lens: a.lens, iso: a.iso, aperture: a.aperture, shutter: a.shutter, focal_length: a.focal_length, file_size: a.file_size, timezone: a.timezone },
    faces: faces.filter((f) => f.asset_id === a.id).map((f) => {
      const p = people.find((q) => q.id === f.person_id);
      return { id: f.id, person: p ? { id: p.id, name: p.name } : null, box: { x1: f.x1, y1: f.y1, x2: f.x2, y2: f.y2 } };
    }),
    objects: a.objects,
    tags: a.tags.map((t) => ({ id: `t-${t}`, name: t })),
    albums: albums.filter((al) => al.asset_ids.includes(a.id)).map((al) => ({ id: al.id, name: al.name })),
    live_video: a.live ? { id: a.live_photo_video_id, duration_ms: a.live_duration_ms, ready: true } : null,
  };
}

function albumJson(al, withAssets = false) {
  const list = al.asset_ids.map((id) => assets.find((a) => a.id === id)).filter((a) => a && !a.is_trashed);
  const dates = list.map((a) => a.taken_at).sort();
  return {
    role: al.owner_id && al.owner_id !== 'u1' ? 'viewer' : 'owner', owner_name: al.owner_name ?? 'Kari Nordmann',
    updated_at: al.updated_at ?? al.created_at, end_date: dates[dates.length - 1] ?? null,
    id: al.id, name: al.name, description: al.description, cover_asset_id: al.cover_asset_id ?? list[0]?.id ?? null, count: list.length,
    created_at: al.created_at, members: al.members, shared: al.members.length > 0 || sharedLinks.some((l) => l.album_id === al.id),
    ...(withAssets ? { assets: list.sort((x, y) => (x.taken_at < y.taken_at ? 1 : -1)).map(summary) } : {}),
  };
}

function linkJson(l) {
  return { id: l.id, key: l.key, album_id: l.album_id, album_name: albums.find((a) => a.id === l.album_id)?.name ?? null, asset_ids: l.asset_ids, expires_at: l.expires_at, allow_download: l.allow_download, has_password: Boolean(l.password), created_at: l.created_at };
}

function match(a, word) {
  const w = word.toLowerCase();
  const hay = [a.city, a.country, a.original_file_name, ...a.objects.map((o) => o.label), ...a.tags,
    ...faces.filter((f) => f.asset_id === a.id).map((f) => people.find((p) => p.id === f.person_id)?.name)].filter(Boolean).map((s) => s.toLowerCase());
  return hay.some((h) => h.includes(w) || (w.length > 3 && w.startsWith(h)) || (h.length > 3 && h.startsWith(w.slice(0, Math.max(4, w.length - 2)))));
}
const STOP = new Set(['på', 'i', 'med', 'og', 'en', 'et', 'av', 'til', 'fra', 'ved', 'the', 'a']);

function search(q) {
  let list = visible();
  const words = String(q.q ?? '').toLowerCase().split(/\s+/).filter((w) => w && !STOP.has(w));
  // Søketype: smart (standard), filename, description eller path.
  const st = q.search_type ?? 'smart';
  const text = String(q.q ?? '').toLowerCase().trim();
  if (st !== 'smart' && text) {
    const field = (a) => String((st === 'filename' ? a.original_file_name : st === 'description' ? a.description : `/bilder/${a.taken_at.slice(0, 4)}/${a.city ?? 'Ukjent'}/${a.original_file_name}`) ?? '').toLowerCase();
    list = list.filter((a) => field(a).includes(text));
  } else if (words.length) list = list.filter((a) => words.every((w) => match(a, w)));
  for (const pid of String(q.person ?? '').split(',').filter(Boolean)) { const ids = new Set(faces.filter((f) => f.person_id === pid).map((f) => f.asset_id)); list = list.filter((a) => ids.has(a.id)); }
  if (q.favorite === 'true') list = list.filter((a) => a.is_favorite);
  if (q.place) list = list.filter((a) => a.city === q.place);
  if (q.from) list = list.filter((a) => a.taken_at >= q.from);
  if (q.to) list = list.filter((a) => a.taken_at <= `${q.to}T23:59:59`);
  if (q.live === 'true') list = list.filter((a) => a.live);
  list = filtrer(list, q);
  if (q.tag) list = list.filter((a) => a.tags.includes(q.tag));
  if (q.camera) { const c = q.camera.toLowerCase(); list = list.filter((a) => (a.camera_model ?? "").toLowerCase() === c || `${a.camera_make} ${a.camera_model}`.toLowerCase() === c); }
  return list.slice(0, 600).map(summary);
}

function memories() {
  const out = [];
  for (const yrs of [1, 2, 3]) {
    const d = new Date(NOW); d.setFullYear(d.getFullYear() - yrs);
    const list = visible().filter((a) => Math.abs(new Date(a.taken_at).getTime() - d.getTime()) < 3.5 * 86400_000);
    if (list.length) out.push({ title: yrs === 1 ? 'For ett år siden' : `For ${['', '', 'to', 'tre'][yrs]} år siden`, years_ago: yrs, year: d.getFullYear(), subtitle: String(d.getFullYear()), assets: list.map(summary) });
  }
  const summer = visible().filter((a) => a.taken_at.startsWith(String(NOW.getFullYear() - 1)) && ['06', '07'].includes(a.taken_at.slice(5, 7))).slice(0, 40);
  if (summer.length) out.push({ title: `Sommeren ${NOW.getFullYear() - 1}`, subtitle: null, assets: summer.map(summary) });
  const nora = personAssets('p1').slice(0, 30);
  if (nora.length) out.push({ title: 'Nora gjennom årene', subtitle: null, assets: nora.map(summary) });
  return out;
}

function highlights() {
  const out = [];
  const prev = new Date(NOW.getFullYear(), NOW.getMonth() - 1, 1);
  const key = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
  const month = visible().filter((a) => a.type === 'image' && a.taken_at.startsWith(key)).sort((a, b) => Number(b.is_favorite) - Number(a.is_favorite)).slice(0, 30);
  const MONTHS = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
  if (month.length >= 4) out.push({ title: `Høydepunkter fra ${MONTHS[prev.getMonth()]}`, subtitle: null, kind: 'month', assets: month.map(summary) });
  const golden = visible().filter((a) => a.type === 'image' && (a.scene.key === 'kveld' || [6, 7, 18, 19, 20].includes(new Date(a.taken_at).getHours()))).slice(0, 30);
  if (golden.length >= 4) out.push({ title: 'Den gylne timen', subtitle: 'Gjennom årene', kind: 'golden', assets: golden.map(summary) });
  return out;
}

function recent(kind, limit) {
  const vis = visible();
  if (kind === 'shared') {
    const ids = new Set(sharedLinks.flatMap((l) => (l.album_id ? albums.find((al) => al.id === l.album_id)?.asset_ids ?? [] : l.asset_ids)));
    return vis.filter((a) => ids.has(a.id)).slice(0, limit);
  }
  const col = kind === 'added' ? 'created_at' : kind === 'viewed' ? 'viewed_at' : 'edited_at';
  return vis.filter((a) => a[col]).sort((a, b) => (a[col] < b[col] ? 1 : -1)).slice(0, limit);
}

function folders(path) {
  const root = '/bilder/familie';
  const dir = path && path.startsWith(`${root}/`) ? path.replace(/\/+$/, '') : root;
  const prefix = `${dir}/`;
  const sub = new Map();
  const here = [];
  for (const a of visible()) {
    if (!a.original_path.startsWith(prefix)) continue;
    const rest = a.original_path.slice(prefix.length);
    const i = rest.indexOf('/');
    if (i < 0) { here.push(a); continue; }
    const name = rest.slice(0, i);
    const e = sub.get(name) ?? { name, path: prefix + name, count: 0, cover: a.id };
    e.count++;
    sub.set(name, e);
  }
  const parent = dir === root ? null : dir.slice(0, dir.lastIndexOf('/'));
  return { path: dir, parent, root, folders: [...sub.values()].sort((x, y) => y.name.localeCompare(x.name, 'nb')), assets: here.map(summary) };
}

// ---------- HTTP ----------
function send(res, status, body, headers = {}) {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': typeof body === 'string' && headers['Content-Type'] ? headers['Content-Type'] : 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(data);
}
const svgRes = (res, svg) => { res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' }); res.end(svg); };

function readBody(req) {
  return new Promise((ok) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const buf = Buffer.concat(chunks);
      if ((req.headers['content-type'] ?? '').includes('application/json')) { try { ok(JSON.parse(buf.toString() || '{}')); } catch { ok({}); } } else ok(buf);
    });
  });
}

function auth(req, q = {}) {
  const h = req.headers.authorization ?? '';
  let t = h.startsWith('Bearer ') ? h.slice(7) : q.t ?? null;
  if (!t) { const m = /(?:^|;\s*)skjold_bilder=([^;]+)/.exec(req.headers.cookie ?? ''); if (m) t = decodeURIComponent(m[1]); }
  return t ? users.find((u) => u.id === tokens.get(t)) ?? null : null;
}
const userJson = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, avatar_url: null, skjold: Boolean(u.skjold_sub) });
function newToken(u) { const t = randomBytes(24).toString('hex'); tokens.set(t, u.id); return t; }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.map': 'application/json', '.woff2': 'font/woff2' };
function serveStatic(req, res, path) {
  if (!existsSync(WEB_DIR)) return send(res, 404, { message: 'Web-appen er ikke bygget. Kjør «npm run build:web».' });
  let file = normalize(join(WEB_DIR, decodeURIComponent(path)));
  if (!file.startsWith(WEB_DIR)) return send(res, 403, { message: 'Nei.' });
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(WEB_DIR, 'index.html'); // SPA
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
}

// Bevegelsen i et levende bilde: bildet (tegnet med sharp) med en langsom zoom, 2,5 sekunder.
async function liveVideoFor(a) {
  const file = join(CACHE, `live-${a.id}.mp4`);
  if (existsSync(file)) return file;
  try {
    const sharp = createRequire(import.meta.url)('sharp');
    const png = join(CACHE, `live-${a.id}.png`);
    const W = a.width >= a.height ? 960 : Math.round((960 * a.width) / a.height) & ~1;
    const H = a.height >= a.width ? 960 : Math.round((960 * a.height) / a.width) & ~1;
    await sharp(Buffer.from(svgFor(a, 1440))).resize(W, H).png().toFile(png);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-i', png, '-vf', `zoompan=z='1+0.0022*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=75:s=${W}x${H}:fps=30`, '-frames:v', '75', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-movflags', '+faststart', file]);
    return file;
  } catch (e) { console.warn('Kunne ikke lage videoen til et levende bilde:', e.message); return null; }
}

async function serveVideo(req, res, id) {
  const a = id ? assets.find((x) => x.id === id) : null;
  return serveFile(req, res, (a?.live ? await liveVideoFor(a) : null) ?? VIDEO);
}

function serveFile(req, res, VIDEO) {
  if (!existsSync(VIDEO)) return send(res, 404, { message: 'Ingen video.' });
  const size = statSync(VIDEO).size;
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? '');
  if (m) {
    const start = m[1] ? Number(m[1]) : 0, end = m[2] ? Number(m[2]) : size - 1;
    res.writeHead(206, { 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
    createReadStream(VIDEO, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': size, 'Accept-Ranges': 'bytes' });
    createReadStream(VIDEO).pipe(res);
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = url.pathname;
  const q = Object.fromEntries(url.searchParams);
  const M = req.method;
  if (!p.startsWith('/api/')) return serveStatic(req, res, p);
  const body = M === 'GET' || M === 'HEAD' ? {} : await readBody(req);
  let m;

  // Offentlige
  if (p === '/api/health') return send(res, 200, { ok: true, version: '0.1.0-falsk' });
  if (p === '/api/setup' && M === 'GET') return send(res, 200, { needsAdmin: users.length === 0, skjold: true });
  if (p === '/api/setup' && M === 'POST') {
    if (users.length) return send(res, 409, { message: 'Serveren har allerede en administrator.' });
    const u = { id: 'u1', email: body.email, name: body.name, role: 'admin', password: body.password, skjold_sub: null };
    users.push(u);
    return send(res, 200, { token: newToken(u), user: userJson(u) });
  }
  if (p === '/api/auth/login' && M === 'POST') {
    const u = users.find((x) => x.email.toLowerCase() === String(body.email ?? '').toLowerCase() && x.password === body.password);
    if (!u) return send(res, 401, { message: 'Feil e-post eller passord.' });
    return send(res, 200, { token: newToken(u), user: userJson(u) });
  }
  if (p === '/api/auth/skjold/config') {
    return send(res, 200, { enabled: true, issuer: 'https://hjem.eksempel.no', client_id: 'falsk-klient', authorization_endpoint: `http://localhost:${PORT}/api/auth/skjold/falsk-authorize`, scope: 'openid profile email', app_redirect_uri: 'skjoldbilder://auth' });
  }
  if (p === '/api/auth/skjold/falsk-authorize') {
    // Falsk Skjold-ID for appene: godkjenner med en gang.
    return send(res, 302, '', { Location: `${q.redirect_uri}?code=falsk-kode&state=${encodeURIComponent(q.state ?? '')}` });
  }
  if (p === '/api/auth/skjold/login') {
    // Falsk Skjold-ID for web: logger rett inn som administratoren.
    const ret = q.return_to && q.return_to.startsWith('/') ? q.return_to : '/';
    const t = newToken(users[0]);
    return send(res, 302, '', { Location: ret, 'Set-Cookie': `skjold_bilder=${t}; Path=/; SameSite=Lax; HttpOnly` });
  }
  if (p === '/api/auth/skjold/app' && M === 'POST') {
    if (!body.code || !body.code_verifier) return send(res, 400, { message: 'Mangler kode.' });
    return send(res, 200, { token: newToken(users[0]), user: userJson(users[0]) });
  }

  // Delte lenker uten innlogging (som routes/shared.ts): /s/<nøkkel> i web-appen henter herfra.
  if ((m = /^\/api\/shared\/([^/]+)(?:\/assets\/([^/]+)\/(thumb|preview|video|original))?$/.exec(p))) {
    const l = sharedLinks.find((x) => x.key === m[1]);
    if (!l) return send(res, 404, { error: 'Lenken finnes ikke' });
    if (l.expires_at && Date.parse(l.expires_at) < Date.now()) return send(res, 410, { error: 'Lenken er utløpt' });
    const access = l.password ? 'falsk-tilgang' : '';
    const al = l.album_id ? albums.find((a) => a.id === l.album_id) : null;
    const ids = al ? al.asset_ids : l.asset_ids;
    if (m[2]) {
      if (l.password && q.access !== access) return send(res, 401, { error: 'Lenken er beskyttet med passord' });
      const a = ids.includes(m[2]) ? assets.find((x) => x.id === m[2]) : null;
      if (!a) return send(res, 404, { error: 'Finner ikke bildet' });
      if (m[3] === 'original' && !l.allow_download) return send(res, 403, { error: 'Nedlasting er ikke tillatt for denne lenken' });
      if (m[3] === 'video') return serveVideo(req, res, a.id);
      return svgRes(res, svgFor(a, m[3] === 'thumb' ? 250 : 1440));
    }
    if (l.password && q.access !== access) {
      if (!q.password) return send(res, 401, { error: 'Lenken er beskyttet med passord', password_required: true });
      if (q.password !== l.password) return send(res, 401, { error: 'Feil passord', password_required: true });
    }
    const liste = assets.filter((a) => ids.includes(a.id)).map((a) => { const x = summary(a); delete x.owner_id; return x; });
    return send(res, 200, { key: l.key, description: '', allow_download: l.allow_download, expires_at: l.expires_at, owner_name: 'Kari Nordmann', album: al ? { id: al.id, name: al.name, description: al.description } : null, access, assets: liste });
  }

  const user = auth(req, q);
  if (!user) return send(res, 401, { message: 'Du må logge inn.' });

  if (p === '/api/auth/logout') return send(res, 200, { ok: true }, { 'Set-Cookie': 'skjold_bilder=; Path=/; Max-Age=0' });
  if (p === '/api/me' && M === 'PATCH') { if (typeof body.name === 'string') user.name = body.name; if (typeof body.password === 'string') user.password = body.password; return send(res, 200, userJson(user)); }
  if (p === '/api/me') return send(res, 200, { ...userJson(user), has_password: Boolean(user.password), used_bytes: 482e9, quota_bytes: null });
  if (p === '/api/me/storage') return send(res, 200, { used_bytes: 482e9, quota_bytes: null, disk_total_bytes: 18.2e12, disk_free_bytes: 7.3e12 });

  // Tidslinje
  // `filter` og `sort` som den ekte serveren (bibliotekFilter.ts): måneder i rekkefølgen sorteringen gir, eller sider.
  if (p === '/api/timeline/buckets') {
    const t = tidslinje(q);
    const counts = new Map();
    for (const a of t.list) { const b = t.nokkel(a); counts.set(b, (counts.get(b) ?? 0) + 1); }
    // «days» som den ekte serveren: antall per dag i enhetens tidssone (`tz`), i rekkefølgen bildene kommer.
    const dag = q.tz ? new Intl.DateTimeFormat('sv-SE', { timeZone: q.tz, year: 'numeric', month: '2-digit', day: '2-digit' }) : null;
    const dager = (bucket) => {
      const ut = []; let forrige = '';
      for (const a of t.list) { if (t.nokkel(a) !== bucket) continue; const d = dag.format(new Date(a.taken_at ?? a.created_at)); if (d === forrige) ut[ut.length - 1]++; else ut.push(1); forrige = d; }
      return ut;
    };
    return send(res, 200, [...counts.entries()].map(([bucket, count]) => (dag && !q.sort?.match(/^(size|name)$/) ? { bucket, count, days: dager(bucket) } : { bucket, count })));
  }
  if (p === '/api/timeline/bucket') { const t = tidslinje(q); return send(res, 200, t.list.filter((a) => t.nokkel(a) === q.bucket).map(summary)); }

  if ((m = /^\/api\/assets\/([^/]+)\/(thumb|preview|original)$/.exec(p))) {
    const a = assets.find((x) => x.id === m[1]);
    if (!a) return send(res, 404, { message: 'Fant ikke bildet.' });
    return svgRes(res, svgFor(a, m[2] === 'thumb' ? 250 : 1440));
  }
  if ((m = /^\/api\/assets\/([^/]+)\/video$/.exec(p))) return serveVideo(req, res, m[1]);
  if ((m = /^\/api\/assets\/([^/]+)\/viewed$/.exec(p)) && M === 'POST') {
    const a = assets.find((x) => x.id === m[1]);
    if (!a) return send(res, 404, { message: 'Fant ikke bildet.' });
    a.viewed_at = new Date().toISOString();
    return send(res, 200, { ok: true });
  }
  if (p === '/api/assets/check' && M === 'POST') {
    // Falsk: sjekksummer som begynner på 0–7 «finnes» fra før.
    const sums = body.checksums ?? [];
    return send(res, 200, { existing: sums.filter((c) => /^[0-7]/.test(c)).map((c) => ({ checksum: c, id: randomUUID(), is_trashed: false })), missing: sums.filter((c) => !/^[0-7]/.test(c)) });
  }
  if (p === '/api/assets' && M === 'PATCH') {
    for (const a of assets) if ((body.ids ?? []).includes(a.id)) for (const k of ['is_favorite', 'is_archived']) if (k in body) a[k] = body[k];
    return send(res, 200, { ok: true });
  }
  if (p === '/api/assets' && M === 'DELETE') {
    for (const a of assets) if ((body.ids ?? []).includes(a.id)) { a.is_trashed = true; a.trashed_at = new Date().toISOString(); }
    return send(res, 200, { ok: true });
  }
  if (p === '/api/assets' && M === 'POST') return send(res, 201, { id: randomUUID(), duplicate: false });
  if ((m = /^\/api\/assets\/([^/]+)$/.exec(p))) {
    const a = assets.find((x) => x.id === m[1]);
    if (!a) return send(res, 404, { message: 'Fant ikke bildet.' });
    if (M === 'GET') return send(res, 200, detail(a));
    if (M === 'PATCH') {
      for (const k of ['is_favorite', 'is_archived', 'description', 'taken_at', 'lat', 'lon']) if (k in body) a[k] = body[k];
      if (['description', 'taken_at', 'lat', 'lon'].some((k) => k in body)) a.edited_at = new Date().toISOString();
      return send(res, 200, detail(a));
    }
    if (M === 'DELETE') { a.is_trashed = true; a.trashed_at = new Date().toISOString(); return send(res, 200, { ok: true }); }
  }
  if (p === '/api/trash') return send(res, 200, assets.filter((a) => a.is_trashed).map(summary));
  if (p === '/api/trash/restore') { for (const a of assets) if (a.is_trashed && (!body.ids || body.ids.includes(a.id))) a.is_trashed = false; return send(res, 200, { ok: true }); }
  if (p === '/api/trash/empty') { for (let i = assets.length - 1; i >= 0; i--) if (assets[i].is_trashed) assets.splice(i, 1); return send(res, 200, { ok: true }); }
  if (p === '/api/archive') return send(res, 200, assets.filter((a) => a.is_archived && !a.is_trashed).map(summary));
  if (p === '/api/favorites') return send(res, 200, visible().filter((a) => a.is_favorite).map(summary));

  // Album
  if (p === '/api/albums' && M === 'GET') return send(res, 200, albums.map((a) => albumJson(a)));
  if (p === '/api/albums' && M === 'POST') {
    const al = { id: `al${Date.now()}`, name: body.name ?? 'Nytt album', description: body.description ?? null, asset_ids: body.asset_ids ?? [], cover_asset_id: null, created_at: new Date().toISOString(), members: [] };
    albums.unshift(al);
    return send(res, 201, albumJson(al));
  }
  if ((m = /^\/api\/albums\/([^/]+)(\/assets|\/members)?$/.exec(p))) {
    const al = albums.find((a) => a.id === m[1]);
    if (!al) return send(res, 404, { message: 'Fant ikke albumet.' });
    if (m[2] === '/assets') {
      if (M === 'PUT') al.asset_ids = [...new Set([...al.asset_ids, ...(body.ids ?? [])])];
      if (M === 'DELETE') al.asset_ids = al.asset_ids.filter((id) => !(body.ids ?? []).includes(id));
      return send(res, 200, albumJson(al));
    }
    if (m[2] === '/members') { al.members = body.members ?? []; return send(res, 200, albumJson(al)); }
    if (M === 'GET') return send(res, 200, albumJson(al, true));
    if (M === 'PATCH') { Object.assign(al, body); return send(res, 200, albumJson(al)); }
    if (M === 'DELETE') { albums.splice(albums.indexOf(al), 1); return send(res, 200, { ok: true }); }
  }

  // Personer
  const personJson = (x) => ({ id: x.id, name: x.name, birth_date: x.birth_date, is_hidden: x.is_hidden, count: personCount(x.id) });
  if (p === '/api/people') return send(res, 200, people.filter((x) => personCount(x.id) > 0).map(personJson).sort((a, b) => (b.name ? 1 : 0) - (a.name ? 1 : 0) || b.count - a.count));
  if ((m = /^\/api\/people\/([^/]+)(\/assets|\/thumb|\/merge)?$/.exec(p))) {
    const x = people.find((y) => y.id === m[1]);
    if (!x) return send(res, 404, { message: 'Fant ikke personen.' });
    if (m[2] === '/thumb') return svgRes(res, personSvg(x));
    if (m[2] === '/assets') return send(res, 200, personAssets(x.id).map(summary));
    if (m[2] === '/merge') { for (const f of faces) if ((body.ids ?? []).includes(f.person_id)) f.person_id = x.id; return send(res, 200, personJson(x)); }
    if (M === 'PATCH') { for (const k of ['name', 'birth_date', 'is_hidden']) if (k in body) x[k] = body[k]; return send(res, 200, personJson(x)); }
    return send(res, 200, personJson(x));
  }
  if ((m = /^\/api\/faces\/([^/]+)$/.exec(p)) && M === 'PATCH') { const f = faces.find((y) => y.id === m[1]); if (f) f.person_id = body.person_id; return send(res, 200, { ok: true }); }

  // Utforsk, søk, kart, minner
  if (p === '/api/explore') {
    const vis = visible();
    const placeMap = new Map(), thingMap = new Map(), tagMap = new Map();
    for (const a of vis) {
      if (a.city) { const e = placeMap.get(a.city) ?? { city: a.city, country: a.country, count: 0, cover: a.id }; e.count++; placeMap.set(a.city, e); }
      for (const o of a.objects) { const e = thingMap.get(o.label) ?? { label: o.label, count: 0, cover: a.id }; e.count++; thingMap.set(o.label, e); }
      for (const t of a.tags) { const e = tagMap.get(t) ?? { label: t, count: 0, cover: a.id }; e.count++; tagMap.set(t, e); }
    }
    const byCount = (a, b) => b.count - a.count;
    return send(res, 200, {
      people: people.filter((x) => !x.is_hidden && personCount(x.id) > 0).map(personJson).sort((a, b) => (b.name ? 1 : 0) - (a.name ? 1 : 0) || b.count - a.count),
      places: [...placeMap.values()].sort(byCount), things: [...thingMap.values()].sort(byCount), tags: [...tagMap.values()].sort(byCount),
      cameras: [...vis.reduce((mp, a) => { const k = `${a.camera_make}|${a.camera_model}`; const e = mp.get(k) ?? { make: a.camera_make, model: a.camera_model, count: 0 }; e.count++; return mp.set(k, e); }, new Map()).values()].sort(byCount),
    });
  }
  if (p === '/api/search') return send(res, 200, search(q));
  if (p === '/api/map/markers') return send(res, 200, visible().filter((a) => a.lat != null).map((a) => ({ id: a.id, lat: a.lat, lon: a.lon, taken_at: a.taken_at, type: a.type, duration_ms: a.duration_ms, is_favorite: a.is_favorite })));
  if ((m = /^\/api\/places\/(.+)\/assets$/.exec(p))) return send(res, 200, visible().filter((a) => a.city === decodeURIComponent(m[1])).map(summary));
  if ((m = /^\/api\/things\/(.+)\/assets$/.exec(p))) { const l = decodeURIComponent(m[1]); return send(res, 200, visible().filter((a) => a.objects.some((o) => o.label === l)).map(summary)); }
  if (p === '/api/memories') return send(res, 200, memories());
  if (p === '/api/memories/highlights') return send(res, 200, highlights());
  if (p === '/api/recent') {
    const limit = Number(q.limit ?? (q.kind ? 200 : 4));
    if (q.kind) return send(res, 200, recent(q.kind, limit).map(summary));
    return send(res, 200, Object.fromEntries(['added', 'viewed', 'edited', 'shared'].map((k) => [k, recent(k, limit).map(summary)])));
  }
  if (p === '/api/folders') return send(res, 200, folders(q.path));

  // Deling
  if (p === '/api/shared-links' && M === 'GET') return send(res, 200, sharedLinks.map(linkJson));
  if (p === '/api/shared-links' && M === 'POST') {
    const l = { id: `sl${Date.now()}`, key: randomBytes(9).toString('base64url'), album_id: body.album_id ?? null, asset_ids: body.asset_ids ?? [], password: body.password ?? null, expires_at: body.expires_at ?? null, allow_download: body.allow_download !== false, created_at: new Date().toISOString() };
    sharedLinks.unshift(l);
    return send(res, 201, linkJson(l));
  }
  if ((m = /^\/api\/shared-links\/([^/]+)$/.exec(p)) && M === 'DELETE') { const i = sharedLinks.findIndex((l) => l.id === m[1]); if (i >= 0) sharedLinks.splice(i, 1); return send(res, 200, { ok: true }); }

  // «Del med en person» (routes/delMedPerson.ts). FALSK_EPOST=1: serveren later som den kan sende e-post.
  if (p === '/api/deling/forslag') {
    const brukere = users.filter((u) => u.id !== user.id && !u.is_disabled).map((u) => ({ id: u.id, name: u.name, email: u.email, avatar_url: null, skjold: Boolean(u.skjold_sub) }));
    const tidligere = [...new Set(sharedLinks.map((l) => l.mottaker).filter(Boolean))].map((email) => ({ email, navn: null, sist: NOW.toISOString() }));
    if (!tidligere.length) tidligere.push({ email: 'mormor.ingrid@eksempel.no', navn: 'Mormor Ingrid', sist: NOW.toISOString() }, { email: 'jonas.hansen@eksempel.no', navn: null, sist: NOW.toISOString() });
    return send(res, 200, { brukere, tidligere, epost: process.env.FALSK_EPOST === '1' ? 'smtp' : null });
  }
  if (p === '/api/deling/person' && M === 'POST') {
    const email = String(body.email ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return send(res, 400, { message: 'Skriv en gyldig e-postadresse' });
    const mottaker = users.find((u) => u.email === email && !u.is_disabled);
    const epost = process.env.FALSK_EPOST === '1' ? { sent: true, via: 'smtp' } : { sent: false, reason: 'ikke_satt_opp' };
    if (mottaker) {
      const navn = `Delt med ${mottaker.name}`;
      const al = body.album_id ? albums.find((a) => a.id === body.album_id) : albums.find((a) => a.name === navn);
      return send(res, 200, { type: 'bruker', bruker: { id: mottaker.id, name: mottaker.name, email }, album: { id: al?.id ?? `al${Date.now()}`, name: al?.name ?? navn }, nytt_album: !al, lagt_til: (body.asset_ids ?? []).length, rolle: body.rolle === 'editor' ? 'editor' : 'viewer', email: epost });
    }
    const l = { id: `sl${Date.now()}`, key: randomBytes(9).toString('base64url'), album_id: body.album_id ?? null, asset_ids: body.asset_ids ?? [], password: body.password ?? null, expires_at: body.expires_at ?? null, allow_download: body.allow_download !== false, created_at: new Date().toISOString(), mottaker: email };
    sharedLinks.unshift(l);
    const url = `http://localhost:${PORT}/s/${l.key}`;
    return send(res, 200, { type: 'lenke', url, lenke: { ...linkJson(l), url }, email: epost });
  }

  // Admin
  if (p.startsWith('/api/admin/') && user.role !== 'admin') return send(res, 403, { message: 'Bare for administratorer.' });
  const adminRad = (u) => ({ ...userJson(u), has_password: Boolean(u.password), is_disabled: Boolean(u.is_disabled), quota_bytes: u.quota_bytes ?? null, used_bytes: u.used_bytes ?? (u.id === 'u1' ? 482e9 : 0), asset_count: u.id === 'u1' ? assets.length : Math.round((u.used_bytes ?? 0) / 4e6), immich: u.immich ?? null });
  if (p === '/api/admin/users' && M === 'GET') return send(res, 200, users.map(adminRad));
  if ((p === '/api/admin/users' || (m = /^\/api\/admin\/users\/([^/]+)$/.exec(p))) && M === 'PATCH') {
    const u = users.find((x) => x.id === (m?.[1] ?? body.id));
    if (!u) return send(res, 404, { message: 'Brukeren finnes ikke' });
    if (body.role) u.role = body.role;
    if (typeof body.name === 'string') u.name = body.name;
    if (body.quota_bytes !== undefined) u.quota_bytes = body.quota_bytes;
    if (typeof body.is_disabled === 'boolean') u.is_disabled = body.is_disabled;
    if (typeof body.password === 'string') u.password = body.password;
    return send(res, 200, adminRad(u));
  }
  if (p === '/api/admin/oversikt' && M === 'GET') {
    const imgs = assets.filter((a) => a.type === 'image').length;
    return send(res, 200, {
      version: '0.1.0-falsk', uptime_s: 3 * 86400 + 5000, disk: { total_bytes: 18.2e12, free_bytes: 7.3e12 },
      assets: { images: imgs, videos: assets.length - imgs, trashed: 14, offline: 0, library: assets.length, bytes: 688e9 },
      users: { total: users.length, admins: users.filter((u) => u.role === 'admin').length, disabled: users.filter((u) => u.is_disabled).length },
      libraries: libraries.length, people: { people: people.length, named: people.filter((x) => x.name).length, faces: people.length * 37 },
      jobs: { pending: 1024 + Math.round(assets.length / 4), running: 10, failed: 2 },
      progress: { thumbnail: { done: assets.length, total: assets.length }, metadata: { done: assets.length, total: assets.length }, faces: { done: Math.round(assets.length * 0.82), total: assets.length }, objects: { done: Math.round(assets.length * 0.74), total: assets.length }, clip: { done: Math.round(assets.length * 0.55), total: assets.length } },
      ml: { configured: true, ok: true, models: null },
      cloud: { paired: pair.status === 'paired', account: pair.status === 'paired' ? 'admin@eksempel.no' : null, remote_url: pair.auto ? 'https://bilder-hjemme.eksempel.no' : null, tunnel: pair.auto ? 'running' : 'off', last_sync_at: null },
    });
  }
  if (p === '/api/admin/cloud/sync' && M === 'POST') return send(res, 200, { created: 0, updated: users.length });
  if (p === '/api/admin/libraries' && M === 'GET') return send(res, 200, libraries);
  if (p === '/api/admin/libraries' && M === 'POST') { const l = { id: `lib${Date.now()}`, path: body.path, exclude: body.exclude ?? [], scan_cron: body.scan_cron ?? null, asset_count: 0 }; libraries.push(l); return send(res, 201, l); }
  if ((m = /^\/api\/admin\/libraries\/([^/]+)(\/scan)?$/.exec(p))) {
    if (m[2]) return send(res, 200, { ok: true });
    if (M === 'DELETE') { const i = libraries.findIndex((l) => l.id === m[1]); if (i >= 0) libraries.splice(i, 1); return send(res, 200, { ok: true }); }
  }
  if (p === '/api/admin/jobs' && M === 'GET') {
    const n = assets.length;
    return send(res, 200, {
      queues: {
        metadata: { pending: 0, running: 0, failed: 2 }, thumbnail: { pending: 0, running: 0, failed: 0 }, video: { pending: 3, running: 1, failed: 0 },
        live: { pending: 12, running: 1, failed: 0 },
        faces: { pending: 214, running: 4, failed: 0 }, objects: { pending: Math.round(n / 4), running: 2, failed: 0 }, clip: { pending: 512, running: 2, failed: 0 },
        'face-cluster': { pending: 1, running: 0, failed: 0 }, 'library-scan': { pending: 0, running: 0, failed: 0 },
      },
      failed: [
        { id: '91', type: 'metadata', asset_id: null, error: 'exiftool: Filen er skadet (IMG_2231.HEIC)', attempts: 5, updated_at: new Date().toISOString() },
        { id: '92', type: 'metadata', asset_id: null, error: 'exiftool: Ukjent filformat (scan-004.tif)', attempts: 5, updated_at: new Date().toISOString() },
      ],
      ml: { ok: true },
      progress: { thumbnail: { done: n, total: n }, metadata: { done: n - 2, total: n }, video: { done: 9, total: 13 }, transcode: { done: 13, total: 13 }, live: { done: n - 13, total: n }, faces: { done: Math.round(n * 0.82), total: n }, objects: { done: Math.round(n * 0.74), total: n }, clip: { done: Math.round(n * 0.55), total: n } },
    });
  }
  if ((m = /^\/api\/admin\/jobs\/([^/]+)$/.exec(p)) && M === 'POST') return send(res, 200, { ok: true });
  // Tidligere Skjold Bilder: ett steg videre for hver gang statusen hentes mens den «arbeider».
  if (p === '/api/admin/gammel' && M === 'GET') {
    const svar = { rot: '/gammel', finnes: true, mapper: [{ sti: '/gammel', navn: 'Hele mappen' }, { sti: '/gammel/stua', navn: 'stua' }], status: { ...gammel } };
    if (gammel.tilstand === 'leser') gammel = { ...gammel, tilstand: 'klar', kilde: 'database', totalt: 1240, merknader: ['Papirkurven, delte lenker og passord følger ikke med.'],
      brukere: [{ id: 'g1', navn: 'Eier', epost: users[0].email, bilder: 1200, album: 14, personer: 6, forslag: users[0].id }, { id: 'g2', navn: 'Ada', epost: 'ada@eksempel.no', bilder: 40, album: 0, personer: 0, forslag: null }] };
    else if (gammel.tilstand === 'importerer') {
      const nye = Math.min(1230, (gammel.resultat?.nye ?? 0) + 410);
      gammel = { ...gammel, resultat: { nye, fantes: nye === 1230 ? 8 : 0, mangler: nye === 1230 ? 2 : 0, album: 14, personer: 6, mapper: 0 }, tilstand: nye === 1230 ? 'ferdig' : 'importerer' };
    }
    return send(res, 200, svar);
  }
  if (p === '/api/admin/gammel/les' && M === 'POST') { gammel = { ...GAMMEL_TOM, tilstand: 'leser', mappe: body.mappe }; return send(res, 202, { status: gammel }); }
  if (p === '/api/admin/gammel/importer' && M === 'POST') { gammel = { ...gammel, tilstand: 'importerer' }; return send(res, 202, { status: gammel }); }
  if (p === '/api/admin/gammel' && M === 'DELETE') { gammel = { ...GAMMEL_TOM }; return send(res, 200, { ok: true }); }
  if (p === '/api/admin/immich' && M === 'POST') {
    if (!body.url || !body.api_key) return send(res, 400, { message: 'Mangler adresse eller API-nøkkel.' });
    return send(res, 200, { ok: true, version: 'v2.3.1', assets: 48213, albums: 61, people: 143 });
  }
  if (p === '/api/admin/immich/import' && M === 'POST') { immich.status = 'running'; immich.startedAt = Date.now(); return send(res, 200, { ok: true }); }
  if (p === '/api/admin/immich/import' && M === 'GET') {
    if (immich.status === 'idle') return send(res, 200, { state: 'idle', total: null, done: 0 });
    const total = 48213, t = (Date.now() - immich.startedAt) / 1000;
    const done = Math.min(total, Math.round(t * 900));
    const phase = done < total ? 'assets' : t < 70 ? 'albums' : t < 80 ? 'people' : 'done';
    if (phase === 'done') immich.status = 'done';
    return send(res, 200, { state: immich.status, phase, done, total, imported: Math.round(done * 0.1), linked: Math.round(done * 0.9), copied: 0, existing: 0, skipped: 0, failed: 0, albums: phase === 'assets' ? 0 : 61, people: ['people', 'done'].includes(phase) ? 143 : 0, faces: 0, errors: [], started_at: new Date(immich.startedAt).toISOString() });
  }
  // Kobling med nøkkel: «skk_feil…» avvises, alt annet kobler til med en gang.
  if (p === '/api/admin/cloud/key' && M === 'PUT') {
    const b = body ?? {};
    pair.key = true;
    if (/^skk_feil/.test(String(b.key ?? ''))) { pair.status = 'invalid'; }
    else { pair.status = 'paired'; pair.auto = true; }
  }
  if (p === '/api/admin/cloud' && M === 'DELETE') { pair.status = 'none'; pair.auto = false; pair.key = false; }
  if (p.startsWith('/api/admin/cloud')) {
    const autoInfo = { auto: pair.auto, key_saved: pair.key, env_key: false, tunnel: pair.auto ? 'running' : 'off', remote_url: pair.auto ? 'https://bilder-hjemme.eksempel.no' : null };
    if (pair.status === 'invalid') return send(res, 200, { state: 'none', paired: false, auto_state: 'invalid_key', message: 'Nøkkelen er ugyldig. Lag en ny i Skjold Cloud og legg den inn her.', ...autoInfo });
    if (pair.status === 'paired' && pair.auto) return send(res, 200, { state: 'paired', paired: true, auto_state: 'paired', server_id: 'srv_falsk', paired_at: new Date().toISOString(), account: { email: 'admin@eksempel.no', name: 'Kari Nordmann' }, ...autoInfo });
    if (p !== '/api/admin/cloud/pair' && pair.status === 'none') return send(res, 200, { state: 'none', paired: false, auto_state: 'off', ...autoInfo });
  }
  if (p === '/api/admin/cloud/pair' && M === 'POST') { pair.status = 'pending'; pair.startedAt = Date.now(); }
  if (p === '/api/admin/cloud/pair') {
    if (pair.status === 'pending' && Date.now() - pair.startedAt > 30_000) pair.status = 'paired';
    if (pair.status === 'none') return send(res, 200, { state: 'none', paired: false });
    if (pair.status === 'paired') return send(res, 200, { state: 'paired', paired: true, server_id: 'srv_falsk', account: { email: 'admin@eksempel.no', name: 'Kari Nordmann' } });
    return send(res, 200, { state: 'pending', paired: false, user_code: 'K7QX-M2PA', verification_uri: 'https://hjem.eksempel.no/koble', verification_uri_complete: 'https://hjem.eksempel.no/koble?kode=K7QX-M2PA', expires_at: new Date(pair.startedAt + 600_000).toISOString() });
  }

  return send(res, 404, { message: `Finnes ikke: ${M} ${p}` });
});

server.listen(PORT, () => {
  console.log(`Falsk Skjold Bilder-server på http://localhost:${PORT}  (${assets.length} bilder, ${albums.length} album, ${people.length} personer)`);
  console.log(existsSync(WEB_DIR) ? `Web-appen fra ${WEB_DIR}` : 'Web-appen er ikke bygget (npm run build:web).');
  if (EMPTY) console.log('Tom server: appen ber om førstegangsoppsett.');
});
