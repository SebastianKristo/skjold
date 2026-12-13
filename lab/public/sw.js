// Service worker for Homelab (Nordlys). Prompt 32 (claude-code-web-cache-fiks.md):
// - Navigasjon/HTML: alltid nettverket først (cache bare som reserve uten nett), så en ny versjon slår inn med en gang.
// - Versjonerte filer (/assets/…?v=<build>, serveren skriver dem inn i HTML og importer): cache først (immutable).
// - Uversjonerte /assets/: nettverket først med revalidering. API-kall går aldri via cachen.
// - skipWaiting i install, clients.claim i activate, og alle gamle cacher (andre navn) slettes.
// Prompt 48: v33 – Innstillinger → AI → Kvitteringer (receipts-settings.js, receipts48.css), advarsler fra /api/ai/routing i AI-kontroll.
// Prompt 50: v34 – Media-plakater fra /api/media/bilde/… (WebP med ?v=<versjon>) svares cache-først fra en egen cache
// (BILDER, beholdes mellom versjoner, maks ~800 bilder), så andre gang Media åpnes kommer alle synlige plakater uten nettverkskall,
// også uten nett. Andre API-kall går fortsatt aldri via cachen.
// Prompt 50 (FAMWEB50): v35 – Familie i nytt design (family.js, family-web.js, family50.css). Sjekk inn-varsler (data.kind
// 'checkin.*') får handlingene 👍 / Ring / Hent (data.actions) som svarer med POST /api/family/checkin/:id/reply uten å åpne appen;
// «Hent meg» (data.priority 'high', kanal sjekkinn-hast) blir liggende til den er sett (requireInteraction) og vibrerer.
// Prompt 51 (WEBX51): v36 – offline-modus. Noen få lese-API-er (gjøremål, familiekalender, profil, tema) svares nettverk-først med
// siste kopi som reserve (egen cache API51, tømmes ved utlogging/401), og «sync»-hendelsen ber åpne faner sende offline-køen
// (sok-tema-offline.js, IndexedDB). Skrivinger går aldri via cachen.
// Prompt 51 (MEDCTL51): v37 – fjernkontroll i Media › Avspilling › Spilles nå (media-fjernkontroll.js).
// Prompt 51 (A11Y51): v38 – kontrast, berøringsflater og fokusmarkering (temavariabler i lys/mørk, web46.css).
// Prompt 52 (WEB52H): v39 – oppstart med faneoppsett fra cache (nav-boot.js), sideanimasjon, Ruter-buffer, «Nytt i versjon» som papirkort.
// Prompt 85: v40 – /api/state og /api/ui er med i lese-API-ene over. Uten dem stoppet oppstarten uten nett på «Kunne ikke starte:
// Failed to fetch», så verken skallet eller de lagrede gjøremålene kom fram når appen ble åpnet eller lastet på nytt frakoblet.
// Fase 3: v41 – skallet forhåndscaches ved installasjon (appskallet / og de statiske modulene og stilarkene det laster, med ?v=<build>),
// så første besøk uten nett viser appen. Versjonerte filer faller tilbake til samme fil uten ?v når nettet mangler.
// Skjold Huske: v42 – påminnelser (data.kind 'huske.paminnelse') har handlingene «Utsett» og «Ferdig», som svarer med
// POST /api/huske/tasks/:id/snooze {preset} eller /complete uten å åpne appen. Trykk på selve varselet åpner /huske/.
// Strategiene er de samme som i finans/sw.js; se docs/utvikling.md («Service workere»).
const CACHE = 'os-v42';
const API51 = 'api51-les';
const API51_RE = /^\/api\/(state|ui|tasks(\/lists)?|famcal51\/events|me|me\/layout|me\/theme51|me\/share51|family\/checkin|search51\/types)$/;
const BILDER = 'mb50-bilder';
const BILDER_MAX = 800;
const SHELL = ['/assets/icons/icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(precacheShell).catch(() => {})); self.skipWaiting(); });

/** Fase 3: henter appskallet (/) og følger de statiske importene i modulene det laster (ikke import(): rutene lastes ved behov). */
async function precacheShell() {
  const c = await caches.open(CACHE);
  const res = await fetch('/', { cache: 'no-store', credentials: 'same-origin' });
  if (!res.ok || res.redirected || !(res.headers.get('content-type') || '').includes('text/html')) return; // ikke innlogget: ingenting å cache
  await c.put(new Request('/'), res.clone());
  const html = await res.text();
  const seen = new Set(), queue = [];
  const add = (u) => { const url = new URL(u, self.location.origin); if (url.origin !== self.location.origin || !url.pathname.startsWith('/assets/') || !url.searchParams.has('v') || seen.has(url.href)) return; seen.add(url.href); queue.push(url.href); };
  for (const m of html.matchAll(/\b(?:src|href)=["']([^"']+\.(?:js|css)\?v=[^"']+)["']/g)) add(m[1]);
  while (queue.length && seen.size <= 250) {
    const u = queue.shift();
    const r = await fetch(u).catch(() => null);
    if (!r || !r.ok) continue;
    await c.put(u, r.clone());
    if (!/\.js\?/.test(u)) continue;
    const src = await r.text();
    for (const m of src.matchAll(/(?:\bfrom\s*|(?:^|[;\n])\s*import\s*)["']([^"'\n]+\.js\?v=[^"'\n]+)["']/g)) add(new URL(m[1], u).href);
  }
}
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k.startsWith('os-')).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', (e) => { if (e.data === 'skipWaiting' || e.data?.type === 'SKIP_WAITING') self.skipWaiting(); });
const put = (req, res) => { if (res && res.ok && res.type === 'basic' && !res.redirected) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); } return res; };
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/media/bilde/') && url.searchParams.has('v')) { e.respondWith(bilde(req)); return; }
  if (API51_RE.test(url.pathname)) { e.respondWith(api51(req)); return; }
  if (req.mode === 'navigate' && /^\/(login|logout)/.test(url.pathname)) caches.delete(API51).catch(() => {});
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/finans/') || url.pathname === '/version.json' || url.pathname === '/sw.js') return;
  if (req.mode === 'navigate') {
    // HTML: nettverket først, uten HTTP-cache. Uten nett: siste kopi.
    e.respondWith(fetch(req, { cache: 'no-store' }).then((res) => put(new Request(url.pathname), res)).catch(() => caches.match(url.pathname).then((r) => r || (/^\/(login|logout|cv|join)/.test(url.pathname) ? null : caches.match('/'))).then((r) => r || Response.error())));
    return;
  }
  if (!url.pathname.startsWith('/assets/')) return;
  if (url.searchParams.has('v')) {
    // Uten nett: en eldre kopi av samme fil (annen ?v) er bedre enn ingenting.
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => put(req, res)).catch((err) => caches.match(req, { ignoreSearch: true }).then((r) => { if (r) return r; throw err; }))));
    return;
  }
  e.respondWith(fetch(req, { cache: 'no-cache' }).then((res) => put(req, res)).catch(() => caches.match(req).then((r) => r || Response.error())));
});

