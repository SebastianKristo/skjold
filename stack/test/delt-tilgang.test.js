'use strict';
// Andre enn eieren: proxyen, pingen og Minecraft-widgeten slipper ikke inn på hjemmenettet utenom delte faner.
const { test } = require('node:test');
const assert = require('node:assert');
const { vurder, MELDING } = require('../delt-tilgang');
const { privatIp } = require('../trygg-tilkobling');

const hemmeligheter = { PLEX_URL: 'http://192.168.1.20:32400', PLEX_TOKEN: 'abc' };
const sub = s => String(s).replace(/\$\{(\w+)\}/g, (_, n) => hemmeligheter[n] || '');
// Den delte fanen har Plex (med hemmeligheter) og en flis på 192.168.1.30:8096.
const brukere = {
  kanBruke: (u, ...t) => t.every(x => [...String(x).matchAll(/\$\{(\w+)\}/g)].every(m => m[1] in hemmeligheter)),
  verter: () => ({ hemmelig: new Set(['192.168.1.20:32400']), alle: new Set(['192.168.1.20:32400', '192.168.1.30:8096']) })
};
const privatVert = async h => (/^[\d.:]+$/.test(h) ? privatIp(h) : h.endsWith('.lan'));
const kall = (p, q, ekstra = {}) => vurder({ p, sp: new URLSearchParams(q), u: { eier: false }, brukere, sub, target: sub, privatVert, ...ekstra });

test('pingen kan ikke brukes til å kartlegge hjemmenettet', async () => {
  for (const url of ['http://192.168.1.1:22', '10.0.0.5:8080', 'http://127.0.0.1:7575', 'http://169.254.169.254/', 'http://nas.lan/']) {
    const r = await kall('/api/ping', { url });
    assert.deepStrictEqual(r, { status: 403, error: MELDING.hjemme }, url);
  }
});

test('pingen virker for fliser i delte faner og for offentlige adresser', async () => {
  assert.deepStrictEqual(await kall('/api/ping', { url: 'http://192.168.1.30:8096' }), { r: 'http://192.168.1.30:8096', offentlig: false });
  assert.deepStrictEqual(await kall('/api/ping', { url: 'https://eksempel.no' }), { r: 'https://eksempel.no', offentlig: true });
});

test('proxyen og Minecraft følger de samme reglene', async () => {
  assert.strictEqual((await kall('/api/proxy', { url: 'http://192.168.1.1/admin' })).status, 403);
  assert.strictEqual((await kall('/api/widgets/minecraft', { host: '192.168.1.40:25565' })).status, 403);
  assert.strictEqual((await kall('/api/widgets/minecraft', { host: 'mc.eksempel.no' })).offentlig, true);
  // Hemmeligheter bare til vertene de hører til
  assert.strictEqual((await kall('/api/proxy', { url: 'https://ond.eksempel.no/?k=${PLEX_TOKEN}' })).error, MELDING.vert);
  assert.deepStrictEqual(await kall('/api/proxy', { url: '${PLEX_URL}/status?X-Plex-Token=${PLEX_TOKEN}' }), { r: '${PLEX_URL}/status?X-Plex-Token=${PLEX_TOKEN}', offentlig: false });
  // Ukjent hemmelighet, også gjemt i Basic-hodet eller i kroppen
  assert.strictEqual((await kall('/api/proxy', { url: 'https://eksempel.no' }, { hode: JSON.stringify({ Authorization: 'Basic ' + Buffer.from('x:${ANNEN}').toString('base64') }) })).error, MELDING.hemmelig);
  assert.strictEqual((await kall('/api/proxy', { url: 'https://eksempel.no' }, { kropp: '{"p":"${ANNEN}"}' })).error, MELDING.kropp);
  assert.strictEqual((await kall('/api/ping', { url: 'http://' })).status, 400);
});
