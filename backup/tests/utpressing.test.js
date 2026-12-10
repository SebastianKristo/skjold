// Vakten mot løsepengevirus: vanlige filtyper som dukker opp i mengder (f.eks. nedlastede videoer) skal ikke gi alarm alene.
const test = require('node:test');
const assert = require('node:assert');
const { vurder } = require('../utpressing');

const fil = p => [p, 'f'];
const forrige = new Map(Array.from({ length: 100 }, (_, i) => [`data/notat${i}.json`, fil(`data/notat${i}.json`)]));

test('mange nye .mp4-filer gir ikke alarm', () => {
  const nyeFiler = Array.from({ length: 421 }, (_, i) => fil(`podkaster/episode${i}.mp4`));
  const r = vurder({ forrige, nye: [...forrige.values(), ...nyeFiler], endrede: nyeFiler });
  assert.equal(r.mistenkelig, false, r.grunner.join('; '));
});

test('mange nye filer med ukjent endelse gir fortsatt alarm', () => {
  const nyeFiler = Array.from({ length: 50 }, (_, i) => fil(`data/fil${i}.qwxz`));
  const r = vurder({ forrige, nye: [...forrige.values(), ...nyeFiler], endrede: nyeFiler });
  assert.equal(r.mistenkelig, true);
  assert.ok(r.grunner.some(g => /endelsen \.qwxz/.test(g)));
});
