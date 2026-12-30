import { buildApp, VERSION } from './app.js';
import { loadConfig, oppsettVarsler } from './config.js';
import { medVakt, vakt, vaktFraMiljø } from './reserve.js';

// En feil i en bakgrunnsjobb skal aldri ta ned hele serveren.
process.on('unhandledRejection', (reason) => {
  console.error('Uhåndtert feil (serveren fortsetter):', reason);
});

const config = loadConfig();
if (!config.databaseUrl) {
  console.warn('DATABASE_URL er ikke satt. Bruker en midlertidig database i minnet (alt forsvinner ved omstart).');
}
// Reserve på hytta: spør vakten (Skjold Backup) om tjenesten får lede her, før den starter. Se reserve.ts.
const vaktCfg = vaktFraMiljø(process.env, 'bilder');
const app = await medVakt(vaktCfg, config.port, config.host, 'Skjold Bilder', async () => {
  const a = await buildApp({ config, logger: true });
  await a.f.listen({ port: config.port, host: config.host });
  return a;
}, { log: (m) => console.log(m) });
if (vaktCfg) {
  vakt(vaktCfg, async (leder) => {
    app.ctx.log.warn(`Reserve: ${leder === 'ingen' ? 'lederen byttes' : `${leder} leder nå`}. Skjold Bilder stopper her (Docker starter den igjen, og den venter på vakten).`);
    await app.close().catch(() => undefined);
    process.exit(0);
  });
}
for (const v of oppsettVarsler()) app.ctx.log.warn(v);
app.ctx.log.info(`Skjold Bilder ${VERSION} kjører på port ${config.port}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await app.close();
    process.exit(0);
  });
}
