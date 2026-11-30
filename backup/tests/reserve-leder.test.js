// Reserve: valget av leder med falske stemmer (hjem, Tailscale og Skjold-adressene gjennom Cloudflare). Kjør:  node --test tests/
'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const L = require('../reserve-leder');

const MIN = 60e3;

test('stemmen fra Skjold-adressene: 530 = ingen kobling, svar = noen leverer, eget svar teller ikke', () => {
  assert.strictEqual(L.tolkOffentlig({ status: 530 }), 'borte');
  assert.strictEqual(L.tolkOffentlig({ status: 200, sted: 'hjem' }), 'lever');
  assert.strictEqual(L.tolkOffentlig({ status: 502 }), 'lever');             // koblingen er oppe, tjenesten svarer ikke
  assert.strictEqual(L.tolkOffentlig({ status: 200, sted: 'hytta' }), 'egen');
  assert.strictEqual(L.tolkOffentlig({ feil: 'ENOTFOUND' }), 'ukjent');
  assert.strictEqual(L.samleOffentlig(['borte', 'lever']), 'lever');
  assert.strictEqual(L.samleOffentlig(['borte', 'ukjent']), 'borte');
  assert.strictEqual(L.samleOffentlig([]), 'ukjent');
});

test('hjem nede: alle tre stemmene sier borte, hytta kan ta over', () => {
  const v = L.vurder({ direkte: 'borte', tailscale: 'borte', offentlig: 'borte', internett: true });
  assert.strictEqual(v.kanTaOver, true); assert.strictEqual(v.borte, 3);
});

test('hjem nede uten Skjold-adresser å sjekke: to av tre er nok', () => {
  assert.strictEqual(L.vurder({ direkte: 'borte', tailscale: 'borte', offentlig: 'ukjent', internett: true }).kanTaOver, true);
});

test('nettverksdeling: hytta og hjem når ikke hverandre, men hjem er på nett – ingen tar over', () => {
  const v = L.vurder({ direkte: 'borte', tailscale: 'lever', offentlig: 'lever', internett: true });
  assert.strictEqual(v.kanTaOver, false); assert.match(v.grunn, /svarer fra hjem/);
  // Bare Tailscale-lenken er brutt, adressene er ukjente: fortsatt ikke flertall
  assert.strictEqual(L.vurder({ direkte: 'borte', tailscale: 'ukjent', offentlig: 'ukjent', internett: true }).kanTaOver, false);
  // Tailscale henger etter (sier pålogget) selv om resten sier borte: vent
  assert.strictEqual(L.vurder({ direkte: 'borte', tailscale: 'lever', offentlig: 'borte', internett: true }).kanTaOver, false);
});

test('hytta har mistet nettet: aldri overtakelse, selv om alt ser borte ut', () => {
  const v = L.vurder({ direkte: 'borte', tailscale: 'borte', offentlig: 'borte', internett: false });
  assert.strictEqual(v.kanTaOver, false); assert.match(v.grunn, /internett/);
});

test('Skjold-adressene svarer fra hjem: veto, selv om Tailscale sier borte', () => {
  assert.strictEqual(L.vurder({ direkte: 'borte', tailscale: 'borte', offentlig: 'lever', internett: true }).kanTaOver, false);
});

test('tilstandsmaskinen: varsel etter ventetiden når automatikken er av, og bare én gang', () => {
  const borte = L.vurder({ direkte: 'borte', tailscale: 'borte', offentlig: 'borte', internett: true });
  let t = L.nyTilstand(), r;
  r = L.steg(t, borte, 0); t = r.t; assert.strictEqual(r.handling, null);
  r = L.steg(t, borte, 4 * MIN); t = r.t; assert.strictEqual(r.handling, null);
  r = L.steg(t, borte, 5 * MIN); t = r.t; assert.strictEqual(r.handling, 'varsle');
  r = L.steg(t, borte, 6 * MIN); t = r.t; assert.strictEqual(r.handling, null);
  assert.strictEqual(t.leder, 'hjem');   // uten automatikk tar ikke hytta over
});

