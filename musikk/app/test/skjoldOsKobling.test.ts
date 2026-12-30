// Vokter koblingen til Skjold OS. Slår den ut, er det endringen som må rettes, ikke testen.
// Skjold OS bygger Musikk ved å sette inn egen kode etter to bestemte linjer. Flyttes eller dobles de, stopper bygget der.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const les = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const antall = (s: string, del: string) => s.split(del).length - 1;
const api = les('app/src/api.ts');
const server = les('server/src/app.ts');

test('de to linjene Skjold OS bygger på, finnes nøyaktig én gang', () => {
  assert.equal(antall(server, 'if (isPublic(req.url)) return;'), 1);
  assert.equal(antall(api, 'private async lesInnlogging() {'), 1);
});

test('det koden fra Skjold OS bruker, har samme navn', () => {
  for (const navn of ['getUserBySub(', 'getUserByEmail(', 'updateUser(', 'getUser(']) assert.ok(les('server/src/db.ts').includes(`  ${navn}`), navn);
  assert.match(les('server/src/skjoldCloud.ts'), /  linkMember\(m: CloudMember\): UserRow/);
  assert.ok(server.includes('skjoldSession'));
  for (const navn of ['  defaultUrl()', '  hasSavedServer = ', '  serverUrl = ', '  token = ', '  ready = ', 'emit()']) assert.ok(api.includes(navn), navn);
  assert.ok(les('app/src/skjoldOs.ts').includes("'studio-session'"));
});

test('rutene appen bruker mot Skjold OS, er de samme', () => {
  const kode = ['app/src/innlogging/plassholder.ts', 'app/src/innlogging/index.ts', 'app/src/innlogging/finnOs.ts', 'app/src/api.ts', 'app/src/osGodkjenn.ts'].map(les).join('\n');
  for (const rute of ['/api/trust', '/skjold-ca.crt', '/api/pair-start', '/api/pair-claim', '/api/app-approve']) assert.ok(kode.includes(rute), rute);
  assert.ok(server.includes("'/api/me'"));
});
