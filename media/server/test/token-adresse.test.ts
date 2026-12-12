// ?token= i adressen gjelder bare for lesing (GET/HEAD), ikke for endringer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-token-adresse-'));

const { tokenFromRequest } = await import('../src/auth.js');

const req = (method: string, query: Record<string, string>, headers: Record<string, string> = {}) => ({ method, query, headers }) as any;

test('tokenFromRequest: ?token= bare for GET og HEAD', () => {
  assert.equal(tokenFromRequest(req('GET', { token: 'abc' })), 'abc');
  assert.equal(tokenFromRequest(req('HEAD', { token: 'abc' })), 'abc');
  for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.equal(tokenFromRequest(req(m, { token: 'abc' })), undefined);
  // Headerne virker som før for alle metoder.
  assert.equal(tokenFromRequest(req('POST', {}, { authorization: 'Bearer def' })), 'def');
  assert.equal(tokenFromRequest(req('DELETE', {}, { 'x-skjold-token': 'ghi' })), 'ghi');
});
