// Kvitteringskontrollen forklarer HVA som feilet, på norsk, laget på serveren (tynne klienter): hvert steg i kjeden
// (pipeline[]) og hvert forsøk har `feil` = ferdige setninger som «Totalen 899,00 kr stemmer ikke med varelinjene 827,51 kr»,
// og svaret har `feil` for tolkningen som ble brukt. Beløp i norsk format (1 234,56 med smalt mellomrom, minus «−»), dato
// dd.mm.åååå. Klientene viser tekstene under linja for steget og det første problemet i den gule boksen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-kvfeil-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-kvfeil';
process.env.USER_NAME = 'Sebastian';
process.env.NODE_ENV = 'test';
process.env.MOCK_DATA = '1';
process.env.OCR_FALLBACK = '0';
process.env.OLLAMA_URL = 'http://ollama.kvfeil:11434';
for (const k of ['GEMINI_API_KEY', 'GROQ_API_KEY', 'MAC_OCR_KEY', 'MAC_OCR_URL', 'OLLAMA_MODEL', 'OLLAMA_TEXT_MODEL']) delete process.env[k];

const { todayOslo45, addDays45 } = await import('../server/glimt/dates.js');
const val = await import('../server/finans/receipts/validate.js');
const chain = await import('../server/finans/receipts/chain.js');
const tess = await import('../server/finans/receipts/engines/tesseract.js');
const fdb = await import('../server/finans/db.js');
const { validate } = await import('./lib/json-schema.mjs');

const TODAY = todayOslo45();
const D = addDays45(TODAY, -3);
const NB = ' '; // smalt mellomrom (ordlisten: «1 234,56»)
const dmy = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const item = (description, amount) => ({ description, quantity: null, unit_price: null, amount });
const R = (o = {}) => ({ merchant: 'REMA 1000', org_number: null, date: D, time: '17:42', currency: 'NOK', items: [item('MELK 1L', 21.9), item('BRØD', 34.5)],
  discounts: [], subtotal: null, vat: [], total: 56.4, payment_method: 'BankAxept', category_suggestion: 'Mat og dagligvarer', ...o });
const cats = ['Mat og dagligvarer', 'Annet'];

test('feil: en godkjent kvittering har ingen feil', () => {
  const v = val.validateReceipt48(R(), { categories: cats });
  assert.equal(v.ok, true);
  assert.deepEqual(v.feil, []);
});

test('feil: totalen mot varelinjene, med kroner i norsk format', () => {
  const v = val.validateReceipt48(R({ total: 899, items: [item('VARER', 827.51)] }), { categories: cats });
  assert.deepEqual(v.failed_fields, ['items']);
  assert.deepEqual(v.feil, ['Totalen 899,00 kr stemmer ikke med varelinjene 827,51 kr']);
  const big = val.validateReceipt48(R({ total: 1234.5, items: [item('TV', 1000)] }), { categories: cats });
  assert.deepEqual(big.feil, [`Totalen 1${NB}234,50 kr stemmer ikke med varelinjene 1${NB}000,00 kr`]);
  const disc = val.validateReceipt48(R({ total: 90, items: [item('A', 120)], discounts: [{ description: 'Rabatt', amount: -20 }] }), { categories: cats });
  assert.deepEqual(disc.feil, ['Totalen 90,00 kr stemmer ikke med varelinjene og rabattene 100,00 kr (varelinjer 120,00 kr, rabatter −20,00 kr)']);
});

test('feil: manglende og ugyldige felt', () => {
  const v = val.validateReceipt48(R({ merchant: '', date: null }), { categories: cats });
  assert.ok(v.feil.includes('Mangler butikk'), v.feil);
  assert.ok(v.feil.includes('Mangler dato'), v.feil);
  assert.deepEqual(val.validateReceipt48(R({ items: [] }), { categories: cats }).feil, ['Mangler varelinjer']);
  assert.deepEqual(val.validateReceipt48(R({ total: null }), { categories: cats }).feil, ['Mangler totalen']);
  const fut = addDays45(TODAY, 2);
  assert.deepEqual(val.validateReceipt48(R({ date: fut }), { categories: cats }).feil, [`Datoen ${dmy(fut)} er i fremtiden`]);
  const old = addDays45(TODAY, -800);
  assert.deepEqual(val.validateReceipt48(R({ date: old }), { categories: cats }).feil, [`Datoen ${dmy(old)} er eldre enn 2 år`]);
  assert.deepEqual(val.validateReceipt48(R({ date: '2026-02-30' }), { categories: cats }).feil, ['Ugyldig dato «2026-02-30»']);
  assert.deepEqual(val.validateReceipt48(R({ vat: [{ rate: 20, amount: 9 }] }), { categories: cats }).feil, ['Ukjent mva-sats 20 %']);
  assert.deepEqual(val.validateReceipt48(R({ vat: [{ rate: 15, amount: 20 }] }), { categories: cats }).feil, ['Mva 20,00 kr er for høy for totalen 56,40 kr']);
  assert.deepEqual(val.validateReceipt48(R({ vat: [{ rate: 15, amount: 10 }] }), { categories: cats }).feil, ['Mva 10,00 kr er for høy for 15 % av 56,40 kr (maks ca. 7,36 kr)']);
  assert.deepEqual(val.validateReceipt48(null).feil, ['Modellen svarte ikke med en kvittering']);
});

