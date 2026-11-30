import { buildApp, VERSION } from './app.js';
import { loadConfig } from './config.js';
import { medVakt, vakt, vaktFraMiljø } from './reserve.js';

// En feil i en bakgrunnsjobb skal aldri ta ned hele serveren.
process.on('unhandledRejection', (reason) => {
  console.error('Uhåndtert feil (serveren fortsetter):', reason);
});

const config = loadConfig();
// Reserve på hytta: spør vakten (Skjold Backup) om tjenesten får lede her, før den starter. Se reserve.ts.
const vaktCfg = vaktFraMiljø(process.env, 'drive');
const app = await medVakt(vaktCfg, config.port, config.host, 'Skjold Drive', async () => {
  const a = await buildApp({ config, logger: true });
  await a.f.listen({ port: config.port, host: config.host });
  return a;
}, { log: (m) => console.log(m) });
if (vaktCfg) {
  vakt(vaktCfg, async (leder) => {
    app.ctx.log.warn(`Reserve: ${leder === 'ingen' ? 'lederen byttes' : `${leder} leder nå`}. Skjold Drive stopper her (Docker starter den igjen, og den venter på vakten).`);
    await app.close().catch(() => undefined);
    process.exit(0);
  });
}
app.ctx.log.info(`Skjold Drive ${VERSION} kjører på port ${config.port} (filer i ${config.filesDir}, data i ${config.dataDir})`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await app.close();
    process.exit(0);
  });
}
