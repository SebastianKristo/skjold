// Bare på en egen lokal socket i en skjermet mappe delt med Skjoldlab.
// Ingen mål, images eller Docker-parametere fra klienten utenom appens faste id.
import http from 'node:http';
import { chmodSync, lstatSync, unlinkSync } from 'node:fs';
import { PREFIKS } from './oppdater.js';

const apper = new Set('backup bilder bilder-ml drive glimt huske kontor media musikk notat notat-api skriv stack torden'.split(' '));
const eldre = new Map([['skriv', 'kobling-server'], ['notat', 'skjold-notat-web'], ['notat-api', 'skjold-notat-api']]);

export function labServer(oppdaterer) {
  return http.createServer(async (req, res) => {
    const svar = (kode, data) => {
      res.writeHead(kode, { 'content-type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    const app = req.url.slice(1);
    if (!apper.has(app)) return svar(404, { error: 'Ukjent tjeneste' });
    const navn = 'skjold-' + app;
    const jobb = () => {
      const j = oppdaterer.jobber.get(navn);
      return j ? { steg: j.tilstand, ferdig: j.ferdig, startet: j.startet, samme: !!j.melding, feil: !!j.feil } : null;
    };
    try {
      if (req.method === 'GET' && oppdaterer.opptatt === navn) return svar(200, { jobb: jobb(), opptatt: true });
      const info = await oppdaterer.godkjenn(navn);
      const ref = info.Config.Image;
      const gammel = eldre.has(app) && ref === 'ghcr.io/sebastiankristo/' + eldre.get(app) + ':latest';
      if (info.Name !== '/' + navn || !info.State?.Running || (!gammel && ref !== PREFIKS + app + ':latest')) {
        return svar(409, { error: 'Kontroller navn, kjørestatus og versjonskanal på serveren.' });
      }
      if (req.method === 'GET') return svar(200, { jobb: jobb(), opptatt: !!oppdaterer.opptatt, gammel, versjon: info.Image.replace(/^sha256:/, '').slice(0, 12) });
      if (req.method !== 'POST') return svar(405, {});
      await oppdaterer.start(info.Id);
      return svar(202, { jobb: jobb(), opptatt: true });
    } catch (e) {
      console.warn('Skjoldlab', navn, e.message);
      return svar(e.status === 404 ? 404 : 409, { error: e.status === 404 ? 'Serveren finnes ikke her.' : 'Kunne ikke starte. Sjekk at Docker-proxyen svarer og at ingen annen oppdatering kjører.' });
    }
  });
}

export function lyttTilLab(oppdaterer) {
  const sti = '/lab/oppdater.sock';
  const server = labServer(oppdaterer);
  function start() {
    try {
      const fil = lstatSync(sti, { throwIfNoEntry: false });
      if (fil?.isSocket()) unlinkSync(sti);
      server.listen(sti);
    } catch (e) { feil(e); }
  }
  function feil(e) {
    console.error('Kunne ikke åpne socket til Lab', e.code);
    setTimeout(start, 15000).unref();
  }
  server.on('error', feil);
  server.on('listening', () => {
    // Mappen er 0770 og bare montert i Lab og oppdatereren. Lab har en annen uid.
    chmodSync(sti, 0o660);
    console.log('Klar for forespørsler fra Skjoldlab');
  });
  start();
}
