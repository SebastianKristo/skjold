// Skjold Huske · WebSocket-klienten til Home Assistant, med samme form som pakken «ws» (det gjoremal/ha.js bruker):
// new WebSocket(url, valg), .on('message'|'error'|'close'|'open'), .send(), .close(), .terminate(), readyState.
// Bygger på WebSocket-en som følger med Node 22. Ingen avhengigheter.
import { EventEmitter } from 'node:events';

export default class WebSocket extends EventEmitter {
  constructor(url, { handshakeTimeout = 8000 } = {}) {
    super();
    const Ws = globalThis.WebSocket;
    if (typeof Ws !== 'function') throw new Error('Node mangler WebSocket (krever Node 22)');
    this.ws = new Ws(url);
    const t = setTimeout(() => { if (this.ws.readyState === 0) { this.emit('error', Object.assign(new Error('Tidsavbrudd'), { code: 'ETIMEDOUT' })); this.terminate(); } }, handshakeTimeout);
    t.unref?.();
    this.ws.addEventListener('open', () => { clearTimeout(t); this.emit('open'); });
    this.ws.addEventListener('message', (e) => this.emit('message', typeof e.data === 'string' ? e.data : Buffer.from(e.data)));
    this.ws.addEventListener('error', (e) => this.emit('error', Object.assign(new Error(e?.message ?? 'WebSocket-feil'), { code: e?.error?.code ?? 'EWS' })));
    this.ws.addEventListener('close', () => { clearTimeout(t); this.emit('close'); });
  }
  get readyState() { return this.ws.readyState; }
  send(d) { this.ws.send(d); }
  close() { try { this.ws.close(); } catch { /* */ } }
  terminate() { this.close(); }
}