test('tilstandsmaskinen: automatikken tar over etter ventetiden, og nullstilles hvis hjem kommer tilbake', () => {
  const borte = L.vurder({ direkte: 'borte', tailscale: 'borte', offentlig: 'borte', internett: true });
  const lever = L.vurder({ direkte: 'lever', tailscale: 'lever', offentlig: 'lever', internett: true });
  let t = L.nyTilstand(), r;
  r = L.steg(t, borte, 0, { automatikk: true }); t = r.t;
  r = L.steg(t, lever, 3 * MIN, { automatikk: true }); t = r.t; assert.strictEqual(t.borteSiden, null);
  r = L.steg(t, borte, 4 * MIN, { automatikk: true }); t = r.t; assert.strictEqual(r.handling, null);
  r = L.steg(t, borte, 9 * MIN, { automatikk: true }); assert.strictEqual(r.handling, 'ta-over');
});

test('hytta tar over, hjem kommer tilbake, hytta gir tilbake: leder og epoke', () => {
  let t = L.nyTilstand();
  assert.strictEqual(L.vaktSvar(t, { tjeneste: 'drive', sted: 'hjem' }).svar, 'leder');
  assert.strictEqual(L.vaktSvar(t, { tjeneste: 'drive', sted: 'hytta' }).svar, 'hvile');
  t = L.startOvertakelse(t, 1000, 'eieren');
  assert.strictEqual(t.epoke, 1);
  // Allerede mens hytta tar over, skal hjem hvile
  assert.strictEqual(L.vaktSvar(t, { tjeneste: 'drive', sted: 'hjem' }).svar, 'hvile');
  t = L.ferdigOvertakelse(t);
  assert.strictEqual(L.vaktSvar(t, { tjeneste: 'drive', sted: 'hytta' }).svar, 'leder');
  // Hjem dukker opp igjen: ett varsel, hytta leder videre
  const lever = L.vurder({ direkte: 'lever', tailscale: 'lever', offentlig: 'egen', internett: true });
  let r = L.steg(t, lever, 2000); assert.strictEqual(r.handling, 'hjem-tilbake'); t = r.t;
  r = L.steg(t, lever, 3000); assert.strictEqual(r.handling, null); assert.strictEqual(r.t.leder, 'hytta');
  // Gi tilbake: ingen leder underveis, så hjem
  t = L.startTilbakeføring(t, 4000);
  assert.strictEqual(L.lederNå(t), 'ingen');
  assert.strictEqual(L.vaktSvar(t, { tjeneste: 'drive', sted: 'hjem' }).svar, 'hvile');
  assert.strictEqual(L.vaktSvar(t, { tjeneste: 'drive', sted: 'hytta' }).svar, 'hvile');
  t = L.ferdigTilbakeføring(t, 5000, 'eieren');
  assert.strictEqual(t.epoke, 2); assert.strictEqual(L.lederNå(t), 'hjem');
});

test('en tjeneste som ikke er med i reserven, leder alltid hjemme', () => {
  const t = L.ferdigOvertakelse(L.startOvertakelse(L.nyTilstand(), 1, 'x'));
  assert.strictEqual(L.vaktSvar(t, { tjeneste: 'skriv', sted: 'hjem', med: false }).svar, 'leder');
});

test('tilbakeføringen feiler: hytta leder videre', () => {
  let t = L.ferdigOvertakelse(L.startOvertakelse(L.nyTilstand(), 1, 'x'));
  t = L.avbrytTilbakeføring(L.startTilbakeføring(t, 2), 'nettet falt');
  assert.strictEqual(L.lederNå(t), 'hytta'); assert.strictEqual(t.fase, 'leder'); assert.strictEqual(t.sisteFeil, 'nettet falt');
});
