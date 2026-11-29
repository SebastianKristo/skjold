import { buildApp, VERSION } from './app.js';
import { loadConfig } from './config.js';
import type { SourceConfig, SourceKind } from './types.js';
import { loadClusterConfig } from './cluster/config.js';
import { ClusterAgent } from './cluster/agent.js';

// En kilde som feiler skal aldri ta ned hele serveren: logg feilen og fortsett.
process.on('unhandledRejection', (reason) => {
  console.error('Uhåndtert feil (serveren fortsetter):', reason);
});

const config = loadConfig();
const cluster = loadClusterConfig();

// Kilder fra miljøvariabler (Navidrome, Jellyfin, Plex på dette stedet).
function envSources(): SourceConfig[] {
  const out: SourceConfig[] = [];
  const add = (kind: SourceKind, url: string | undefined, extra: Partial<SourceConfig>) => {
    if (!url) return;
    out.push({
      id: kind, kind, name: kind[0].toUpperCase() + kind.slice(1), url: url.replace(/\/+$/, ''),
      username: extra.username || undefined, password: extra.password || undefined, token: extra.token || undefined,
      enabled: true, priority: kind === 'navidrome' ? 30 : kind === 'jellyfin' ? 20 : 10,
    });
  };
  add('navidrome', process.env.NAVIDROME_URL, { username: process.env.NAVIDROME_USER, password: process.env.NAVIDROME_PASSWORD });
  add('jellyfin', process.env.JELLYFIN_URL, { username: process.env.JELLYFIN_USER, password: process.env.JELLYFIN_PASSWORD, token: process.env.JELLYFIN_API_KEY });
  add('plex', process.env.PLEX_URL, { token: process.env.PLEX_TOKEN, username: process.env.PLEX_LIBRARY });
  return out;
}

/** Start selve Skjold Musikk-serveren (alene, eller som leder i klyngen). */
async function startServer(agent?: ClusterAgent) {
  const built = await buildApp({ config, lyricsSchedule: true, cluster: agent });
  const { app, db, library } = built;
  // Første oppstart: kilder kan settes opp via miljøvariabler (de kan senere endres i appen).
  for (const s of envSources()) if (!db.getSource(s.kind)) { db.upsertSource(s); app.log.info(`La til ${s.kind} fra miljøvariabler`); }
  library.reload();
  await app.listen({ port: config.port, host: config.host });
  app.log.info(`Skjold Klang Server ${VERSION} kjører på port ${config.port}${agent ? ` (leder i klyngen, ${cluster!.node})` : ''}`);
  // Skjold Cloud: kobler til med SKJOLD_CLOUD_KEY, starter tunnelen og oppdaterer adressene. Venter ikke på svar.
  void built.cloud.start().catch((e) => app.log.error(`Skjold Cloud: ${(e as Error).message}`));
  return built;
}

if (!cluster) {
  const { app, db } = await startServer();
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, async () => {
      await app.close();
      db.sql.close();
      process.exit(0);
    });
  }
} else {
  // Reserve-servere: alle steder starter som reserve og blir enige om hvem som leder.
  const agent: ClusterAgent = new ClusterAgent(cluster, {
    dataDir: config.dataDir,
    mainPort: config.port,
    mainHost: config.host,
    envSources: envSources(),
    log: (m) => console.log(m),
    exit: () => setTimeout(() => process.exit(0), 200),
    startLeader: async () => {
      const { app, db } = await startServer(agent);
      return { db, close: async () => { app.server.closeAllConnections(); await app.close(); } };
    },
  });
  await agent.start();
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, async () => {
      await agent.stop();
      process.exit(0);
    });
  }
}
