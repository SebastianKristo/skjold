// Skjold Huske · service worker: varslene (Web Push) med handlingene «Utsett» og «Ferdig».
// Samme meldinger som i Skjoldlab (lab/public/sw.js): {title, body, url, tag, category, data:{kind, taskId, actions, snooze}}.
// Utsett (standardvalget i Innstillinger) og Ferdig svarer med POST /api/huske/tasks/:id/snooze|complete uten å åpne appen.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  const handlinger = Array.isArray(d.actions) ? d.actions : Array.isArray(d.data?.actions) ? d.data.actions : [];
  const opts = {
    body: String(d.body || ''), tag: d.tag || undefined, renotify: !!d.tag, icon: '/assets/huske/icons/icon-192.png', badge: '/assets/huske/icons/icon-192.png',
    data: { url: d.url || '/huske/', kind: d.data?.kind || null, taskId: d.data?.taskId ?? null, snooze: d.data?.snooze?.default ?? null },
    actions: handlinger.slice(0, Math.max(2, (self.Notification && Notification.maxActions) || 2)).map((a) => ({ action: a.action || a.id, title: a.title })),
  };
  e.waitUntil(self.registration.showNotification(d.title || 'Skjold Huske', opts));
});

self.addEventListener('notificationclick', (e) => {
  const n = e.notification, D = n.data || {};
  n.close();
  e.waitUntil((async () => {
    if (D.kind === 'huske.paminnelse' && D.taskId != null && (e.action === 'snooze' || e.action === 'done')) {
      const sti = e.action === 'done' ? 'complete' : 'snooze';
      let r = null;
      try { r = await fetch(`/api/huske/tasks/${encodeURIComponent(D.taskId)}/${sti}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(e.action === 'snooze' && D.snooze ? { preset: D.snooze } : {}) }); } catch { /* åpner appen under */ }
      if (r && r.ok) return;
    }
    const abs = new URL(D.url || '/huske/', self.location.origin).href;
    if (new URL(abs).origin !== self.location.origin) { await self.clients.openWindow(abs); return; }
    const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const c = cs.find((x) => new URL(x.url).pathname.startsWith('/huske/'));
    if (c) { try { await c.focus(); } catch { /* */ } try { if ('navigate' in c) await c.navigate(abs); } catch { /* */ } return; }
    await self.clients.openWindow(abs);
  })());
});
