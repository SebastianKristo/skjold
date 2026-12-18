import test from 'node:test';
import assert from 'node:assert/strict';
import { draVisning, GRENSE, trekk, lyttTilSynk, synkKall } from '../src/oppdater.mjs';
import { lagDeltKø } from '../src/deltKø.mjs';
import { delområder, vedKant, kobleBlokkvalg, flyttMellomFelt } from '../src/blokkvalg.mjs';

test('fokus, gjenåpning og nett gir oppdatering, bakgrunn sender siste tekst', () => {
  const vindu = new EventTarget(), dokument = new EventTarget();
  let frem = 0, bort = 0;
  const fjern = lyttTilSynk(vindu, dokument, () => frem++, () => bort++);
  for (const navn of ['focus', 'pageshow', 'online', 'blur', 'pagehide']) vindu.dispatchEvent(new Event(navn));
  for (const tilstand of ['hidden', 'visible']) {
    dokument.visibilityState = tilstand;
    dokument.dispatchEvent(new Event('visibilitychange'));
  }
  fjern();
  vindu.dispatchEvent(new Event('focus'));
  assert.deepEqual([frem, bort], [4, 3]);
});

test('tidsavbrudd virker også når serveren stopper midt i svaret', async () => {
  await assert.rejects(synkKall(async (_, { signal, cache }) => {
    assert.equal(cache, 'no-store');
    return { ok: true, json: () => new Promise((_, feil) =>
      signal.addEventListener('abort', () => feil(new Error('Avbrutt')))) };
  }, '/api/workspace', {}, 5), /Avbrutt/);
});

test('bare tydelige loddrette trekk helt øverst utløser oppdatering', () => {
  const start = { x: 60, y: 40 };
  const dra = (x, y, topp = 0) => trekk(start, { clientX: x, clientY: y }, topp);
  assert.equal(dra(65, 140, 6), null);
  assert.equal(dra(180, 120), null);
  assert.equal(dra(60, 20), null);
  assert.ok(dra(62, 80) < GRENSE);
  assert.ok(dra(63, 140) >= GRENSE);
});

test('piltaster bytter bare blokk på første eller siste visuelle linje', () => {
  const linjer = [10, 32, 54].map(top => ({ top, height: 16 }));
  assert.deepEqual(linjer.map(r => vedKant(linjer, r, true)), [false, false, true]);
  assert.deepEqual(linjer.map(r => vedKant(linjer, r, false)), [true, false, false]);
  assert.equal(vedKant([], null, true), true);
});

test('kopiering følger leserekkefølgen ved drag i begge retninger', () => {
  assert.deepEqual(delområder(2, 5), [2, 3, 4, 5]);
  assert.deepEqual(delområder(5, 2), [2, 3, 4, 5]);
});

test('delte sider kan prøve igjen etter nettfeil uten å miste kladden', async () => {
  const logg = [];
  const kø = lagDeltKø(async tekst => { logg.push(tekst); if (logg.length === 1) throw new Error('Frakoblet'); }, () => {});
  kø.endre('a', 'Kladd');
  assert.equal(await kø.sendAlle(), false);
  assert.ok(kø.venter('a'));
  assert.equal(await kø.sendAlle(), true);
  assert.deepEqual(logg, ['Kladd', 'Kladd']);
  assert.equal(kø.versjon(), 1);
});

test('bare én lagring om gangen for samme delte side', async () => {
  const logg = [];
  let slipp;
  const kø = lagDeltKø(async tekst => {
    logg.push(tekst);
    if (logg.length === 1) await new Promise(ok => { slipp = ok; });
  }, assert.fail);
  kø.endre('a', 'Før');
  const første = kø.sendAlle();
  kø.endre('a', 'Etter');
  const siste = kø.sendAlle();
  assert.deepEqual(logg, ['Før']);
  slipp();
  await Promise.all([første, siste]);
  assert.deepEqual(logg, ['Før', 'Etter']);
  assert.ok(!kø.venter('a'));
});

