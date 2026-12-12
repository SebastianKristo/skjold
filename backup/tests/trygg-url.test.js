'use strict';
// Adresser Backup henter fra selv: hjemmenettet er lov, metadata-tjenestene til skyleverandører aldri (heller ikke pakket i IPv6).
const { test } = require('node:test');
const assert = require('node:assert');
const { erTrygg } = require('../trygg-url');

test('metadata-adressene stoppes, også som IPv4 i IPv6 og som tall', () => {
  for (const u of ['http://169.254.169.254/latest', 'http://[::ffff:169.254.169.254]/', 'http://[::ffff:a9fe:a9fe]/', 'http://2852039166/',
    'http://0.0.0.0/', 'http://[::]/', 'http://[fe80::1]/', 'http://[fd00:ec2::254]/', 'http://metadata.google.internal/', 'file:///etc/passwd',
    'http://bruker:passord@192.168.1.20/']) assert.strictEqual(erTrygg(u), false, u);
  for (const u of ['http://192.168.1.20:4747/', 'http://[::ffff:192.168.1.20]/', 'https://musikk.eksempel.no', 'http://100.101.102.103:8090/'])
    assert.strictEqual(erTrygg(u), true, u);
});
