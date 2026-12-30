import type { FastifyInstance } from 'fastify';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { engineActive } from '../engine/state.js';
import { sources } from '../items.js';
import { badRequest, notFound, forbidden, HttpError } from '../util/misc.js';

export function discPath(file: string) {
  if (!file || !path.isAbsolute(file)) return;
  const st = fs.statSync(file, { throwIfNoEntry: false });
  if (st?.isFile() && /\.iso$/i.test(file)) return file;
  if (st?.isFile() && /\/VIDEO_TS\/VIDEO_TS\.IFO$/i.test(file)) return path.dirname(path.dirname(file));
  if (st?.isDirectory()) {
    const root = path.basename(file).toUpperCase() === 'VIDEO_TS' ? path.dirname(file) : file;
    if (fs.statSync(path.join(root, 'VIDEO_TS', 'VIDEO_TS.IFO'), { throwIfNoEntry: false })?.isFile()) return root;
  }
}
export function dvdRoutes(app: FastifyInstance) {
  const active = new Map<string, { uid: string; child: ChildProcessWithoutNullStreams }>();
  app.post<{ Params: { id: string }; Body: { session: string; sourceId: string } }>(
    '/api/items/:id/dvd',
    { compress: false },
    async (req, reply) => {
      const id = req.params.id,
        uid = req.user.id;
      // DVD titles can include unrestricted extras that have no individual age rating.
      if (req.user.isKid) throw forbidden('DVD-menyer krever en voksenprofil');
      const session = req.body?.session;
      if (typeof session !== 'string' || !/^[a-zA-Z0-9-]{24,64}$/.test(session) || typeof req.body?.sourceId !== 'string')
        throw badRequest('Ugyldig DVD-økt');
      const sid = req.body.sourceId;
      const file = engineActive()
        ? (await (await import('../engine/jellyfin/items.js')).playableDto(uid, id)).MediaSources?.find(
            (s: { Id: string }) => s.Id === sid
          )?.Path
        : sources(id).find((s) => s.id === sid)?.path;
      const disc = discPath(file);
      if (!disc) throw notFound('Fant ingen lokal DVD-Video');
      if (active.has(session) || active.size >= 4 || Array.from(active.values()).filter((v) => v.uid === uid).length >= 2)
        throw new HttpError(429, 'For mange DVD-økter');
      const child = spawn(
        process.env.SKJOLD_PYTHON || 'python3',
        [fileURLToPath(new URL('../../helpers/dvd.py', import.meta.url)), disc],
        { timeout: 14400000 }
      );
      active.set(session, { uid, child });
      const stop = () => {
        if (active.get(session)?.child === child) {
          active.delete(session);
          child.kill('SIGKILL');
        }
      };
      child.stderr.resume();
      child.stdin.on('error', () => stop());
      child.once('error', stop);
      child.once('close', stop);
      reply.raw.once('close', stop);
      return reply
        .header('X-Accel-Buffering', 'no')
        .header('Cache-Control', 'no-store, no-transform')
        .type('application/octet-stream')
        .send(child.stdout);
    }
  );
  app.post<{ Params: { session: string }; Body: { action: string; x?: number; y?: number } }>(
    '/api/dvd/:session/control',
    async (req) => {
      const s = active.get(req.params.session);
      if (!s || req.user.isKid || s.uid !== req.user.id) throw notFound();
      const { action, x, y } = req.body ?? {};
      if (
        ![
          'menu',
          'title',
          'root',
          'audio',
          'subtitles',
          'left',
          'right',
          'up',
          'down',
          'enter',
          'click',
          'pause',
          'play',
          'stop',
        ].includes(action) ||
        (action === 'click' && ![x, y].every((n) => typeof n === 'number' && n >= 0 && n <= 1))
      )
        throw badRequest('Ugyldig DVD-valg');
      if (action === 'stop') s.child.kill('SIGKILL');
      else if (s.child.stdin.writableLength < 4096) s.child.stdin.write(JSON.stringify({ action, x, y }) + '\n');
      return { ok: true };
    }
  );
  app.addHook('onClose', async () => {
    for (const s of active.values()) s.child.kill('SIGKILL');
  });
}
