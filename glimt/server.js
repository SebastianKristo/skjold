// Skjold Glimt – KI-chat mot din egen Ollama. Start: node server.js
//
// Miljøvariabler (alle valgfrie):
//   PORT                   porten (standard 8686)
//   DATA_DIR               databasen glimt.db (standard ./data, /data i Docker)
//   OLLAMA_URL             Ollama-adressen, f.eks. http://192.168.1.20:11434. Flere skilles med komma.
//                          Admin kan overstyre den under Innstillinger → Ollama.
//                          Anbefalt når Skjoldlab eier Ollama: Ollama-inngangen, f.eks. http://192.168.1.20:3000/api/ai/ollama
//   OLLAMA_NOKKEL          nøkkel til Ollama-adressen (Bearer), f.eks. tjenestenøkkelen skl_… fra Skjoldlab
//   OLLAMA_MODELL          standardmodellen (f.eks. llama3.2). Tom: den første modellen Ollama har.
//   GLIMT_TITTELMODELL     modellen som lager titler på samtalene (standard: samme som samtalen)
//   OLLAMA_KEEP_ALIVE      hvor lenge Ollama holder modellen i minnet (f.eks. 30m)
//   GLIMT_TJENESTENOKKEL   fast tjenestenøkkel for tjeneste-API-et (minst 16 tegn), i tillegg til nøklene laget i appen
//   SKJOLD_CLOUD_KEY       koblingsnøkkel fra Skjold Cloud: «Logg inn med Skjold», appvelgeren og Skjold-adressen
//   SKJOLD_LOCAL_URL       adressen på hjemmenettet, f.eks. http://192.168.1.20:8686
//   SKJOLD_CLOUD_HJERTESLAG_MS  hvor ofte Glimt melder seg til statussiden i Skjold Cloud (standard 180000, tre minutter)
'use strict';
process.removeAllListeners('warning');
process.on('warning', w => { if (w.name !== 'ExperimentalWarning') console.warn(w) });

const fs = require('fs');
const path = require('path');
const { lagApp } = require('./src/app');
const { createCloud, createTunnel } = require('./src/cloud');
const { lagSkjoldLogin } = require('./src/skjold-login');
const { lagAppvelger } = require('./src/appvelger');
const { lagSjekker } = require('./src/skjold-tjenestetoken');
const CS = require('./src/skjold-cloud-status');

const PORT = +process.env.PORT || 8686;
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
let VERSJON = '';
try { VERSJON = fs.readFileSync(path.join(__dirname, 'VERSION'), 'utf8').trim().slice(0, 12) } catch (e) { VERSJON = require('./package.json').version }
const log = m => console.log(new Date().toISOString().slice(0, 19).replace('T', ' ') + ' ' + m);
fs.mkdirSync(DATA, { recursive: true });

const cloudLog = m => log('[Skjold Cloud] ' + m);
const cloud = createCloud({ dataDir: DATA, tunnel: createTunnel({ log: cloudLog }), version: VERSJON, port: PORT, log: cloudLog,
  retryMs: +process.env.SKJOLD_CLOUD_RETRY_MS || 30000, hjerteslagMs: +process.env.SKJOLD_CLOUD_HJERTESLAG_MS || 3 * 60000 });
const appvelger = lagAppvelger({ her: 'glimt', cloudUrl: () => { const s = cloud.status(); return s.connected ? s.cloudUrl : null }, naboer: () => cloud.naboer('') });
const tjenestetoken = lagSjekker({ issuer: () => (cloud.connected() ? cloud.issuer() : ''), serverId: () => cloud.serverId(), konto: () => (cloud.account() || {}).sub || '' });