test('mus fra midt i en blokk til midt i neste kopierer bare valgt tekst i begge retninger', () => {
  const lyttere = new Map();
  const felter = ['Første', 'Hele linjen', 'Siste'].map((tekst, i) => ({
    tekst, isConnected: true, isContentEditable: true, childNodes: [tekst],
    getClientRects: () => [{ top: i * 20, height: 18 }],
    getBoundingClientRect: () => ({ left: 0, right: 120, top: i * 20, bottom: i * 20 + 18 }),
    closest(navn) { return navn.includes('editable') ? this : null; },
    contains(el) { return el === this; },
    focus() {}, scrollIntoView() {}
  }));
  const side = { contains: el => felter.includes(el), querySelectorAll: () => felter };
  let pos;
  const valg = { isCollapsed: true, rangeCount: 1, anchorNode: felter[0],
    getRangeAt: () => ({ getBoundingClientRect: () => ({ left: 3, top: 0, height: 16 }) }),
    setBaseAndExtent() {}, collapse: (...p) => { pos = p; } };
  globalThis.window = { getSelection: () => valg };
  globalThis.document = {
    addEventListener: (navn, f) => lyttere.set(navn, f),
    removeEventListener: navn => lyttere.delete(navn),
    elementFromPoint: (_, y) => felter[Math.floor(y / 20)],
    caretPositionFromPoint: (x, y) => ({ offsetNode: felter[Math.floor(y / 20)], offset: x }),
    createRange: () => ({
      selectNodeContents(el) { this.commonAncestorContainer = el; this.a = 0; this.b = el.tekst.length; },
      getClientRects() { return this.commonAncestorContainer.getClientRects(); },
      setStart(_, a) { this.a = a; }, setEnd(_, b) { this.b = b; },
      cloneContents() { return { textContent: this.commonAncestorContainer.tekst.slice(this.a, this.b), querySelectorAll: () => [] }; }
    })
  };
  const fjern = kobleBlokkvalg(side);
  try {
    for (const [a, b] of [[0, 2], [2, 0]]) {
      const punkt = i => ({ target: felter[i], clientY: i * 20 + 8, clientX: i === 0 ? 3 : 2 });
      lyttere.get('mousedown')({ ...punkt(a), button: 0, detail: 1 });
      lyttere.get('mousemove')({ ...punkt(b), buttons: 1, preventDefault() {} });
      lyttere.get('mouseup')();
      let kopi;
      lyttere.get('copy')({ clipboardData: { setData: (type, tekst) => { kopi = [type, tekst]; } }, preventDefault() {} });
      assert.deepEqual(kopi, ['text/plain', 'ste\nHele linjen\nSi']);
    }
    const pil = { target: felter[0], currentTarget: side, key: 'ArrowDown', preventDefault() {} };
    flyttMellomFelt({ ...pil, defaultPrevented: true });
    assert.equal(pos, undefined);
    flyttMellomFelt(pil);
    assert.deepEqual(pos, [felter[1], 3]);
  } finally { fjern(); delete globalThis.window; delete globalThis.document; }
  assert.equal(lyttere.size, 0);
});

test('iOS viser gradvis flere streker, bremser ved terskelen og holder plass under synk', () => {
  assert.equal(draVisning(0).høyde, 0);
  assert.equal(draVisning(5).streker, 0);
  assert.equal(draVisning(40).streker, 4);
  assert.equal(draVisning(GRENSE - 1).klar, false);
  assert.equal(draVisning(GRENSE).klar, true);
  assert.equal(draVisning(GRENSE).streker, 8);
  assert.ok(draVisning(GRENSE + 10).høyde - draVisning(GRENSE).høyde < 6);
  assert.deepEqual(draVisning(0, true), { høyde: 52, streker: 8, klar: false });
});
