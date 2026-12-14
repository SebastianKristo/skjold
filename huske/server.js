// Skjold Huske – påminnelser og huskelister for deg og familien. Start: node server.js
//
// Miljøvariabler (alle valgfrie):
//   PORT                   porten (standard 8383)
//   DATA_DIR               databasen huske.db og koblingen til Skjold Cloud (standard ./data, /data i Docker)
//   PUBLIC_URL             offentlig adresse, f.eks. https://huske.eksempel.no. Uten den brukes Skjold-adressen
//                          (https://huske.skjold-lab.com) når den er på. Lenkene «Utsett» og «Ferdig» i Home Assistant bruker den.
//   HA_URL, HA_TOKEN       Home Assistant (varsler og synk av lister). Kan også settes i Innstillinger.
//   SKJOLD_CLOUD_KEY       koblingsnøkkel fra Skjold Cloud: «Logg inn med Skjold», appvelgeren og Skjold-adressen.
//                          Valgfri: uten den kobler «Sett opp med Skjold» i nettleseren serveren til med kode.
//   SKJOLD_LOCAL_URL       adressen på hjemmenettet, f.eks. http://192.168.1.20:8383
//   SKJOLD_CLOUD_HJERTESLAG_MS  hvor ofte Huske melder seg til statussiden i Skjold Cloud (standard 180000, tre minutter)
//   HUSKE_GOOGLE_CLIENT_ID, HUSKE_GOOGLE_CLIENT_SECRET  Google-klienten for Google Tasks (kan også settes i Innstillinger).
//                          Redirect-adressen er <PUBLIC_URL>/api/google/callback. Se docs/google-tasks.md.
//   MOCK_DATA=1            eksempeloppgaver første gang (demo og skjermbilder)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

process.removeAllListeners('warning');
process.on('warning', (w) => { if (w.name !== 'ExperimentalWarning') console.warn(w); });

const HER = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const PORT = +process.env.PORT || 8383;
const DATA = path.resolve(process.env.DATA_DIR || path.join(HER, 'data'));
process.env.DATA_DIR = DATA; // databasen åpnes når src/lab/db.js lastes
fs.mkdirSync(DATA, { recursive: true });
let VERSJON = '';
try { VERSJON = fs.readFileSync(path.join(HER, 'VERSION'), 'utf8').trim().slice(0, 12); } catch { VERSJON = require('./package.json').version; }
const log = (m) => console.log(new Date().toISOString().slice(0, 19).replace('T', ' ') + ' ' + m);

const { createCloud, createTunnel } = require('./src/skjold/cloud.cjs');
const { lagSkjoldLogin } = require('./src/skjold/skjold-login.cjs');
const { lagAppvelger } = require('./src/skjold/appvelger.cjs');
const CS = require('./src/skjold/skjold-cloud-status.cjs');
const { lagApp, appForesporsel } = await import('./src/app.js');
const { settSkjoldAdresse } = await import('./src/lab/system/server-urls.js');
const { startJobs, stopJobs } = await import('./src/lab/jobs/index.js');

const cloudLog = (m) => log('[Skjold Cloud] ' + m);
const cloud = createCloud({ dataDir: DATA, tunnel: createTunnel({ log: cloudLog }), version: VERSJON, port: PORT, log: cloudLog,
  retryMs: +process.env.SKJOLD_CLOUD_RETRY_MS || 30000, hjerteslagMs: +process.env.SKJOLD_CLOUD_HJERTESLAG_MS || 3 * 60000 });
settSkjoldAdresse(() => cloud.publicUrl());
const appvelger = lagAppvelger({ her: 'huske', cloudUrl: () => { const s = cloud.status(); return s.connected ? s.cloudUrl : null; }, naboer: () => cloud.naboer('') });

// Varslingssenteret i Skjold Cloud: disken er nesten full, og mange feil passord (innloggingen sperres).
const varsler = CS.lagVarsler({ send: (v) => cloud.varsel(v), tjeneste: 'Skjold Huske', log: cloudLog });
const hendelse = (type, d = {}) => {
  if (type === 'innlogging-sperret') varsler.varsle({ nivå: 'advarsel', nøkkel: 'sperret:' + d.ip, tittel: 'Mange feil passord i Skjold Huske',
    tekst: 'Ti feil forsøk på kort tid' + (d.tunnel ? ' via Skjold-adressen' : ' på hjemmenettet') + '. Innloggingen fra ' + (d.ip || 'denne adressen') + ' er sperret i ti minutter.', lenke: cloud.lenke('/') });
};
const app = lagApp({ versjon: VERSJON, cloud, appvelger, log: (m) => log('[Huske] ' + m), hendelse });
app.koble({
  skjoldLogin: lagSkjoldLogin({ store: app.store, cloud, startØkt: app.startØkt, erTunnel: app.erTunnel, log, appForesporsel, appKode: app.appKode }),
  utlogging: CS.lagUtlogging({ issuer: () => (cloud.oidc() || {}).issuer || '', klient: () => (cloud.oidc() || {}).client_id || '',
    avslutt: (a) => app.store.okter.slettSkjold(a), log: cloudLog }),
});

// Hjerteslaget til statussiden: diskplassen, ingen oppdatering herfra (Huske oppdateres med Docker-imaget) og adressene.
cloud.koble({ felt: async ({ offentlig, lokal }) => {
  const disk = CS.diskHelse([{ navn: 'data', sti: DATA }]);
  for (const d of CS.fulleDisker(disk, 90)) varsler.varsle({ nivå: d.prosent >= 97 ? 'kritisk' : 'advarsel', nøkkel: 'disk:' + d.navn + ':' + (d.prosent >= 97 ? 'k' : 'a'),
    tittel: 'Disken til Skjold Huske er nesten full', tekst: d.prosent + ' % brukt. Gi disken mer plass.', lenke: cloud.lenke('/') });
  return { helse: { disk }, oppdatering: { kan_oppdatere: false, kan_rulle_tilbake: false }, ...(cloud.oidc() ? { oidc: CS.oidcFelt({ offentlig, lokal }) } : {}) };
} });

const server = app.server();
server.headersTimeout = 60000;
server.listen(PORT, () => {
  log(`Skjold Huske ${VERSJON} på port ${PORT}.`);
  startJobs(); // påminnelsene (hvert minutt) og opprydding
  cloud.start().catch((e) => cloudLog(e.message));
});
const stopp = () => { log('Stopper.'); stopJobs(); varsler.stopp(); cloud.stop(); app.stopp(); server.close(); setTimeout(() => process.exit(0), 500).unref(); };
process.on('SIGTERM', stopp);
process.on('SIGINT', stopp);
