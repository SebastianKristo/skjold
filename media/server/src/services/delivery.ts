import type { FastifyRequest, FastifyReply } from 'fastify';
import { options } from './options.js';
import { nodeUrls, ticket } from './streamTicket.js';
let cursor = 0;
export async function delivery(
  req: FastifyRequest,
  reply: FastifyReply,
  file: string,
  type: string,
  size: number,
  local: () => unknown
) {
  const nodes = nodeUrls();
  if (!nodes.length || !options().nodes || req.method !== 'GET') return local();
  try {
    const url = nodes[cursor++ % nodes.length] + '/media/' + ticket(file, type, size);
    const probe = await fetch(url, { method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(1200) });
    if (probe.ok && probe.headers.get('content-length') === String(size)) {
      reply.header('Cache-Control', 'private, no-store').header('Referrer-Policy', 'no-referrer');
      return reply.redirect(url, 307);
    }
  } catch {
    /* Manglende felles fil eller utilgjengelig node: bruk originalen. */
  }
  return local();
}
