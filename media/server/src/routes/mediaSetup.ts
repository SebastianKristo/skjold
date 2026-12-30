import type { FastifyInstance, FastifyRequest } from 'fastify';
import { requireAdmin } from '../auth.js';
import { get, run } from '../db.js';
import { badRequest } from '../util/misc.js';

const steps = ['server', 'biblioteker', 'avspilling', 'metadata', 'funksjoner', 'tilgang', 'ferdig', 'fullfort'];
const key = 'mediaSetupStep';
const admin = { preHandler: async (req: FastifyRequest) => requireAdmin(req) };

/** Gjelder serveren. Eldre frittstående installasjoner uten markør får ikke ny veiviser. */
export async function mediaSetup(app: FastifyInstance) {
  const studio = process.env.STUDIO_PRIVATE === '1';
  if (!studio && !get('SELECT id FROM users LIMIT 1')) {
    run('INSERT OR IGNORE INTO settings(key,value) VALUES (?,?)', key, 'server');
  }
  app.get('/api/admin/setup', admin, async (_req, reply) => {
    reply.header('Cache-Control', 'no-store');
    const stored = get<{ value: string }>('SELECT value FROM settings WHERE key=?', key)?.value;
    // For OS uten markør avgjør den aktive motorens bibliotekliste om oppsettet mangler.
    return { studio, step: stored ?? (studio ? 'sjekk' : 'fullfort') };
  });
  app.put<{ Body: { step: string } }>('/api/admin/setup', admin, async (req) => {
    const step = req.body?.step;
    if (!steps.includes(step)) throw badRequest('Ukjent steg i oppsettet');
    // Åpning fra Innstillinger eller en gammel fane skal aldri gjenåpne et fullført oppsett.
    run(
      "INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE settings.value != 'fullfort'",
      key,
      step,
    );
    return { ok: true };
  });
}