/** Prompt 51: nettverket først for lese-API-ene over; uten nett siste kopi (merket X-Offline51-Cache: 1). 401 tømmer cachen. */
async function api51(req) {
  try {
    const res = await fetch(req);
    if (res.status === 401 || res.status === 403) { caches.delete(API51).catch(() => {}); return res; }
    if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(API51).then((c) => c.put(req, copy)).catch(() => {}); }
    return res;
  } catch (err) {
    const hit = await caches.open(API51).then((c) => c.match(req)).catch(() => null);
    if (!hit) throw err;
    const h = new Headers(hit.headers); h.set('X-Offline51-Cache', '1');
    return new Response(await hit.blob(), { status: hit.status, headers: h });
  }
}
self.addEventListener('sync', (e) => {
  if (e.tag !== 'webx51-queue') return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => cs.forEach((c) => c.postMessage({ type: 'webx51-flush' }))));
});

/** Prompt 50: cache først for plakatene (adressen har versjonen, så et endret bilde får ny adresse). */
async function bilde(req) {
  const c = await caches.open(BILDER);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === 'basic' && /^image\//.test(res.headers.get('content-type') || '')) {
    const copy = res.clone();
    c.put(req, copy).then(async () => { const ks = await c.keys(); if (ks.length > BILDER_MAX) await Promise.all(ks.slice(0, ks.length - BILDER_MAX).map((k) => c.delete(k))); }).catch(() => {});
  }
  return res;
}

