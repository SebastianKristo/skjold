import { createServer, request as httpRequest, type IncomingMessage, type Server } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { connect } from 'node:net';
import { svarStatus, vilHaHtml, type StatusVariant } from '../statusside.js';

/**
 * Reserven svarer ikke selv: alt som kommer inn (fra Cloudflare-tunnelen på dette stedet eller fra appene)
 * sendes videre til lederen over Tailscale. Strømmer, Range-forespørsler og WebSocket går rett gjennom.
 */
/** Så lenge en forespørsel venter på at lederen er tilbake (omstart etter oppdatering tar 5–20 s). */
const WAIT_MS = 25_000;
/** En nettleser venter kortere: statussiden sjekker selv igjen og laster inn siden når lederen svarer. */
const WAIT_HTML_MS = 8_000;

export function startProxy(opts: { port: number; host: string; target: () => string | null; node: string; log?: (msg: string) => void; waitMs?: number; waitHtmlMs?: number }): Promise<Server> {
  // Nettlesere får Skjold-statussiden (HTML), API-kall og apper får JSON som før. Retry-After: 5 på begge.
  const fail = (req: IncomingMessage, res: import('node:http').ServerResponse, code: number, msg: string, variant?: StatusVariant) => {
    if (res.headersSent) { res.destroy(); return; }
    const hoder = { 'x-skjold-node': opts.node };
    if (!variant) {
      res.writeHead(code, { ...hoder, 'content-type': 'application/json; charset=utf-8', 'retry-after': '5' });
      res.end(JSON.stringify({ error: msg }));
      return;
    }
    svarStatus(req, res, code, { tjeneste: 'musikk', variant, sekunder: 5 }, { error: msg }, hoder);
  };

  // Når lederen starter på nytt (oppdatering) eller det byttes leder, venter vi litt i stedet for å svare
  // med en feil med en gang: forespørselen holdes i opptil WAIT_MS og sendes når lederen svarer igjen.
  // Bare GET/HEAD prøves på nytt (de har ingen innhold som allerede er lest).
  const server = createServer((req, res) => {
    const started = Date.now();
    const retryable = req.method === 'GET' || req.method === 'HEAD';
    const waitMs = vilHaHtml(req) ? (opts.waitHtmlMs ?? WAIT_HTML_MS) : (opts.waitMs ?? WAIT_MS);
    let closed = false;
    res.on('close', () => { closed = true; });
    const attempt = () => {
      if (closed) return;
      const target = opts.target();
      if (!target) {
        if (retryable && Date.now() - started < waitMs) { setTimeout(attempt, 500); return; }
        return fail(req, res, 503, 'Skjold Musikk bytter server akkurat nå. Prøv igjen om noen sekunder.', 'bytter');
      }
      // Bare en sti hos lederen. «GET http://annen-vert/…» og «//annen-vert/…» skal aldri sendes et annet sted (SSRF).
      const sti = req.url ?? '/';
      if (!sti.startsWith('/') || sti.startsWith('//')) return fail(req, res, 400, 'Ugyldig adresse');
      const url = new URL(sti, target);
      if (url.origin !== new URL(target).origin) return fail(req, res, 400, 'Ugyldig adresse');
      const headers = { ...req.headers, host: url.host, 'x-forwarded-host': req.headers.host ?? '', 'x-forwarded-for': forwardedFor(req), 'x-skjold-via': opts.node };
      const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
      let answered = false;
      const up = send(url, { method: req.method, headers }, (r) => {
        answered = true;
        res.writeHead(r.statusCode ?? 502, { ...r.headers, 'x-skjold-node': opts.node });
        r.pipe(res);
      });
      // Tomgang (f.eks. en sang på pause) i 10 minutter: lukk forbindelsen.
      up.setTimeout(10 * 60_000, () => up.destroy(new Error('ingen trafikk på 10 min')));
      up.on('error', (err) => {
        if (closed) return;
        const code = (err as NodeJS.ErrnoException).code;
        if (!answered && retryable && Date.now() - started < waitMs && (code === 'ECONNREFUSED' || code === 'ECONNRESET' || code === 'EHOSTUNREACH')) {
          setTimeout(attempt, 1000);
          return;
        }
        if (!/ingen trafikk/.test(err.message)) opts.log?.(`videresending feilet: ${err.message}`);
        fail(req, res, 502, 'Fikk ikke kontakt med hovedserveren. Prøv igjen om litt.', 'nede');
      });
      res.on('close', () => up.destroy());
      if (retryable) up.end(); else req.pipe(up);
    };
    attempt();
  });

  // WebSocket o.l.: koble rett gjennom til lederen.
  server.on('upgrade', (req, socket, head) => {
    const target = opts.target();
    if (!target || !String(req.url ?? '').startsWith('/') || String(req.url).startsWith('//') || /[\r\n]/.test(String(req.url))) return socket.destroy();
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
