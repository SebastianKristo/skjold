// Statussiden (scripts/statusside): hvile-serveren gir HTML til nettlesere og JSON til helsesjekker. Kjør med: node --test test/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const reserve = require('../reserve');
const { vilHaHtml, statusside } = require('../statusside');

function hent(port, headers) {
  return new Promise((ok, no) => {
    const r = http.request({ host: '127.0.0.1', port, path: '/', headers }, res => { let b = ''; res.setEncoding('utf8'); res.on('data', d => b += d); res.on('end', () => ok({ status: res.statusCode, type: res.headers['content-type'], retry: res.headers['retry-after'], body: b })) });
    r.on('error', no); r.end();
  });
}

test('hvile-serveren: HTML til nettleser, JSON ellers', async () => {
  const s = await reserve.hvileServer(0, 'hytta');
  const port = s.address().port;
  try {
    const h = await hent(port, { accept: 'text/html,*/*;q=0.8', 'sec-fetch-mode': 'navigate' });
    assert.equal(h.status, 503); assert.match(h.type, /text\/html/); assert.equal(h.retry, '30');
    assert.match(h.body, /Skjold Stack/); assert.doesNotMatch(h.body, /hytta/);
    const j = await hent(port, { accept: 'application/json' });
    assert.match(j.type, /application\/json/); assert.match(JSON.parse(j.body).error, /hviler her \(hytta\)/);
  } finally { s.closeAllConnections(); await new Promise(r => s.close(r)) }
});

test('vilHaHtml og malen', () => {
  assert.equal(vilHaHtml({ method: 'GET', url: '/', headers: { accept: 'text/html' } }), true);
  assert.equal(vilHaHtml({ method: 'GET', url: '/api/x', headers: { accept: 'text/html' } }), false);
  assert.equal(vilHaHtml({ method: 'GET', url: '/', headers: { accept: 'text/html', 'sec-fetch-mode': 'cors' } }), false);
  assert.equal(vilHaHtml({ method: 'POST', url: '/', headers: { accept: 'text/html' } }), false);
  assert.match(statusside({ tjeneste: 'stack', variant: 'oppdaterer' }), /Oppdaterer/);
});

test('kopiene av statussiden er laget fra malen', { skip: !fs.existsSync(path.join(__dirname, '../../scripts/statusside/lag-statusside.mjs')) }, () => {
  execFileSync(process.execPath, [path.join(__dirname, '../../scripts/statusside/lag-statusside.mjs'), '--sjekk'], { stdio: 'pipe' });
});
