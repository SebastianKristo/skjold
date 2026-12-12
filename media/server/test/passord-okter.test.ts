// Nytt passord logger ut de andre enhetene (men ikke den som byttet).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-passord-'));

let app: FastifyInstance;

before(async () => {
  const auth = await import('../src/auth.js');
  auth.createUser('kari', 'hemmelig1', false);
  const Fastify = (await import('fastify')).default;
  const { HttpError } = await import('../src/util/misc.js');
  const { default: authRoutes } = await import('../src/routes/auth.js');
  app = Fastify({ trustProxy: true });
  app.decorateRequest('user', null as any);
  app.addHook('onRequest', async (req) => {
    if (req.url === '/api/auth/login') return;
    const u = auth.userFromToken(auth.tokenFromRequest(req));
    if (!u) throw new HttpError(401, 'Ikke innlogget');
    req.user = u;
  });
  app.setErrorHandler((err: any, _req, reply) => {
    reply.code(err instanceof HttpError ? err.statusCode : 500).send({ error: err.message });
  });
  await app.register(authRoutes);
  await app.ready();
});

const logg = async () => (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'kari', password: 'hemmelig1' } })).json().token as string;
const meg = (token: string) => app.inject({ url: '/api/me', headers: { authorization: `Bearer ${token}` } });

test('/api/me/password: de andre øktene logges ut', async () => {
  const telefon = await logg();
  const pc = await logg();
  assert.equal((await meg(telefon)).statusCode, 200);
  const feil = await app.inject({ method: 'POST', url: '/api/me/password', headers: { authorization: `Bearer ${pc}` }, payload: { currentPassword: 'feil', newPassword: 'nytt-passord' } });
  assert.equal(feil.statusCode, 401);
  assert.equal((await meg(telefon)).statusCode, 200);
  const ok = await app.inject({ method: 'POST', url: '/api/me/password', headers: { authorization: `Bearer ${pc}` }, payload: { currentPassword: 'hemmelig1', newPassword: 'nytt-passord' } });
  assert.equal(ok.statusCode, 200);
  assert.equal((await meg(pc)).statusCode, 200);
  assert.equal((await meg(telefon)).statusCode, 401);
});
