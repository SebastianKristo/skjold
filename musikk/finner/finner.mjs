#!/usr/bin/env node
/**
 * Skjold-finner: finner DLNA-spillere og Lyrion-servere på hjemmenettet for Skjold Musikk.
 *
 * Skjold Musikk står i Docker med vanlig (bridge) nettverk. Derfra når ikke multicast (SSDP) og kringkasting (Lyrion,
 * UDP 3483) ut på hjemmenettet. Skjold-finner kjører med vertens nettverk (--network host), gjør bare søkene og gir
 * funnene til Skjold Musikk over HTTP. Ingen avhengigheter (bare Node), ingen styring av spillerne.
 *
 *   GET  /api/finner  {tjeneste, versjon, koblet}       (åpen: Musikk ser om den finnes og om den er koblet)
 *   POST /api/koble   {nokkel}                          (første gang: Musikk gir nøkkelen sin; etterpå 409)
 *   GET  /api/funn    {dlna:[{location,usn,server}], lyrion:[{url,name}], tid}   (Authorization: Bearer <nøkkel>)
 *   POST /api/sok     søk nå, og svar som /api/funn       (Authorization: Bearer <nøkkel>)
 *   GET  /helse       ok
 *
 * Nøkkelen lages av Skjold Musikk (aldri i koden). Finneren lagrer bare en hash av den i /data/nokkel. Slett fila
 * (og start finneren på nytt) for å koble til en annen server.
 *
 * Miljø: FINNER_PORT (4849), FINNER_LYTT (0.0.0.0), FINNER_GRENSESNITT (IPv4 for multicast, valgfritt),
 * FINNER_INTERVALL_MIN (5), FINNER_DATA (/data).
 */
