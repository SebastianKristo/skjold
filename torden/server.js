// Skjold Torden – været for stedene dine, med data fra MET Norway. Start: node server.js
//
// Miljøvariabler (alle valgfrie):
//   PORT                   porten (standard 8282)
//   DATA_DIR               databasen torden.db (standard ./data, /data i Docker)
//   FROST_CLIENT_ID        klient-ID fra frost.met.no. Slår på observasjoner fra nærmeste målestasjon. Tom: skjult.
//   STORMGEO_URL           adressen fra StormGeo (bare med avtale). Sammen med STORMGEO_NOKKEL slår den på Storm i sammenligningen.
//   STORMGEO_NOKKEL        nøkkelen fra StormGeo (Bearer)
//   TORDEN_OLLAMA_URL     valgfri Ollama-adresse på eget nett (uten sti).
//   TORDEN_OLLAMA_MODELL  installert Ollama-modell. Begge må settes for KI-sammendrag.
//   TORDEN_DATA            «falsk»: fiktive data uten nettkall (demo, tester og skjermbilder)
//   TORDEN_KARTFLISER      egne kartfliser, f.eks. https://fliser.eksempel.no/{z}/{x}/{y}.png (standard OpenStreetMap)
//   TORDEN_USER_AGENT      User-Agent mot kildene (standard «SkjoldTorden/<versjon> (+https://github.com/SebastianKristo/skjold)»)
//   SKJOLD_CLOUD_KEY       koblingsnøkkel fra Skjold Cloud: «Logg inn med Skjold», appvelgeren og Skjold-adressen.
//                          Valgfri: uten den kobler «Sett opp med Skjold» i nettleseren serveren til med kode.
//   SKJOLD_LOCAL_URL       adressen på hjemmenettet, f.eks. http://192.168.1.20:8282
//   SKJOLD_CLOUD_HJERTESLAG_MS  hvor ofte Torden melder seg til statussiden i Skjold Cloud (standard 180000, tre minutter)
'use strict';
process.removeAllListeners('warning');
process.on('warning', w => { if (w.name !== 'ExperimentalWarning') console.warn(w) });

const fs = require('fs');
const path = require('path');
const { lagApp } = require('./src/app');
const { createCloud, createTunnel } = require('./src/cloud');
const { lagSkjoldLogin } = require('./src/skjold-login');
const { lagAppvelger } = require('./src/appvelger');
const CS = require('./src/skjold-cloud-status');

const PORT = +process.env.PORT || 8282;
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
let VERSJON = '';
try { VERSJON = fs.readFileSync(path.join(__dirname, 'VERSION'), 'utf8').trim().slice(0, 12) } catch (e) { VERSJON = require('./package.json').version }
const log = m => console.log(new Date().toISOString().slice(0, 19).replace('T', ' ') + ' ' + m);
fs.mkdirSync(DATA, { recursive: true });
if (!process.env.TORDEN_USER_AGENT) process.env.TORDEN_USER_AGENT = `SkjoldTorden/${require('./package.json').version} (+https://github.com/SebastianKristo/skjold)`;

const cloudLog = m => log('[Skjold Cloud] ' + m);
const cloud = createCloud({ dataDir: DATA, tunnel: createTunnel({ log: cloudLog }), version: VERSJON, port: PORT, log: cloudLog,
  retryMs: +process.env.SKJOLD_CLOUD_RETRY_MS || 30000, hjerteslagMs: +process.env.SKJOLD_CLOUD_HJERTESLAG_MS || 3 * 60000 });
const appvelger = lagAppvelger({ her: 'torden', cloudUrl: () => { const s = cloud.status(); return s.connected ? s.cloudUrl : null }, naboer: () => cloud.naboer('') });

// Varslingssenteret i Skjold Cloud: disken er nesten full, og mange feil passord (innloggingen sperres).
const varsler = CS.lagVarsler({ send: v => cloud.varsel(v), tjeneste: 'Skjold Torden', log: cloudLog });
const hendelse = (type, d = {}) => {
  if (type === 'innlogging-sperret') varsler.varsle({ nivå: 'advarsel', nøkkel: 'sperret:' + d.ip, tittel: 'Mange feil passord i Skjold Torden',
    tekst: 'Ti feil forsøk på kort tid' + (d.tunnel ? ' via Skjold-adressen' : ' på hjemmenettet') + '. Innloggingen fra ' + (d.ip || 'denne adressen') + ' er sperret i ti minutter.', lenke: cloud.lenke('/') });
};
const app = lagApp({ dataDir: DATA, versjon: VERSJON, cloud, appvelger, log, hendelse });
app.koble({ skjoldLogin: lagSkjoldLogin({ store: app.store, cloud, startØkt: app.startØkt, erTunnel: app.erTunnel, log }),
  utlogging: CS.lagUtlogging({ issuer: () => (cloud.oidc() || {}).issuer || '', klient: () => (cloud.oidc() || {}).client_id || '',
    avslutt: a => app.store.okter.slettSkjold(a), log: cloudLog }) });

// Hjerteslaget til statussiden: diskplassen, ingen oppdatering herfra (Torden oppdateres med Docker-imaget) og adressene.
cloud.koble({ felt: async ({ offentlig, lokal }) => {
  const disk = CS.diskHelse([{ navn: 'data', sti: DATA }]);
  for (const d of CS.fulleDisker(disk, 90)) varsler.varsle({ nivå: d.prosent >= 97 ? 'kritisk' : 'advarsel', nøkkel: 'disk:' + d.navn + ':' + (d.prosent >= 97 ? 'k' : 'a'),
    tittel: 'Disken til Skjold Torden er nesten full', tekst: d.prosent + ' % brukt. Gi disken mer plass.', lenke: cloud.lenke('/') });
  return { helse: { disk }, oppdatering: { kan_oppdatere: false, kan_rulle_tilbake: false }, ...(cloud.oidc() ? { oidc: CS.oidcFelt({ offentlig, lokal }) } : {}) };
} });

const server = app.server();
server.headersTimeout = 60000;
server.listen(PORT, () => {
  log(`Skjold Torden ${VERSJON} på port ${PORT}.${app.falsk ? ' Fiktive data (TORDEN_DATA=falsk).' : ''} Observasjoner: ${app.kilder.frostAktiv() ? 'på' : 'av (FROST_CLIENT_ID)'}. Storm: ${app.kilder.storm.aktiv() ? 'på' : 'av (krever avtale med StormGeo)'}.`);
  cloud.start().catch(e => cloudLog(e.message));
});
const stopp = () => { log('Stopper.'); varsler.stopp(); cloud.stop(); server.close(); app.stopp(); setTimeout(() => process.exit(0), 500).unref() };
process.on('SIGTERM', stopp);
process.on('SIGINT', stopp);
