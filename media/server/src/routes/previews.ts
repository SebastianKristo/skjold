import type { FastifyInstance } from 'fastify';
import { config } from '../config.js';
import { get } from '../db.js';
import { run } from '../library/probe.js';
import { engineActive } from '../engine/state.js';
import { playableForUser } from '../party/access.js';
import { notFound, HttpError } from '../util/misc.js';
import path from 'node:path';
import fs from 'node:fs';

// Et kort lydløst klipp uten avspillingsøkt eller historikk.
export function previews(app: FastifyInstance) {
  const busy = new Set<string>();
  app.get<{ Params: { id: string } }>('/api/items/:id/preview.mp4', async (req, reply) => {
    const id = req.params.id,
      uid = req.user.id;
    const item = await playableForUser(req.user, id);
    if (!item) throw notFound();
    const file = engineActive()
      ? (await (await import('../engine/jellyfin/items.js')).getDto(uid, id)).MediaSources?.[0]?.Path
      : get<{ path: string }>('SELECT path FROM media_sources WHERE item_id=? ORDER BY size DESC LIMIT 1', id)?.path;
    if (typeof file !== 'string' || !path.isAbsolute(file) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile())
      throw notFound();
    if (busy.has(uid) || busy.size >= 2) throw new HttpError(429, 'Forhåndsvisning er opptatt');
    busy.add(uid);
    try {
      const start = Math.min(36, (item.runtime ?? 0) * 0.05);
      const { stdout, code } = await run(
        config.ffmpeg,
        [
          '-nostdin',
          '-v',
          'error',
          '-ss',
          String(start),
          '-protocol_whitelist',
          'file',
          '-i',
          file,
          '-map',
          '0:V:0',
          '-an',
          '-sn',
          '-t',
          '12',
          '-vf',
          'fps=20,scale=854:-2',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-threads',
          '2',
          '-pix_fmt',
          'yuv420p',
          '-b:v',
          '1200k',
          '-movflags',
          'frag_keyframe+empty_moov',
          '-f',
          'mp4',
          'pipe:1',
        ],
        { timeoutMs: 18000, maxBuffer: 6000000 },
      );
      if (code !== 0 || stdout.length < 1000) throw notFound();
      return reply.header('Cache-Control', 'private, no-store').type('video/mp4').send(stdout);
    } finally {
      busy.delete(uid);
    }
  });
}
