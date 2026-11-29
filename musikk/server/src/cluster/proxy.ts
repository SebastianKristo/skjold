import { createServer, request as httpRequest, type IncomingMessage, type Server } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { connect } from 'node:net';

/**
 * Reserven svarer ikke selv: alt som kommer inn (fra Cloudflare-tunnelen på dette stedet eller fra appene)
 * sendes videre til lederen over Tailscale. Strømmer, Range-forespørsler og WebSocket går rett gjennom.
 */
export function startProxy(opts: { port: number; host: string; target: () => string | null; node: string; log?: (msg: string) => void }): Promise<Server> {
  const fail = (res: import('node:http').ServerResponse, code: number, msg: string) => {
    if (res.headersSent) { res.destroy(); return; }
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'retry-after': '5', 'x-skjold-node': opts.node });
    res.end(JSON.stringify({ error: msg }));
  };

  const server = createServer((req, res) => {
    const target = opts.target();
    if (!target) return fail(res, 503, 'Skjold Musikk bytter server akkurat nå. Prøv igjen om noen sekunder.');
    const url = new URL(req.url ?? '/', target);
    const headers = { ...req.headers, host: url.host, 'x-forwarded-host': req.headers.host ?? '', 'x-forwarded-for': forwardedFor(req), 'x-skjold-via': opts.node };
    const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
    const up = send(url, { method: req.method, headers }, (r) => {
      res.writeHead(r.statusCode ?? 502, { ...r.headers, 'x-skjold-node': opts.node });
      r.pipe(res);
    });
    up.setTimeout(10 * 60_000, () => up.destroy(new Error('tidsavbrudd')));
    up.on('error', (err) => { opts.log?.(`videresending feilet: ${err.message}`); fail(res, 502, 'Fikk ikke kontakt med hovedserveren. Prøv igjen om litt.'); });
    req.pipe(up);
    res.on('close', () => up.destroy());
  });

  // WebSocket o.l.: koble rett gjennom til lederen.
  server.on('upgrade', (req, socket, head) => {
    const target = opts.target();
    if (!target) return socket.destroy();
    const u = new URL(target);
    const up = connect(Number(u.port || (u.protocol === 'https:' ? 443 : 80)), u.hostname, () => {
      const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`, ...Object.entries(req.headers).map(([k, v]) => `${k}: ${k === 'host' ? u.host : String(v)}`)];
      up.write(`${lines.join('\r\n')}\r\n\r\n`);
      if (head.length) up.write(head);
      up.pipe(socket).pipe(up);
    });
    up.on('error', () => socket.destroy());
    socket.on('error', () => up.destroy());
  });

  return new Promise((ok, no) => {
    server.once('error', no);
    server.listen(opts.port, opts.host, () => { server.off('error', no); ok(server); });
  });
}

function forwardedFor(req: IncomingMessage): string {
  const prev = req.headers['x-forwarded-for'];
  const ip = req.socket.remoteAddress ?? '';
  return prev ? `${String(prev)}, ${ip}` : ip;
}
