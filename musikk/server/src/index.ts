import { buildApp, VERSION } from './app.js';
import { loadConfig } from './config.js';
import type { SourceConfig, SourceKind } from './types.js';

// En kilde som feiler skal aldri ta ned hele serveren: logg feilen og fortsett.
process.on('unhandledRejection', (reason) => {
  console.error('Uhåndtert feil (serveren fortsetter):', reason);
});

const config = loadConfig();
const { app, db, library } = await buildApp({ config, lyricsSchedule: true });

// Første oppstart: kilder kan settes opp via miljøvariabler (de kan senere endres i appen).
seedFromEnv('navidrome', process.env.NAVIDROME_URL, { username: process.env.NAVIDROME_USER, password: process.env.NAVIDROME_PASSWORD });
seedFromEnv('jellyfin', process.env.JELLYFIN_URL, { username: process.env.JELLYFIN_USER, password: process.env.JELLYFIN_PASSWORD, token: process.env.JELLYFIN_API_KEY });
seedFromEnv('plex', process.env.PLEX_URL, { token: process.env.PLEX_TOKEN, username: process.env.PLEX_LIBRARY });
library.reload();

function seedFromEnv(kind: SourceKind, url: string | undefined, extra: Partial<SourceConfig>) {
  if (!url || db.getSource(kind)) return;
  db.upsertSource({
    id: kind, kind, name: kind[0].toUpperCase() + kind.slice(1), url: url.replace(/\/+$/, ''),
    username: extra.username || undefined, password: extra.password || undefined, token: extra.token || undefined,
    enabled: true, priority: kind === 'navidrome' ? 30 : kind === 'jellyfin' ? 20 : 10,
  });
  app.log.info(`La til ${kind} fra miljøvariabler`);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await app.close();
    db.sql.close();
    process.exit(0);
  });
}

await app.listen({ port: config.port, host: config.host });
app.log.info(`Skjold Klang Server ${VERSION} kjører på port ${config.port}`);