test('feil: totalen står ikke ved TOTAL/SUM i OCR-teksten', () => {
  const v = val.validateReceipt48(R({ total: 65.4, items: [item('A', 65.4)] }), { ocrText: 'REMA 1000\nA 65,40\nTOTAL 56,40', categories: cats });
  assert.deepEqual(v.feil, ['Totalen 65,40 kr står ikke ved TOTAL eller SUM på kvitteringen (der står 56,40 kr)']);
});

test('feil: hvert felt som feilet, er forklart', () => {
  const v = val.validateReceipt48(R({ merchant: '', date: addDays45(TODAY, 5), total: 10, vat: [{ rate: 8, amount: 1 }] }), { categories: cats });
  assert.ok(v.feil.length >= v.failed_fields.length, JSON.stringify(v));
  assert.ok(v.feil.every((t) => typeof t === 'string' && t.length > 5 && !/\d\.\d{2} kr/.test(t)), 'ingen beløp med punktum');
});

const IMG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');
test('kjeden: steget som feilet kontrollen har feil (også per forsøk), og svaret har feil for tolkningen som ble brukt', async () => {
  chain._resetChain48();
  fdb.saveSettings({ macOcrUrl: 'http://mac.kvfeil:8765', receipts48: { macOcr: true, tesseract: true, deviceOcr: true, deviceParse: true, compareMac: true } }, 'owner');
  tess._setTesseract48({ tools: async () => ({ tesseract: null }) });
  chain._setReceiptVision55(async () => ({ data: R({ total: 899, items: [item('VARER', 827.51)] }), model: 'qwen2.5vl:7b' }));
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }); };
  try {
    const bad = await chain.runChain48({ image: IMG, mime: 'image/jpeg', categories: cats });
    const v = bad.pipeline.find((p) => p.step === 'V');
    assert.equal(v.status, 'failed');
    assert.deepEqual(v.feil, ['Totalen 899,00 kr stemmer ikke med varelinjene 827,51 kr']);
    assert.ok(v.attempts.length === 2 && v.attempts.every((a) => a.feil?.[0] === v.feil[0]), JSON.stringify(v.attempts));
    assert.deepEqual(bad.feil, v.feil);
    // Steg som ikke ble kontrollert (hoppet over / utilgjengelig) har ingen feil-liste.
    assert.ok(bad.pipeline.filter((p) => p.status === 'skipped' || p.status === 'unavailable').every((p) => !('feil' in p)));

    chain._setReceiptVision55(async () => ({ data: R(), model: 'qwen2.5vl:7b' }));
    const ok = await chain.runChain48({ image: IMG, mime: 'image/jpeg', categories: cats });
    assert.equal(ok.used, 'V');
    assert.ok(!('feil' in ok.pipeline.find((p) => p.step === 'V')), 'godkjent steg har ingen feil');
    assert.deepEqual(ok.feil, []);
  } finally { globalThis.fetch = realFetch; chain._setReceiptVision55(null); tess._setTesseract48(null); }
});

test('kontrakten: skann-svaret har feil per steg, og eksempelet følger skjemaet', () => {
  const schema = JSON.parse(readFileSync(new URL('../shared/schemas/api/receipts-scan.schema.json', import.meta.url), 'utf8'));
  assert.equal(schema['x-endpoint'], 'POST /finans/api/receipts/scan');
  const step = schema.properties.pipeline.items;
  assert.deepEqual(step.properties.feil, { type: 'array', items: { type: 'string' }, description: step.properties.feil.description });
  const ex = JSON.parse(readFileSync(new URL('../shared/schemas/eksempler/receipts-scan.json', import.meta.url), 'utf8'));
  assert.deepEqual(validate('api/receipts-scan.schema.json', ex), []);
  const failed = ex.pipeline.find((p) => p.status === 'failed');
  assert.ok(failed?.feil?.length, 'eksempelet viser et steg som feilet, med forklaring');
  assert.match(failed.feil[0], /^Totalen .* kr stemmer ikke med varelinjene .* kr$/);
});
