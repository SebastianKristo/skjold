// Adresser med %-koder for vanlige tegn skal ikke slippe forbi innloggingen (index.ts: rewriteUrl).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { normalizeUrl } from '../src/util/url.js';

test('normalizeUrl dekoder bare vanlige tegn i stien', () => {
  assert.equal(normalizeUrl('/%61pi/users?q=%61'), '/api/users?q=%61');
  assert.equal(normalizeUrl('/api/%69tems/x/playback'), '/api/items/x/playback');
  assert.equal(normalizeUrl('/api%2Fusers'), '/api%2Fusers');
  assert.equal(normalizeUrl('/api/items/%E2%9C%93'), '/api/items/%E2%9C%93');
  assert.equal(normalizeUrl('/api/users'), '/api/users');
});

test('rewriteUrl: sjekkene på req.url ser samme sti som ruteren', async () => {
  const app = Fastify({ rewriteUrl: (r) => normalizeUrl(r.url ?? '/') });
  app.addHook('onRequest', async (req, reply) => {
    if (req.url.startsWith('/api/')) return reply.code(401).send({ error: 'Ikke innlogget' });
  });
  app.get('/api/users', async () => ({ hemmelig: true }));
  for (const url of ['/%61pi/users', '/api/%75sers', '/%61%70%69/users']) {
    assert.equal((await app.inject({ url })).statusCode, 401, url);
  }
  await app.close();
});
