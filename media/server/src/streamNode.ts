import {installEncoder} from './services/encode.js';
import Fastify from 'fastify';
import { createReadStream } from 'node:fs';
import { openTicket } from './services/streamTicket.js';
const app = Fastify({ logger: false, routerOptions: { maxParamLength: 8192 } });
installEncoder(app);
app.get<{ Params: { ticket: string } }>('/media/:ticket', async (req, reply) => {
  let info;
  try {
    info = openTicket(req.params.ticket);
    if (info.type==='job') return reply.code(404).send();
  } catch {
    return reply.code(404).send();
  }
  const { size, type, file } = info;
  reply.type(type).header('Cache-Control', 'private, no-store').header('Accept-Ranges', 'bytes');
  let start = 0,
    end = size - 1;
  if (req.headers.range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    const invalid = () =>
      reply
        .code(416)
        .header('Content-Range', 'bytes */' + size)
        .send();
    if (!m || (!m[1] && !m[2])) return invalid();
    start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    if (m[1] && m[2]) end = Math.min(end, Number(m[2]));
    if (start > end || start >= size) return invalid();
    reply.code(206).header('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  reply.header('Content-Length', end - start + 1);
  if (req.method === 'HEAD' || !size) return reply.send();
  return reply.send(createReadStream(file, { start, end }));
});
await app.listen({ host: process.env.HOST ?? '127.0.0.1', port: Number(process.env.PORT ?? 7980) });
