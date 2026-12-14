// Skjold Huske · sanntid på /api/ws, med samme meldinger som i Skjoldlab (server/realtime.js):
// {type: 'hello' | 'tasks' | 'todo:changed' | 'notify' | 'pong', ...payload, ts}. Klienten kan sende «ping».
// Innlogging med økt-informasjonskapselen (nettleseren), Authorization: Bearer <token> eller ?token=<token> (appene).
// Serveren pinger hvert 30. sekund og kobler fra døde forbindelser. Uten userIds går meldingen bare til administratorene.
import { oppgrader } from '../ws.js';
import { isAdmin } from './auth/session.js';

const clients = new Set(); // { ws, user, alive }
let timer = null;

// Lyttere på endringer i listene og oppgavene ({type:'tasks'}), f.eks. synken med Google Tasks (src/google.js).
// Alle endringer i Gjøremål og Huske går gjennom send() i routes.js, som kaller broadcast('tasks', …) med dem som har tilgang.
const lyttere = new Set();
/** fn(payload, userIds) kalles for hver endring. → funksjon som fjerner lytteren. */
export function påEndring(fn) { lyttere.add(fn); return () => lyttere.delete(fn); }

export function broadcast(type, payload = {}, userIds = null) {
  if (type === 'tasks' && lyttere.size) for (const fn of lyttere) { try { fn(payload, userIds); } catch (e) { console.warn('[sanntid] lytter:', e.message); } }
  if (!clients.size) return 0;
  const msg = JSON.stringify({ ...payload, type, ts: Date.now() });
  let n = 0;
  for (const c of clients) {
    if (userIds ? !userIds.includes(c.user) : !isAdmin(c.user)) continue;
    if (c.ws.readyState === 1) { c.ws.send(msg); n++; }
  }
  return n;
}
export const realtimeClients = () => clients.size;

export function closeRealtime() {
  for (const c of clients) { try { c.ws.close(1001, 'Serveren starter på nytt'); } catch { /* */ } }
  clients.clear();
  clearInterval(timer); timer = null;
}

/** authenticate(req, token) → bruker-id | null. */
export function attachRealtime(server, authenticate) {
  server.on('upgrade', async (req, socket, head) => {
    let url;
    try { url = new URL(req.url, 'http://x'); } catch { socket.destroy(); return; }
    if (url.pathname !== '/api/ws') { socket.destroy(); return; }
    let user = null;
    try { user = await authenticate(req, url.searchParams.get('token')); } catch { user = null; }
    if (!user) { socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); socket.destroy(); return; }
    const ws = oppgrader(req, socket, head, { maks: 4096 });
    if (!ws) return;
    const c = { ws, user, alive: true };
    clients.add(c);
    ws.on('pong', () => { c.alive = true; });
    ws.on('message', (data) => {
      const t = String(data).slice(0, 200);
      if (t === 'ping' || /"type"\s*:\s*"ping"/.test(t)) ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
    });
    ws.on('close', () => clients.delete(c));
    ws.on('error', () => clients.delete(c));
    ws.send(JSON.stringify({ type: 'hello', user, ts: Date.now() }));
  });
  if (!timer) {
    timer = setInterval(() => {
      for (const c of clients) {
        if (!c.alive) { c.ws.terminate(); clients.delete(c); continue; }
        c.alive = false;
        try { c.ws.ping(); } catch { /* */ }
      }
    }, 30_000);
    timer.unref?.();
  }
}
