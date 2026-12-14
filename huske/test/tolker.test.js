// Skjold Huske: tolkeren for «Skriv som du snakker» mot fasiten i lab/shared/testvektorer/huske-tolker.json, og de små
// hjelperne (datotekst, gjentakelse og varsel) klientene viser. Kopi av lab/test/huske-tolker.test.js, mot kopien i src/lab/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tolk, kortDato, langDato, gjentasTekst, narmesteVarsel, stamme, ryddTittel, oppgaveFelt } from '../src/lab/gjoremal/tolker.js';
import { osloParts } from '../src/lab/dates/oslo.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FASIT = JSON.parse(readFileSync(join(ROOT, 'lab/shared/testvektorer/huske-tolker.json'), 'utf8'));

for (const v of FASIT.vektorer) {
  test(`tolker ${v.id}: «${v.tekst}»`, () => {
    const p = osloParts(Date.parse(v.naa));
    const r = tolk(v.tekst, { ...FASIT.oppsett, idag: p.date, naaMin: p.minutes, aktivListe: v.aktivListe ?? null });
    const f = v.forventet;
    for (const [k, want] of Object.entries(f)) {
      if (k === 'list') assert.equal(r.list?.id ?? null, want, `${k}: ${JSON.stringify(r)}`);
      else if (k === 'assignee') assert.equal(r.assignee?.id ?? null, want, k);
      else if (k === 'geoPa') assert.equal(r.geo?.on ?? null, want, k);
      else if (k === 'items') assert.deepEqual(r.items.map((x) => x.title), want, k);
      else if (k === 'edit') assert.deepEqual(r.edit?.patch ?? null, want, `${k}: ${JSON.stringify(r)}`);
      else assert.deepEqual(r[k], want, `${k}: ${JSON.stringify({ title: r.title, due: r.due, time: r.time, rep: r.rep, early: r.early })}`);
    }
    assert.ok(Array.isArray(r.chips) && r.chips.every((c) => c.kind && c.text), 'bitene har kind og text');
  });
}

test('fasiten har unike id-er og gyldige tidspunkter', () => {
  const ids = FASIT.vektorer.map((v) => v.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const v of FASIT.vektorer) assert.ok(Number.isFinite(Date.parse(v.naa)), v.id);
});

test('datotekst: I dag, I morgen, ukedag og år når det ikke er i år', () => {
  assert.equal(kortDato('2026-12-13', '2026-12-13'), 'I dag');
  assert.equal(kortDato('2026-12-14', '2026-12-13'), 'I morgen');
  assert.equal(kortDato('2026-12-12', '2026-12-13'), 'I går');
  assert.equal(kortDato('2026-12-18', '2026-12-13'), 'fre 18. des');
  assert.equal(kortDato('2027-01-04', '2026-12-13'), 'man 4. jan 2027');
  assert.equal(langDato('2026-12-14', '2026-12-13'), 'I morgen, man 14. des');
  assert.equal(kortDato('tull', '2026-12-13'), '');
});

test('gjentakelse og varsel som tekst', () => {
  assert.equal(gjentasTekst('weekly', '2026-12-18'), 'Hver fredag');
  assert.equal(gjentasTekst('monthly', '2026-12-15'), 'Hver måned den 15.');
  assert.equal(gjentasTekst('none'), 'Gjentas ikke');
  assert.equal(narmesteVarsel(10), '5m');
  assert.equal(narmesteVarsel(20), '15m');
  assert.equal(narmesteVarsel(90), '1h');
  assert.equal(narmesteVarsel(3 * 1440), '2d');
});

test('stamme og tittel: bestemt form og småord i endene', () => {
  assert.equal(stamme('handlelista'), stamme('Handleliste'));
  assert.equal(stamme('Hytta'), stamme('hytte'));
  assert.equal(ryddTittel('  tannlege på  '), 'Tannlege');
  assert.equal(ryddTittel('ring mamma ,'), 'Ring mamma');
});

test('tom tekst og bare mellomrom gir ingenting', () => {
  const r = tolk('   ', { ...FASIT.oppsett, idag: '2026-12-13', naaMin: 600 });
  assert.equal(r.title, '');
  assert.equal(r.understood, false);
});

test('oppgaveFelt: det POST /api/tasks trenger', () => {
  const r = tolk('tannlege fredag kl 10 viktig', { ...FASIT.oppsett, idag: '2026-12-13', naaMin: 600 });
  assert.deepEqual(oppgaveFelt(r), { title: 'Tannlege', due: '2026-12-18', time: '10:00', early: '1h', flag: true, list: 'hjemme' });
});
