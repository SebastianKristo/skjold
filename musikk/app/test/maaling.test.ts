import { importer, verdier } from '../src/skjold/pluginvalg.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { lesFiltre, plan, sammeOppsett } from '../src/skjold/maaling.ts';

test('romimport beholder bare gyldige filterfelt', () => {
  const b = { f: 80, g: -3 };
  assert.deepEqual(lesFiltre(JSON.stringify({ cfg: { enabled: true, filters: [{ ...b, x:1 }] } })), [{ ...b, q:4 }]);
  for (const liste of [[], Array(9).fill(b), [{ ...b, q:0 }], [{ ...b, g:4 }], [{ ...b, f:301 }], [null]]) {
    assert.throws(() => lesFiltre(JSON.stringify(liste)));
  }
});

test('lytteplass bruker tidsforskjellen mellom enhet og mobil', () => {
  const s = { n:2, start_at:1234, now:1233, record_s:6 };
  const p = plan('plass', s, 2, 2.4, 2.6, '');
  assert.equal(p.sek, 7.5);
  assert.match(p.sti, /skip=1.5000$/);
  assert.throws(() => plan('plass', { ...s, record_s:120 }, 2, 2.4, 2.6, ''));
});

test('målingene bruker egne endepunkter og samme økt for nærfelt og diskant', () => {
  const s = { delay:1.5, dur:6 };
  for (const m of ['gated', 'near', 'rom'] as const) {
    const p = plan(m, s, 0, 0.4, 0.5, 'a&b');
    assert.equal(p.sek, 9);
    assert.equal(p.sti, (m === 'rom' ? '/api/roomeq/analyze?' : '/api/speakers/measure?mode='+m+'&')+'session=a%26b');
  }
  assert.throws(() => plan('rom', {}, 0, 0, 0, ''));
});

test('avviser endret plassering, byttet måling og manglende kanaler', () => {
  const speakers = [{ name:'L' }, { name:'R' }];
  const a = { gain_db:0, delay_ms:1 };
  const r = { speakers, t:2, align:[a,a] };
  const d = { last:r, speakers_eff:speakers };
  assert.ok(sammeOppsett(r,d));
  assert.ok(!sammeOppsett({ ...r, t:3 },d));
  assert.ok(!sammeOppsett({ ...r, align:[a] },d));
  assert.ok(!sammeOppsett(r,{ ...d, speakers_eff:[...speakers].reverse() }));
});


test('innstillinger fra fil krever riktig tillegg og gyldige felt uten passord eller aktivering', () => {
  const p = { id:'lyd', settings:{ pin:{ type:'password' }, volum:{ type:'number', min:0, max:50 }, modus:{ type:'select', valg:['A','B'] } } };
  const fil = JSON.stringify({ id:'lyd', settings:{ volum:30, pin:'x', _enabled:true, annet:123 } });
  assert.deepEqual(importer(p,fil), { volum:30 });
  assert.throws(() => importer({ ...p, id:'annet' },fil));
  assert.throws(() => verdier(p,{ volum:51 }));
  assert.throws(() => verdier(p,{ modus:'X' }));
  assert.throws(() => verdier(p,{ volum:'' }));
  assert.deepEqual(verdier(p,{ volum:'4,5' }), { volum:4.5 });
});
