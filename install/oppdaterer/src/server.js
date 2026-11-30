// HTTP-API-et til Skjold Oppdaterer (port 8099, bare på Docker-nettverket «skjold»).
//
//   GET  /helse                 → { ok: true }
//   GET  /status/:container     → versjonen som kjører, den nyeste i registeret, og siste oppdatering (?sjekk=1 sjekker nå)
//   POST /oppdater/:container   → henter og bytter ut containeren (svarer 202 med en gang)
//   GET  /logg/:container       → loggen fra siste oppdatering (tekst)
//
// :container kan være «meg»: containeren som spør (funnet ut fra IP-adressen).
// Hvem får gjøre hva: se README.md («Sikkerhet»).
import http from 'node:http';
import { timingSafeEqual, createHash } from 'node:crypto';
import { DockerFeil } from './docker.js';

const lik = (a, b) => {
  // Sammenlign hashene, så tiden ikke avslører noe om nøkkelen (heller ikke lengden).
  const h = (x) => createHash('sha256').update(String(x)).digest();
  return timingSafeEqual(h(a), h(b));
};
const ipAv = (req) => String(req.socket.remoteAddress ?? '').replace(/^::ffff:/, '');

/**
 * @param {object} o
 * @param {import('./docker.js').Docker} o.docker
 * @param {import('./oppdater.js').Oppdaterer} o.oppdaterer
 * @param {string} [o.nokkel] SKJOLD_OPPDATERER_NOKKEL: lar den som har nøkkelen oppdatere alle Skjold-containere
 */
export function lagServer({ docker, oppdaterer, nokkel = '' }) {
  /** Containeren som har denne IP-adressen (på et av nettverkene Docker kjenner), eller null. */
  const kallerAv = async (ip) => {
    if (!ip) return null;
    for (const c of await docker.liste()) {
      for (const n of Object.values(c.NetworkSettings?.Networks ?? {})) {
        if (n.IPAddress === ip || n.GlobalIPv6Address === ip) return c;
      }
    }
    return null;
  };

  /** Finn målet og sjekk at den som spør får lov. Gir tilbake id-en til målet. */
  const maalFor = async (req, param) => {
    const auth = String(req.headers.authorization ?? '');
    const harNokkel = Boolean(nokkel) && auth.startsWith('Bearer ') && lik(auth.slice(7).trim(), nokkel);
    if (nokkel && auth && !harNokkel) throw new DockerFeil(401, 'Feil nøkkel');
    const kaller = await kallerAv(ipAv(req));
    if (param === 'meg') {
      if (!kaller) throw new DockerFeil(403, 'Vet ikke hvilken container du er. Spør fra en container på samme Docker-nettverk, eller bruk navnet og nøkkelen.');
      return kaller.Id;
    }
    const maal = await docker.inspiser(param);
    if (!maal) throw new DockerFeil(404, `Fant ingen container som heter ${param}`);
    if (harNokkel) return maal.Id;
    if (kaller && kaller.Id === maal.Id) return maal.Id;
    throw new DockerFeil(403, 'En container får bare oppdatere seg selv (eller bruk nøkkelen)');
  };

  const send = (res, status, data) => {
    const tekst = typeof data === 'string';
    res.writeHead(status, { 'content-type': tekst ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(tekst ? data : JSON.stringify(data));
  };

  return http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url ?? '/', 'http://oppdaterer');
      const m = u.pathname.match(/^\/(status|oppdater|logg)\/([A-Za-z0-9][A-Za-z0-9_.-]*)$/);
      if (req.method === 'GET' && u.pathname === '/helse') return send(res, 200, { ok: true });
      if (!m) return send(res, 404, { feil: 'Finnes ikke' });
      const [, hva, param] = m;
      const id = await maalFor(req, param);
      if (hva === 'status' && req.method === 'GET') {
        return send(res, 200, await oppdaterer.status(id, { tving: u.searchParams.get('sjekk') === '1' }));
      }
      if (hva === 'oppdater' && req.method === 'POST') {
        const { navn } = await oppdaterer.start(id);
        return send(res, 202, { ok: true, container: navn, jobb: oppdaterer.jobber.get(navn) });
      }
      if (hva === 'logg' && req.method === 'GET') {
        const info = await oppdaterer.godkjenn(id);
        return send(res, 200, oppdaterer.logg(String(info.Name).replace(/^\//, '')));
      }
      return send(res, 405, { feil: 'Metoden er ikke støttet her' });
    } catch (e) {
      const status = e instanceof DockerFeil && e.status >= 400 && e.status < 600 ? e.status : 500;
      if (status >= 500) console.error(e);
      send(res, status, { feil: e.message });
    }
  });
}
