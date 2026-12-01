// Hurtigbufferen for «Anbefalt» (libraryRows.ts `cached`): første visning venter, deretter svarer den straks fra
// bufferen og lager radene på nytt i bakgrunnen; et delvis svar (trege spørringer droppet) lages ferdig i bakgrunnen.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-rows-cache-'));

const { cached, refreshRowsFor, clearRowsCache } = await import('../src/libraryRows.js');

const row = (key: string) => ({ key, title: key, items: [{ id: key }] as any[] });
const tick = () => new Promise((r) => setTimeout(r, 10));

beforeEach(() => clearRowsCache());

test('first call waits for make(fast=true); the next is served from the cache without a new call', async () => {
  const calls: boolean[] = [];
  const make = async (fast: boolean) => {
    calls.push(fast);
    return { rows: [row('a')] };
  };
  assert.deepEqual((await cached('k', make)).rows.map((r) => r.key), ['a']);
  assert.deepEqual((await cached('k', make)).rows.map((r) => r.key), ['a']);
  assert.deepEqual(calls, [true]);
});

test('a partial answer is shown at once and completed in the background', async () => {
  const calls: boolean[] = [];
  const make = async (fast: boolean) => {
    calls.push(fast);
    return fast ? { rows: [row('raske')], partial: true } : { rows: [row('raske'), row('trege')] };
  };
  assert.deepEqual((await cached('k', make)).rows.map((r) => r.key), ['raske']);
  await tick();
  assert.deepEqual(calls, [true, false]);
  assert.deepEqual((await cached('k', make)).rows.map((r) => r.key), ['raske', 'trege']);
  assert.equal(calls.length, 2, 'the full answer is fresh – no third call');
});

test('refreshRowsFor rebuilds the user\'s rows in the background; old rows are shown until then', async () => {
  let n = 0;
  let release!: () => void;
  const make = async () => {
    n++;
    if (n === 2) await new Promise<void>((r) => (release = r));
    return { rows: [row(`v${n}`)] };
  };
  await cached('j:kari:show:', make);
  await cached('j:ola:show:', async () => ({ rows: [row('ola')] }));
  refreshRowsFor('j:kari:');
  // mens den nye lages: de gamle radene straks
  assert.deepEqual((await cached('j:kari:show:', make)).rows.map((r) => r.key), ['v1']);
  release();
  await tick();
  assert.deepEqual((await cached('j:kari:show:', make)).rows.map((r) => r.key), ['v2']);
  assert.equal(n, 2);
  assert.deepEqual((await cached('j:ola:show:', make)).rows.map((r) => r.key), ['ola'], 'other users untouched');
});

test('a failing first build is not cached', async () => {
  let fail = true;
  const make = async () => {
    if (fail) throw new Error('Jellyfin svarer ikke');
    return { rows: [row('ok')] };
  };
  await assert.rejects(cached('k', make));
  fail = false;
  assert.deepEqual((await cached('k', make)).rows.map((r) => r.key), ['ok']);
});

test('a failing background refresh keeps the old rows', async () => {
  let n = 0;
  const make = async () => {
    n++;
    if (n > 1) throw new Error('nede');
    return { rows: [row('gammel')] };
  };
  await cached('k', make);
  refreshRowsFor('k');
  await tick();
  assert.deepEqual((await cached('k', make)).rows.map((r) => r.key), ['gammel']);
});
