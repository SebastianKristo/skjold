// Service worker for konto-siden på Skjold Cloud: viser varsler fra varslingssenteret (Web Push) og åpner riktig side
// når du trykker på dem. Registreres av src/konto/varsler.tsx med scope /konto. Ingen hurtigbuffer: siden lastes alltid fersk.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let v = {};
  try { v = e.data ? e.data.json() : {}; } catch { v = { tittel: e.data ? e.data.text() : '' }; }
  const tittel = v.tittel || 'Skjold';
  const tekst = [v.tjeneste, v.tekst].filter(Boolean).join(' · ');
  e.waitUntil(self.registration.showNotification(tittel, {
    body: tekst,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: v.tag ? v.tag + ':' + tittel : undefined,
    requireInteraction: v.nivå === 'kritisk',
    data: { lenke: v.lenke || '', id: v.id || '' },
    lang: 'nb'
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const d = e.notification.data || {};
  const mål = d.lenke || '/konto/?side=varsler';
  e.waitUntil((async () => {
    const vinduer = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const her = vinduer.find((c) => c.url === new URL(mål, self.location.origin).href);
    if (her) return her.focus();
    return self.clients.openWindow(mål);
  })());
});