// Varslingssenteret i Skjold Cloud: Ollama svarer ikke, disken er nesten full, og mange feil passord (innloggingen sperres).
// Samlet og begrenset i skjold-cloud-status.js. Uten Skjold Cloud skjer ingenting.
const varsler = CS.lagVarsler({ send: v => cloud.varsel(v), tjeneste: 'Skjold Glimt', log: cloudLog });
const hendelse = (type, d = {}) => {
  if (type === 'innlogging-sperret') varsler.varsle({ nivå: 'advarsel', nøkkel: 'sperret:' + d.ip, tittel: 'Mange feil passord i Skjold Glimt',
    tekst: 'Ti feil forsøk på kort tid' + (d.tunnel ? ' via Skjold-adressen' : ' på hjemmenettet') + '. Innloggingen fra ' + (d.ip || 'denne adressen') + ' er sperret i ti minutter.', lenke: cloud.lenke('/') });
};
const app = lagApp({ dataDir: DATA, versjon: VERSJON, cloud, appvelger, tjenestetoken, log, hendelse });
app.koble({ skjoldLogin: lagSkjoldLogin({ store: app.store, cloud, startØkt: app.startØkt, erTunnel: app.erTunnel, log }),
  // Felles utlogging fra Skjold Cloud: sletter Skjold-øktene (sid fra id_token, eller alle for kontoen).
  utlogging: CS.lagUtlogging({ issuer: () => (cloud.oidc() || {}).issuer || '', klient: () => (cloud.oidc() || {}).client_id || '',
    avslutt: a => app.store.okter.slettSkjold(a), log: cloudLog }) });

// Hjerteslaget til statussiden: diskene (databasen), ingen oppdatering herfra (Glimt oppdateres med Docker-imaget) og
// adressene for felles utlogging og «Åpne» fra Mine tjenester. Sjekker også Ollama og diskene for varsler.
let ollamaBom = 0;
cloud.koble({ felt: async ({ offentlig, lokal }) => {
  const disk = CS.diskHelse([{ navn: 'data', sti: DATA }]);
  for (const d of CS.fulleDisker(disk, 90)) varsler.varsle({ nivå: d.prosent >= 97 ? 'kritisk' : 'advarsel', nøkkel: 'disk:' + d.navn + ':' + (d.prosent >= 97 ? 'k' : 'a'),
    tittel: 'Disken til Skjold Glimt er nesten full', tekst: d.prosent + ' % brukt. Slett gamle samtaler og vedlegg, eller gi disken mer plass.', lenke: cloud.lenke('/') });
  if (app.ollama.adresser().length) {
    const m = await app.ollama.modeller().catch(() => ({ servere: [] }));
    const nede = (m.servere || []).length && !(m.servere || []).some(x => x.ok);
    ollamaBom = nede ? ollamaBom + 1 : 0;
    if (!nede) varsler.glem('ollama-nede');
    // To hjerteslag på rad (seks minutter) før det varsles, så en kort omstart av Ollama ikke gir varsel.
    if (ollamaBom === 2) varsler.varsle({ nivå: 'advarsel', nøkkel: 'ollama-nede', tittel: 'Skjold Glimt får ikke kontakt med Ollama',
      tekst: 'Ingen av Ollama-adressene svarer, så chatten virker ikke. Sjekk at Ollama kjører.', lenke: cloud.lenke('/') });
  }
  return { helse: { disk }, oppdatering: { kan_oppdatere: false, kan_rulle_tilbake: false },
    ...(cloud.oidc() ? { oidc: CS.oidcFelt({ offentlig, lokal }) } : {}) };
} });

const server = app.server();
server.requestTimeout = 0;          // svarene kan strømme lenge
server.headersTimeout = 60000;
server.listen(PORT, () => {
  const urler = app.ollama.adresser();
  log(`Skjold Glimt ${VERSJON} på port ${PORT}. Ollama: ${urler.length ? urler.join(', ') : 'ikke satt (OLLAMA_URL)'}`);
  cloud.start().catch(e => cloudLog(e.message));
});
const stopp = () => { log('Stopper.'); varsler.stopp(); cloud.stop(); server.close(); app.stopp(); setTimeout(() => process.exit(0), 500).unref() };
process.on('SIGTERM', stopp);
process.on('SIGINT', stopp);