import { createSocket } from 'node:dgram';
import { createServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const VERSJON = '1.0.0';
const SSDP_ADR = '239.255.255.250';
const SSDP_PORT = 1900;
const RENDERER = 'urn:schemas-upnp-org:device:MediaRenderer:1';
/** Hvor lenge en spiller huskes uten nytt svar. */
const HUSK_MS = 60 * 60_000;
/** Hvor lenge den tar imot en nøkkel etter oppstart, når den ikke er koblet. */
const KOBLE_VINDU_MS = 30 * 60_000;

/** Private IPv4-adresser (hjemmenettet). Alt annet ignoreres. */
export function privatIp(h) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(h));
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** Les et SSDP-svar eller en NOTIFY. Bare spillere (MediaRenderer eller AVTransport). */
export function lesSsdp(tekst) {
  const linjer = String(tekst).split(/\r?\n/);
  const svar = /^HTTP\/1\.\d\s+200/i.test(linjer[0] ?? '');
  const notify = /^NOTIFY\s+\*/i.test(linjer[0] ?? '');
  if (!svar && !notify) return null;
  const h = {};
  for (const l of linjer.slice(1)) {
    const i = l.indexOf(':');
    if (i > 0) h[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim();
  }
  const type = svar ? h.st : h.nt;
  if (!/urn:schemas-upnp-org:(device:MediaRenderer|service:AVTransport):\d/i.test(type ?? '')) return null;
  const borte = notify && /ssdp:byebye/i.test(h.nts ?? '');
  const location = h.location ?? '';
  if (!borte && !/^https?:\/\//i.test(location)) return null;
  return { location, usn: h.usn, server: h.server, borte };
}

/** Lyrions TLV-svar: «E», så felt med tagg (4 tegn), lengde (1 byte) og verdi. */
export function lesLyrion(data) {
  if (!data.length || data[0] !== 0x45) return null;
  let i = 1;
  let port = 9000;
  let name;
  while (i + 5 <= data.length) {
    const tag = data.subarray(i, i + 4).toString('latin1');
    const len = data[i + 4];
    const val = data.subarray(i + 5, i + 5 + len).toString('utf8');
    i += 5 + len;
    if (tag === 'JSON' && /^\d{1,5}$/.test(val)) port = Number(val);
    if (tag === 'NAME' && val) name = val;
  }
  return { port, name };
}

const vertAv = (u) => { try { return new URL(u).hostname; } catch { return ''; } };

/** SSDP-søk: M-SEARCH (to ganger) og svarene i `ms` millisekunder. */
function ssdpSok(ms, grensesnitt) {
  return new Promise((resolve) => {
    const funn = [];
    const so = createSocket({ type: 'udp4', reuseAddr: true });
    const slutt = () => { try { so.close(); } catch { /* lukket */ } resolve(funn); };
    const t = setTimeout(slutt, ms);
    so.on('error', () => { clearTimeout(t); slutt(); });
    so.on('message', (msg, r) => {
      const s = lesSsdp(msg.toString('latin1'));
      if (s && !s.borte && privatIp(r.address) && privatIp(vertAv(s.location))) funn.push(s);
    });
    so.bind({ port: 0, ...(grensesnitt ? { address: grensesnitt } : {}) }, () => {
      try {
        if (grensesnitt) so.setMulticastInterface(grensesnitt);
        so.setMulticastTTL(2);
        const send = () => {
          for (const st of [RENDERER, 'urn:schemas-upnp-org:service:AVTransport:1', 'urn:schemas-upnp-org:device:MediaRenderer:2', 'urn:schemas-upnp-org:service:AVTransport:2']) {
            const m = Buffer.from(['M-SEARCH * HTTP/1.1', `HOST: ${SSDP_ADR}:${SSDP_PORT}`, 'MAN: "ssdp:discover"', 'MX: 2', `ST: ${st}`, 'USER-AGENT: Skjold/1.0 UPnP/1.1 SkjoldFinner/1.0', '', ''].join('\r\n'), 'latin1');
            so.send(m, SSDP_PORT, SSDP_ADR, () => undefined);
          }
        };
        send();
        setTimeout(send, 600).unref();
      } catch { clearTimeout(t); slutt(); }
    });
  });
}

/** Lyrions oppdagelse: kringkast på UDP 3483 og samle svarene. */
function lyrionSok(ms) {
  return new Promise((resolve) => {
    const funn = new Map();
    let gjenta;
    const so = createSocket({ type: 'udp4', reuseAddr: true });
    const slutt = () => { clearTimeout(gjenta); try { so.close(); } catch { /* lukket */ } resolve([...funn.values()]); };
    const t = setTimeout(slutt, ms);
    so.on('error', () => { clearTimeout(t); slutt(); });
    so.on('message', (msg, r) => {
      const s = lesLyrion(msg);
      if (s && privatIp(r.address)) funn.set(r.address + ":" + s.port, { url: `http://${r.address}:${s.port}`, name: s.name });
    });
    so.bind(() => {
      try {
        so.setBroadcast(true);
        const send = () => so.send(Buffer.from('eIPAD\0NAME\0JSON\0', 'latin1'), 3483, '255.255.255.255', () => undefined);
        send();
        if (ms >= 1000) gjenta = setTimeout(() => { try { send(); } catch { slutt(); } }, 500);
      } catch { clearTimeout(t); slutt(); }
    });
  });
}

/** Lytt på NOTIFY fra spillerne (port 1900, delt med andre). */
function ssdpLytt(cb, grensesnitt) {
  const so = createSocket({ type: 'udp4', reuseAddr: true });
  so.on('error', () => { try { so.close(); } catch { /* lukket */ } });
  so.on('message', (msg, r) => {
    const s = lesSsdp(msg.toString('latin1'));
    if (s && privatIp(r.address) && (s.borte || privatIp(vertAv(s.location)))) cb(s);
  });
  so.bind({ port: SSDP_PORT, exclusive: false }, () => {
    try { so.addMembership(SSDP_ADR, grensesnitt); } catch { /* ingen multicast */ }
  });
  return () => { try { so.close(); } catch { /* lukket */ } };
}

const hash = (k) => createHash('sha256').update(String(k)).digest();

/**
 * Lag finneren. `sok` og `lytt` kan byttes ut i tester (falske søk, ingen ekte nettverk).
 */
export function lagFinner(valg = {}) {
  const dataDir = valg.dataDir ?? process.env.FINNER_DATA ?? '/data';
  const grensesnitt = valg.grensesnitt ?? (process.env.FINNER_GRENSESNITT || undefined);
  const sokDlna = valg.sokDlna ?? ((ms) => ssdpSok(ms, grensesnitt));
  const sokLyrion = valg.sokLyrion ?? ((ms) => lyrionSok(ms));
  const nokkelFil = join(dataDir, 'nokkel');
  const startet = Date.now();
  /** Hash av nøkkelen (lagres; i minnet hvis data-mappa ikke kan skrives). */
  let nokkel = null;
  try { const t = readFileSync(nokkelFil, 'utf8').trim(); if (/^[0-9a-f]{64}$/.test(t)) nokkel = Buffer.from(t, 'hex'); } catch { /* ikke koblet */ }
  const dlna = new Map();
  const lyrion = new Map();
  let tid = null;
  let pagar = null;

  const husk = (s) => {
    if (s.borte) { for (const [k, v] of dlna) if (v.usn && s.usn && v.usn.split('::')[0] === s.usn.split('::')[0]) dlna.delete(k); return; }
    dlna.set(s.location, { location: s.location, usn: s.usn, server: s.server, sett: Date.now() });
  };
  const sok = () => (pagar ??= (async () => {
    const [d, l] = await Promise.all([sokDlna(2500).catch(() => []), sokLyrion(1500).catch(() => [])]);
    for (const s of d) husk(s);
    for (const s of l) lyrion.set(s.url, { ...s, sett: Date.now() });
    const grense = Date.now() - HUSK_MS;
    for (const [k, v] of dlna) if (v.sett < grense) dlna.delete(k);
    for (const [k, v] of lyrion) if (v.sett < grense) lyrion.delete(k);
    tid = new Date().toISOString();
  })().finally(() => { pagar = null; }));
  const funn = () => ({
    dlna: [...dlna.values()].map(({ location, usn, server }) => ({ location, ...(usn ? { usn } : {}), ...(server ? { server } : {}) })),
    lyrion: [...lyrion.values()].map(({ url, name }) => ({ url, ...(name ? { name } : {}) })),
    tid,
  });
  const gyldig = (req) => {
    const m = /^Bearer (\S{16,200})$/.exec(String(req.headers.authorization ?? ''));
    return Boolean(nokkel && m && timingSafeEqual(hash(m[1]), nokkel));
  };

  const server = createServer((req, res) => {
    const json = (status, b) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(b)); };
    const url = (req.url ?? '').split('?')[0];
    if (req.method === 'GET' && url === '/helse') { res.writeHead(200); return res.end('ok'); }
    if (req.method === 'GET' && url === '/api/finner') return json(200, { tjeneste: 'skjold-finner', versjon: VERSJON, koblet: Boolean(nokkel) });
    if (req.method === 'POST' && url === '/api/koble') {
      let body = '';
      req.on('data', (d) => { body += d; if (body.length > 4096) req.destroy(); });
      req.on('end', () => {
        if (nokkel) return json(409, { feil: 'Skjold-finner er allerede koblet til en server. Slett nøkkelfila i data-mappa og start på nytt for å koble på nytt.' });
        if (Date.now() - startet > KOBLE_VINDU_MS) return json(403, { feil: 'Kobling er bare åpen de første 30 minuttene etter oppstart. Start Skjold-finner på nytt.' });
        let k = '';
        try { k = String(JSON.parse(body).nokkel ?? ''); } catch { /* ugyldig */ }
        if (!/^[\w-]{32,200}$/.test(k)) return json(400, { feil: 'Ugyldig nøkkel' });
        nokkel = hash(k);
        try { mkdirSync(dataDir, { recursive: true }); writeFileSync(nokkelFil, nokkel.toString('hex'), { mode: 0o600 }); } catch {
          console.warn('Skjold-finner: fikk ikke lagret nøkkelen (data-mappa kan ikke skrives). Den huskes til neste omstart.');
        }
        console.log('Skjold-finner: koblet til Skjold Musikk.');
        return json(200, { ok: true });
      });
      return;
    }
    if (url === '/api/funn' || url === '/api/sok') {
      if (!gyldig(req)) return json(401, { feil: 'Ikke koblet' });
      if (req.method === 'GET' && url === '/api/funn') return json(200, funn());
      if (req.method === 'POST' && url === '/api/sok') { void sok().then(() => json(200, funn()), () => json(200, funn())); return; }
    }
    json(404, { feil: 'Finnes ikke' });
  });
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;

  const stoppere = [];
  return {
    server, sok, funn,
    /** Lytt på NOTIFY og søk ved oppstart og hvert `intervallMin` minutt. */
    start(intervallMin = Number(process.env.FINNER_INTERVALL_MIN) || 5) {
      stoppere.push((valg.lytt ?? ssdpLytt)(husk, grensesnitt));
      void sok();
      const t = setInterval(() => void sok(), Math.max(1, intervallMin) * 60_000);
      t.unref();
      stoppere.push(() => clearInterval(t));
    },
    stopp() { for (const s of stoppere.splice(0)) s(); server.close(); },
  };
}

// Kjørt direkte (node finner.mjs): start tjenesten.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const f = lagFinner();
  const port = Number(process.env.FINNER_PORT) || 4849;
  const lytt = process.env.FINNER_LYTT || '0.0.0.0';
  f.server.listen(port, lytt, () => console.log(`Skjold-finner ${VERSJON} lytter på ${lytt}:${port}`));
  f.start();
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { f.stopp(); process.exit(0); });
}
