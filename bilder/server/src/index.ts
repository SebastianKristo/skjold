import { buildApp, VERSION } from './app.js';
import { loadConfig } from './config.js';

// En feil i en bakgrunnsjobb skal aldri ta ned hele serveren.
process.on('unhandledRejection', (reason) => {
  console.error('Uhåndtert feil (serveren fortsetter):', reason);
});

const config = loadConfig();
if (!config.databaseUrl) {
  console.warn('DATABASE_URL er ikke satt. Bruker en midlertidig database i minnet (alt forsvinner ved omstart).');
}
const app = await buildApp({ config, logger: true });
await app.f.listen({ port: config.port, host: config.host });
app.ctx.log.info(`Skjold Bilder ${VERSION} kjører på port ${config.port}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await app.close();
    process.exit(0);
  });
}