/* ---------- Prompt 31: Web Push (varsler når fanen er lukket) ---------- */
// Serveren (server/notify.js → notifyUser) sender {title, body, url, tag, category, id?, actions?}, kryptert med aes128gcm.
// AI-svar vises ikke som varsel når en fane med dashbordet er synlig (der vises svaret i siden).
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  const title = d.title || 'Glimt';
  const opts = {
    body: String(d.body || '').replace(/\*\*/g, ''), tag: d.tag || undefined, renotify: !!d.tag, icon: d.icon || '/assets/icons/icon-192.png', badge: d.badge || '/assets/icons/icon-192.png', // prompt 39: Glimt-logo på AI-svar
    data: { url: d.url || '/#/oversikt', category: d.category || '', id: d.id ?? null, actions: d.actions || d.data?.actions || null, kind: d.data?.kind || null, checkinId: d.data?.checkinId ?? null, taskId: d.data?.taskId ?? null, snooze: d.data?.snooze?.default ?? null },
    actions: (Array.isArray(d.actions) ? d.actions : Array.isArray(d.data?.actions) ? d.data.actions : []).slice(0, Math.max(2, (self.Notification && Notification.maxActions) || 2)).map((a) => ({ action: a.action || a.id, title: a.title })),
  };
  if (d.data?.priority === 'high') { opts.requireInteraction = true; opts.vibrate = [300, 120, 300, 120, 300]; }
  e.waitUntil((async () => {
    const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const vis = cs.some((c) => c.visibilityState === 'visible' && !new URL(c.url).pathname.startsWith('/finans'));
    if (vis && d.category === 'ai') return;
    await self.registration.showNotification(title, opts);
  })());
});
self.addEventListener('notificationclick', (e) => {
  const n = e.notification, D = n.data || {};
  n.close();
  let url = D.url || '/#/oversikt';
  // Handlinger på prøve-varsler: Avslutt nå (oppsigelsessiden), Behold, Minn meg i morgen (PATCH på prøven).
  const act = e.action && Array.isArray(D.actions) ? D.actions.find((a) => (a.action || a.id) === e.action) : null;
  if (act?.url) url = act.url;
  e.waitUntil((async () => {
    // Prompt 50: svar på innsjekk/forespørsel med ett trykk. «Ring» åpner innsjekken (nummeret vises der); «Sjekk inn» åpner fanen.
    if (/^checkin\./.test(D.kind || '') && D.checkinId != null && e.action) {
      if (e.action === 'checkin') { url = `/#/familie/sjekk?req=${encodeURIComponent(D.checkinId)}`; }
      else if (['ok', 'call', 'pickup'].includes(e.action)) {
        let r = null;
        try { r = await fetch(`/api/family/checkin/${encodeURIComponent(D.checkinId)}/reply`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reply: e.action }) }); } catch {}
        if (e.action !== 'call' && r && r.ok) return;
        if (e.action === 'call') { try { const j = r && r.ok ? await r.json() : null; const ph = j && j.call && j.call.phone; if (ph) { await self.clients.openWindow(`tel:${String(ph).replace(/[^\d+]/g, '')}`); return; } } catch {} }
      }
    }
    // Skjold Huske: Utsett (standardvalget i Innstillinger) og Ferdig rett fra varselet.
    if (D.kind === 'huske.paminnelse' && D.taskId != null && (e.action === 'snooze' || e.action === 'done')) {
      const path = e.action === 'done' ? 'complete' : 'snooze';
      let r = null;
      try { r = await fetch(`/api/huske/tasks/${encodeURIComponent(D.taskId)}/${path}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(e.action === 'snooze' && D.snooze ? { preset: D.snooze } : {}) }); } catch {}
      if (r && r.ok) return;
    }
    if (act && act.patch && D.id != null) {
      try { await fetch(`/finans/api/subscriptions/trials/${encodeURIComponent(D.id)}`, { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(act.patch) }); } catch {}
      if (!act.url) return;
    }
    const abs = new URL(url, self.location.origin).href;
    if (new URL(abs).origin !== self.location.origin) { await self.clients.openWindow(abs); return; }
    const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const huske = new URL(abs).pathname.startsWith('/huske/');
    const c = huske ? cs.find((x) => new URL(x.url).pathname.startsWith('/huske/')) : cs.find((x) => !new URL(x.url).pathname.startsWith('/finans') && !new URL(x.url).pathname.startsWith('/huske/'));
    if (c) { try { await c.focus(); } catch {} try { if ('navigate' in c) await c.navigate(abs); } catch {} return; }
    await self.clients.openWindow(abs);
  })());
});
