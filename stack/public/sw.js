// Skjold Stack som app (PWA): service worker.
// Hurtigbufrer bare skallet: skrifter, tredjepartsskript, ikoner og en «ingen kontakt»-side. Aldri API-et (/api/):
// det går alltid rett til serveren, og svarene lagres ikke på telefonen. Selve siden hentes også alltid fra serveren.
// Bytt versjonen i CACHE når listen under endres; gamle cacher slettes da ved neste oppstart.
const CACHE = 'skjold-stack-skall-v1';
const SKALL = [
  "/offline.html",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/pwa/ikon-192.png",
  "/pwa/ikon-512.png",
  "/vendor/react.production.min.js",
  "/vendor/react-dom.production.min.js",
  "/fonts/jetbrains-mono-latin-400-normal.woff2",
  "/fonts/jetbrains-mono-latin-500-normal.woff2",
  "/fonts/jetbrains-mono-latin-700-normal.woff2",
];
// Skrifter, tredjepartsskript og ikoner: fra cachen med en gang, og oppdatert i bakgrunnen til neste gang.
// Resten av de statiske filene: nettet først, cachen bare uten nett.
const FAST = /^\/(vendor|fonts|pwa)\//;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SKALL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('skjold-stack-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const lagre = (req, res) => {
  if (res.ok && res.type === 'basic') { const kopi = res.clone(); caches.open(CACHE).then((c) => c.put(req, kopi)); }
  return res;
};

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/sw.js') return;   // API-et: aldri fra cachen
  if (req.mode === 'navigate') {
    // Siden (med innloggingen) hentes alltid fra serveren. Uten kontakt: en enkel side med «Prøv igjen».
    e.respondWith(fetch(req).catch(() => caches.match('/offline.html').then((s) => s || Response.error())));
    return;
  }
  if (FAST.test(url.pathname)) {
    const nytt = fetch(req).then((res) => lagre(req, res));
    e.waitUntil(nytt.then(() => undefined, () => undefined));
    e.respondWith(caches.match(req).then((treff) => treff || nytt));
    return;
  }
  e.respondWith(fetch(req).then((res) => lagre(req, res)).catch(() => caches.match(req).then((treff) => treff || Response.error())));
});
