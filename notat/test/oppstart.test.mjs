import test from 'node:test';
import assert from 'node:assert/strict';
import { iconLayers, iconMotif, ICON_VARIANTS } from '../src/brand.mjs';
import { notatStart } from '../src/notatStart.mjs';
import { kurver, bevegelse, VARIGHET, VARIGHET_ROLIG, LAG_VARIGHET } from '../src/skjoldStart.mjs';

test('oppstarten bruker rygg, ark og alle fem originalstreker i riktig rekkefølge', () => {
  const lag = iconLayers(ICON_VARIANTS.b);
  assert.equal(lag.length,7);
  assert.equal(lag.join(''),iconMotif(ICON_VARIANTS.b));
  const html = notatStart();
  assert.deepEqual([...html.matchAll(/data-start="(\d+)"/g)].map(m=>Number(m[1])),[0,135,182,229,276,323,370]);
  assert.equal(html.match(/<rect /g).length,5);
  assert.ok(html.includes('SKJOLD <span>Notater</span>'));
});

const nær = (a, b, slingring = 0.0006) => assert.ok(Math.abs(a - b) <= slingring, `${a} er ikke ${b}`);

test('oppstarten varer 1350 ms, og 180 ms med redusert bevegelse, som i Studio', () => {
  assert.deepEqual([VARIGHET, VARIGHET_ROLIG, LAG_VARIGHET], [1350, 180, 305]);
  const html = notatStart();
  assert.ok(html.includes(',[1350,180,305])</script>'));
  assert.ok(html.includes("matchMedia('(prefers-reduced-motion: reduce)')"));
});

test('merket følger skalakurven i Studio: fra 0,65, litt over, på plass og svakt større i toningen', () => {
  nær(kurver.skala(0), 0.65);
  nær(kurver.skala(310), 1.045);
  nær(kurver.skala(486), 1);
  nær(kurver.skala(900), 1);
  nær(kurver.skala(1350), 1.08);
  // Verdier lest av originalen i Studio ved 155 og 398 ms
  nær(kurver.skala(155), 1.045 - 0.395 * 0.125);
  nær(kurver.skala(398), 1.045 - 0.045 * 0.5);
});

test('lagene går litt forbi og lander nøyaktig, og navnet og toningen holder tidene fra Studio', () => {
  assert.equal(kurver.forskyvning(0), 1);
  nær(kurver.forskyvning(1), 0, 1e-12);
  assert.ok(Math.min(...bevegelse().lag.map(l => l[1])) < -0.05);
  assert.equal(kurver.synlighet(0), 0);
  assert.equal(kurver.synlighet(1 / 3), 1);
  assert.deepEqual([kurver.tekst(459), kurver.tekst(756)], [0, 1]);
  assert.deepEqual([kurver.toning(1053), kurver.toning(1350)], [0, 1]);
  assert.deepEqual([kurver.toningRolig(0), kurver.toningRolig(180)], [0, 1]);
});

test('bildene som spilles starter og slutter riktig og går i stigende rekkefølge', () => {
  const b = bevegelse();
  for (const [navn, første, siste] of [['merke', 0.65, 1.08], ['tekst', 0, 1], ['toning', 1, 0], ['toningRolig', 1, 0]]) {
    const rad = b[navn];
    assert.deepEqual([rad[0][0], rad.at(-1)[0]], [0, 1], navn);
    nær(rad[0][1], første); nær(rad.at(-1)[1], siste);
    assert.ok(rad.every((r, i) => !i || r[0] > rad[i - 1][0]), navn);
  }
  assert.deepEqual(b.lag[0], [0, 1, 0]);
  nær(b.lag.at(-1)[1], 0); assert.equal(b.lag.at(-1)[2], 1);
});

test('aksenten er Studio-gullet i begge temaer, og gløden har originalens styrke', () => {
  const html = notatStart();
  assert.ok(html.includes('--navn:#d9a441;--glod:.12'));
  assert.ok(html.includes('--navn:#d9a441;--glod:.18'));
  assert.ok(html.includes('radial-gradient(closest-side,#d9a441,transparent)'));
});

// Innloggingen: utseendet følger Studio, og må tåle tema, trygge kanter, større tekst og redusert bevegelse.
test('innloggingen følger lyst og mørkt tema, trygge kanter, større tekst og redusert bevegelse', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../src/onboarding.css', import.meta.url), 'utf8');
  assert.ok(css.includes(':root[data-theme="light"] .onb {'));
  assert.ok(css.includes('@media (prefers-color-scheme: light) { :root[data-theme="system"] .onb {'));
  for (const kant of ['top', 'bottom', 'left', 'right']) assert.ok(css.includes(`env(safe-area-inset-${kant}, 0px)`), kant);
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'));
  assert.ok(css.includes('font: -apple-system-body'));
  // Ingen faste skriftstørrelser i innloggingens egne regler (den felles Skjold-knappen har sine egne).
  const egne = css.split('\n').filter(l => /^\s*\.(onb|fjord)|^\s+font/.test(l) && !l.startsWith('.skjold-'));
  assert.deepEqual(egne.filter(l => /font(-size)?:[^;]*\b\d+px/.test(l) && !l.includes('max(16px')), []);
  assert.ok(!css.includes('fjord.jpg'));
});

test('innloggingen bruker de samme kallene som før, og har ingen egen temabryter', async () => {
  const { readFile } = await import('node:fs/promises');
  const auth = await readFile(new URL('../src/Auth.jsx', import.meta.url), 'utf8');
  const lag = await readFile(new URL('../src/innlogging.mjs', import.meta.url), 'utf8');
  for (const sti of ['/api/setup', '/api/sso/config', 'økt.login(', '/api/sso/start', 'SKJOLD_START']) assert.ok(lag.includes(sti), sti);
  for (const kall of ['innlogging.loggInn(', 'innlogging.loggInnMedSso(', 'innlogging.hentOppsett(']) assert.ok(auth.includes(kall), kall);
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const ramme = await readFile(new URL('../src/Onboarding.jsx', import.meta.url), 'utf8');
  assert.ok(!/onb__tema|byttTema/.test(app + auth + ramme));
});
