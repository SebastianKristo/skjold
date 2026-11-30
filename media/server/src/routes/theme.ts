// Temamusikk for den innebygde motoren (docs/API.md «Temamusikk»). Jellyfin-motoren tar de samme rutene i
// engine/jellyfin/theme.ts. Barnefilteret (profiles/hooks.ts) stopper elementer over profilens aldersgrense.
import fs from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { getItem } from '../items.js';
import { notFound } from '../util/misc.js';
import { NO_THEME, builtinTheme, clearThemeCache, mimeForTheme, themeAudioUrl, themeMusicEnabled, type ThemeInfo } from '../theme.js';
import { sendFileRange } from './playback.js';

export default async function themeRoutes(app: FastifyInstance) {
  app.get<{ Params: { id: string } }>('/api/items/:id/theme', async (req, reply): Promise<ThemeInfo> => {
    const item = getItem(req.params.id);
    if (!item) throw notFound();
    reply.header('Cache-Control', 'private, max-age=60');
    if (!themeMusicEnabled()) return NO_THEME;
    const t = await builtinTheme(item);
    if (!t) return NO_THEME;
    return { available: true, url: themeAudioUrl(t.ownerId, t.tag), title: t.title, ownerId: t.ownerId };
  });

  app.get<{ Params: { id: string } }>('/api/items/:id/theme/audio', async (req, reply) => {
    const item = getItem(req.params.id);
    if (!item || !themeMusicEnabled()) throw notFound();
    const t = await builtinTheme(item);
    if (!t) throw notFound('Ingen temamusikk');
    if (!fs.existsSync(t.file)) {
      clearThemeCache();
      throw notFound('Ingen temamusikk');
    }
    const etag = `"t-${t.tag}"`;
    reply.header('Cache-Control', 'private, max-age=86400');
    reply.header('ETag', etag);
    if (req.headers['if-none-match'] === etag) return reply.code(304).send();
    return sendFileRange(req, reply, t.file, mimeForTheme(t.file));
  });
}
