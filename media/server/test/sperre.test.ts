// Innloggingssperre: felles regel (per IP + brukernavn, dobbel ventetid, logges) og ruten /api/auth/login.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-sperre-'));

let app: FastifyInstance;

before(async () => {
  const auth = await import('../src/auth.js');
  auth.createUser('kari', 'hemmelig1', false);
  const Fastify = (await import('fastify')).default;
  const { HttpError } = await import('../src/util/misc.js');
  const { default: authRoutes } = await import('../src/routes/auth.js');
  app = Fastify({ trustProxy: true });
  app.decorateRequest('user', null as any);
  app.setErrorHandler((err: any, _req, reply) => {
    reply.code(err instanceof HttpError ? err.statusCode : 500).send({ error: err.message });
  });
  await app.register(authRoutes);
  await app.ready();
});

const logg = (username: string, password: string, ip: string) =>
  app.inject({ method: 'POST', url: '/api/auth/login', payload: { username, password }, headers: { 'x-forwarded-for': ip } });

test('sperren: fem frie feil, så 1 s, 2 s, 4 s … opp til taket, og logges', async () => {
  const { Innloggingssperre } = await import('../src/util/sperre.js');
  const linjer: string[] = [];
  const s = new Innloggingssperre({ maksMs: 4000, logg: (m) => linjer.push(m) });
  for (let i = 0; i < 5; i++) assert.equal(s.feilet('1.2.3.4', 'kari', 0), 0);
  assert.equal(s.feilet('1.2.3.4', 'kari', 0), 1000);
  assert.equal(s.feilet('1.2.3.4', 'kari', 0), 2000);
  assert.equal(s.feilet('1.2.3.4', 'kari', 0), 4000);
  assert.equal(s.feilet('1.2.3.4', 'kari', 0), 4000);
  assert.equal(s.vent('9.9.9.9', 'kari', 0), 0);
  assert.ok(linjer[0]?.includes('kari'));
  s.lyktes('1.2.3.4', 'kari');
  assert.equal(s.vent('1.2.3.4', 'kari', 0), 0);
});

test('/api/auth/login: sperret etter mange feil (også riktig passord), men ikke fra en annen IP', async () => {
  for (let i = 0; i < 6; i++) assert.equal((await logg('kari', 'feil', '203.0.113.1')).statusCode, 401);
  assert.equal((await logg('kari', 'feil', '203.0.113.1')).statusCode, 429);
  assert.equal((await logg('kari', 'hemmelig1', '203.0.113.1')).statusCode, 429);
  assert.equal((await logg('kari', 'hemmelig1', '203.0.113.2')).statusCode, 200);
  // Ukjent bruker gir samme svar som feil passord.
  const u = await logg('finnes-ikke', 'x', '203.0.113.3');
  assert.equal(u.statusCode, 401);
  assert.equal(u.json().error, 'Feil brukernavn eller passord');
});
