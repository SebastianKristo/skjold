import type { FastifyInstance, FastifyRequest } from 'fastify';
import { requireAdmin } from '../auth.js';
import { badRequest } from '../util/misc.js';
import { options, saveOptions } from './options.js';
import { registerMail, lesEpostOppsett } from './mail.js';
import { generate } from './ai.js';
import { nodeUrls } from './streamTicket.js';
import { downloadStats } from './downloadPolicy.js';

export function installServices(app: FastifyInstance) {
  registerMail(app);
  const modelList = process.env.SKJOLD_MODEL_LIST_URL;
  async function listService(route: string) {
    if (!modelList) throw badRequest('Tjenesten for modellister er ikke konfigurert');
    try {
      const response = await fetch(modelList + route, { signal: AbortSignal.timeout(18000), redirect: 'error' });
      if (response.ok) return response;
    } catch {
      /* Ikke eksponer interne adresser */
    }
    throw badRequest('Fikk ikke hentet modellisten. Du kan skrive inn modellnavnet manuelt.');
  }
  app.get('/api/media-model-source', async (_req, reply) => {
    const response = await listService('/source');
    return reply
      .type('application/zip')
      .header('Content-Disposition', 'attachment; filename="modelliste.zip"')
      .send(Buffer.from(await response.arrayBuffer()));
  });
  const admin = { preHandler: async (req: FastifyRequest) => requireAdmin(req) };
  app.get('/api/admin/media-models', admin, async () => {
    return (await listService('/models')).json();
  });
  app.get('/api/admin/media-services', admin, async () => {
    const mail = lesEpostOppsett();
    return {
      config: options(),
      smtp: mail ? { from: mail.fra, host: mail.smtp.vert, port: mail.smtp.port } : null,
      nodes: nodeUrls(),
      aiReady: !!process.env.SKJOLD_MEDIA_AI_URL,
      stats: downloadStats(),
    };
  });
  app.put('/api/admin/media-services', { ...admin, bodyLimit: 1800000 }, async (req) => saveOptions(req.body));
  app.get('/api/media-style', async (_req, reply) => {
    reply.header('Cache-Control', 'no-store');
    const {
      accent,
      wordmark,
      mark,
      favicon,
      background,
      badges,
      badgeLeft,
      liveRecent,
      guideMinutes,
      ai,
      descriptions,
      translate,
      recaps,
    } = options();
    return {
      accent,
      wordmark,
      mark,
      favicon,
      background,
      badges,
      badgeLeft,
      liveRecent,
      guideMinutes,
      descriptions: ai && descriptions,
      translate: ai && translate,
      recaps: ai && recaps,
    };
  });
  app.post<{ Body: { task: string; text: string } }>('/api/media-ai', async (req) => {
    const task = req.body?.task,
      text = req.body?.text;
    if (task === 'test' || task === 'translate') requireAdmin(req);
    if (
      req.user.isKid ||
      !['descriptions', 'translate', 'test'].includes(task) ||
      typeof text !== 'string' ||
      !text ||
      text.length > 12000
    )
      throw badRequest('Sjekk tekst og funksjon');
    return { text: await generate(req.user.id, task as 'test' | 'descriptions' | 'translate', text) };
  });
  app.addHook('preHandler', async (req) => {
    if (
      (/^\/api\/downloads(?:\/|$)/.test(req.url.split('?')[0]!) ||
        (/^\/api\/stream\//.test(req.url) && (req.query as any)?.download)) &&
      req.method !== 'DELETE' &&
      !options().downloads
    )
      throw badRequest('Nedlastinger er slått av');
  });
}
