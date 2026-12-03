// Et falskt wireproxy-program til testene av den innebygde VPN-utgangen (livetv/wgproc.ts).
// Leser konfigen Skjold skriver (-c), lytter som HTTP-proxy med CONNECT på [http] BindAddress (med brukernavn og
// passord), og svarer på helsesidene (-i, /metrics) som ekte wireproxy. Alle CONNECT går til en falsk kilde i testen.
//
// Styres med miljøvariabler (arves fra testen ved hver oppstart):
//   FAKE_UPSTREAM_PORT   porten til den falske HTTPS-kilden (alle verter går dit)
//   FAKE_CONNECT_LOG     fil der hver CONNECT-vert skrives (én per linje)
//   FAKE_FAIL=1          skriver en feil (med nøkkelen, for å prøve maskeringen) og avslutter med kode 1
//   FAKE_NO_HANDSHAKE=1  tunnelen kommer aldri opp: last_handshake_time_sec=0, og CONNECT lukkes uten svar (som wireproxy)

/** Lager det kjørbare programmet (med node fra testen i shebang-linjen) og gir stien. */
export function fakeWireproxySource(nodePath: string): string {
  return `#!${nodePath}
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';

const args = process.argv.slice(2);
const arg = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const confPath = arg('-c');
const info = arg('-i');
const text = fs.readFileSync(confPath, 'utf8');
const val = (k) => (new RegExp('^' + k + '\\\\s*=\\\\s*(.+)$', 'mi').exec(text) || [])[1]?.trim() ?? null;
const priv = val('PrivateKey');
if (process.env.FAKE_FAIL === '1') {
  console.error('DEBUG: 2026/12/03 13:30:35 Routine: encryption worker 1 - started');
  console.error('2026/12/03 13:30:35 invalid base64 string: ' + priv);
  process.exit(1);
}
const bind = val('BindAddress');
const [host, port] = [bind.slice(0, bind.lastIndexOf(':')), Number(bind.slice(bind.lastIndexOf(':') + 1))];
const auth = 'Basic ' + Buffer.from(val('Username') + ':' + val('Password')).toString('base64');
const noHandshake = process.env.FAKE_NO_HANDSHAKE === '1';
const upstream = Number(process.env.FAKE_UPSTREAM_PORT);

const proxy = http.createServer((_req, res) => res.writeHead(405).end());
proxy.on('connect', (req, sock) => {
  if (req.headers['proxy-authorization'] !== auth) {
    sock.end('HTTP/1.1 407 Proxy Authentication Required\\r\\n\\r\\n');
    return;
  }
  if (process.env.FAKE_CONNECT_LOG) fs.appendFileSync(process.env.FAKE_CONNECT_LOG, req.url + '\\n');
  if (noHandshake) {
    console.error('2026/12/03 13:30:47 dial proxy failed: tun tcp dial failed: i/o timeout');
    sock.destroy();
    return;
  }
  const up = net.connect(upstream, '127.0.0.1', () => {
    sock.write('HTTP/1.1 200 Connection established\\r\\n\\r\\n');
    up.pipe(sock);
    sock.pipe(up);
  });
  up.on('error', () => sock.destroy());
  sock.on('error', () => up.destroy());
});
proxy.listen(port, host, () => console.error('DEBUG: 2026/12/03 13:30:35 peer(abcd…wxyz) - Sending handshake initiation'));

if (info) {
  const i = info.lastIndexOf(':');
  http.createServer((req, res) => {
    if (req.url === '/metrics') {
      const sec = noHandshake ? 0 : Math.floor(Date.now() / 1000);
      res.writeHead(200).end('private_key=REDACTED\\nlast_handshake_time_sec=' + sec + '\\nlast_handshake_time_nsec=0\\n');
    } else res.writeHead(404).end();
  }).listen(Number(info.slice(i + 1)), info.slice(0, i));
}
process.on('SIGTERM', () => process.exit(0));
`;
}
