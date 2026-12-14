// Skjold Huske · en liten WebSocket-server (RFC 6455) uten avhengigheter, for sanntid på /api/ws.
// Bare det sanntiden trenger: tekstmeldinger, ping/pong og lukking. Meldinger fra klienten er små (maks 4 KB).
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

class Forbindelse extends EventEmitter {
  constructor(socket, maks) {
    super();
    this.socket = socket;
    this.maks = maks;
    this.readyState = 1;
    this.buf = Buffer.alloc(0);
    this.deler = [];
    socket.on('data', (d) => this.#data(d));
    socket.on('close', () => this.#lukket());
    socket.on('error', (e) => { this.emit('error', e); this.#lukket(); });
    socket.setNoDelay?.(true);
  }
  #lukket() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.emit('close');
  }
  #data(d) {
    this.buf = Buffer.concat([this.buf, d]);
    for (;;) {
      if (this.buf.length < 2) return;
      const b0 = this.buf[0], b1 = this.buf[1];
      const fin = !!(b0 & 0x80), op = b0 & 0x0f, maskert = !!(b1 & 0x80);
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = Number(this.buf.readBigUInt64BE(2)); off = 10; }
      if (len > this.maks) { this.close(1009, 'For stor melding'); return; }
      if (!maskert) { this.close(1002, 'Meldingen må være maskert'); return; }
      if (this.buf.length < off + 4 + len) return;
      const mask = this.buf.subarray(off, off + 4);
      const data = Buffer.from(this.buf.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      this.buf = this.buf.subarray(off + 4 + len);
      if (op === 0x8) { this.close(); return; }
      if (op === 0x9) { this.#skriv(0xa, data); continue; }
      if (op === 0xa) { this.emit('pong'); continue; }
      if (op === 0x1 || op === 0x2 || op === 0x0) {
        this.deler.push(data);
        if (this.deler.reduce((n, x) => n + x.length, 0) > this.maks) { this.close(1009, 'For stor melding'); return; }
        if (fin) { const hel = Buffer.concat(this.deler); this.deler = []; this.emit('message', hel); }
      }
    }
  }
  #skriv(op, data = Buffer.alloc(0)) {
    if (this.readyState !== 1 && op !== 0x8) return;
    const n = data.length;
    const hode = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : (() => { const h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); return h; })();
    try { this.socket.write(Buffer.concat([hode, data])); } catch { /* lukket */ }
  }
  send(tekst) { this.#skriv(0x1, Buffer.from(String(tekst))); }
  ping() { this.#skriv(0x9); }
  close(kode = 1000, grunn = '') {
    if (this.readyState !== 1) return;
    const b = Buffer.alloc(2 + Buffer.byteLength(grunn));
    b.writeUInt16BE(kode, 0); b.write(grunn, 2);
    this.#skriv(0x8, b);
    this.readyState = 2;
    setTimeout(() => this.terminate(), 200).unref?.();
  }
  terminate() { try { this.socket.destroy(); } catch { /* */ } this.#lukket(); }
}

/** Gjør om en HTTP-oppgradering til en WebSocket. → Forbindelse, eller null (feil forespørsel; socketen er lukket). */
export function oppgrader(req, socket, head, { maks = 4096 } = {}) {
  const nokkel = req.headers['sec-websocket-key'];
  if (String(req.headers.upgrade || '').toLowerCase() !== 'websocket' || !nokkel || req.headers['sec-websocket-version'] !== '13') {
    socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return null;
  }
  const svar = createHash('sha1').update(nokkel + GUID).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${svar}\r\n\r\n`);
  const f = new Forbindelse(socket, maks);
  if (head && head.length) socket.unshift(head);
  return f;
}
