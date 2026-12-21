// Tester for redigeringen (fargematrisen, beskjæringen) og datokapselen i visningen. Kjøres med npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  IDENTITET, NULL_JUSTERING, NULL_GEOMETRI, NY_REDIGERING, brukMatrise, dekkSkala, dragHjorne, erEndret, erIdentitet, etter,
  fargeMatrise, flyttUtsnitt, forholdTall, hjulVerdi, medStil, metningMatrise, orientert, roterVenstre, speilvend, svgTekst,
  transform, utdata, utsnittForForhold, exifRetting, raStorrelse, rettStorrelse,
} from '../src/redigering/justering.ts';
import { datoKapsel, telefonKapsel } from '../src/components/visning/datoKapsel.ts';

const naer = (a: number, b: number, msg?: string) => assert.ok(Math.abs(a - b) < 1e-3, `${msg ?? ''} ${a} ≈ ${b}`);

test('farger: ingen endring gir identitet', () => {
  assert.ok(erIdentitet(fargeMatrise(NULL_JUSTERING)));
  assert.deepEqual(etter(IDENTITET, IDENTITET), IDENTITET);
});

test('farger: eksponering, kontrast og metning gjør det de skal', () => {
  const lysere = brukMatrise(fargeMatrise({ ...NULL_JUSTERING, eksponering: 100 }), [0.25, 0.25, 0.25]);
  naer(lysere[0], 0.5, 'ett blendertrinn dobler');
  const kontrast = fargeMatrise({ ...NULL_JUSTERING, kontrast: 100 });
  naer(brukMatrise(kontrast, [0.5, 0.5, 0.5])[0], 0.5, 'midten står stille');
  assert.ok(brukMatrise(kontrast, [0.7, 0.7, 0.7])[0] > 0.7);
  const gra = brukMatrise(metningMatrise(0), [1, 0, 0]);
  naer(gra[0], gra[1]);
  naer(gra[1], gra[2]);
  const skygger = fargeMatrise({ ...NULL_JUSTERING, skygger: 100 });
  const mork = brukMatrise(skygger, [0.05, 0.05, 0.05])[0] - 0.05;
  const lys = brukMatrise(skygger, [0.95, 0.95, 0.95])[0] - 0.95;
  assert.ok(mork > lys, 'skygger løfter de mørke mest');
  const varm = brukMatrise(fargeMatrise({ ...NULL_JUSTERING, varme: 100 }), [0.5, 0.5, 0.5]);
  assert.ok(varm[0] > varm[2], 'varmere = mer rødt enn blått');
});

test('stiler: grafitt er gråtoner', () => {
  const m = fargeMatrise(medStil('grafitt'));
  const [r, g, b] = brukMatrise(m, [0.8, 0.2, 0.1]);
  naer(r, g);
  naer(g, b);
  assert.deepEqual(medStil('finnes-ikke'), NULL_JUSTERING);
});

test('beskjæring: forhold og utsnitt', () => {
  assert.deepEqual(orientert(400, 300, 1), { w: 300, h: 400 });
  assert.equal(forholdTall('fri', 1.5), null);
  assert.equal(forholdTall('original', 1.5), 1.5);
  naer(forholdTall('16:9', 1)!, 16 / 9);
  const k = utsnittForForhold(1, 400, 300);
  naer(k.w * 400, k.h * 300, 'kvadrat i piksler');
  naer(k.x, (1 - k.w) / 2);
  const bred = utsnittForForhold(16 / 9, 400, 300);
  assert.equal(bred.w, 1);
  naer((bred.w * 400) / (bred.h * 300), 16 / 9);
});

test('beskjæring: dra hjørner og flytt', () => {
  const u = dragHjorne({ x: 0, y: 0, w: 1, h: 1 }, 'nh', -0.2, -0.1, null, 100, 100);
  naer(u.w, 0.8);
  naer(u.h, 0.9);
  assert.equal(u.x, 0);
  const v = dragHjorne({ x: 0, y: 0, w: 1, h: 1 }, 'tv', 0.3, 0.3, null, 100, 100);
  naer(v.x, 0.3);
  naer(v.x + v.w, 1, 'motsatt hjørne står fast');
  const ikkeUt = dragHjorne({ x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, 'tv', -0.5, -0.5, null, 100, 100);
  naer(ikkeUt.x, 0);
  naer(ikkeUt.y, 0);
  const fast = dragHjorne({ x: 0, y: 0, w: 1, h: 1 }, 'nh', -0.5, 0, 1, 200, 100);
  naer((fast.w * 200) / (fast.h * 100), 1, 'forholdet holdes');
  const liten = dragHjorne({ x: 0, y: 0, w: 1, h: 1 }, 'nh', -5, -5, null, 100, 100);
  assert.ok(liten.w >= 0.08 && liten.h >= 0.08, 'aldri mindre enn minstemålet');
  const f = flyttUtsnitt({ x: 0.5, y: 0.5, w: 0.4, h: 0.4 }, 0.5, -1);
  naer(f.x, 0.6);
  naer(f.y, 0);
});

test('beskjæring: roter, speil, dekkskala og utdata', () => {
  const g = roterVenstre({ ...NULL_GEOMETRI, utsnitt: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 }, forhold: '16:9' });
  assert.equal(g.kvart, 3);
  assert.equal(g.forhold, '9:16');
  naer(g.utsnitt.w, 0.4);
  naer(g.utsnitt.y, 0.6);
  assert.equal(roterVenstre(roterVenstre(roterVenstre(roterVenstre(NULL_GEOMETRI)))).kvart, 0);
  const s = speilvend({ ...NULL_GEOMETRI, utsnitt: { x: 0.1, y: 0, w: 0.3, h: 1 } });
  assert.equal(s.speil, true);
  naer(s.utsnitt.x, 0.6);
  assert.equal(dekkSkala(100, 100, 0), 1);
  assert.ok(dekkSkala(400, 300, 10) > 1);
  assert.deepEqual(utdata(8000, 6000, NULL_GEOMETRI), { w: 4096, h: 3072 });
  assert.deepEqual(utdata(400, 300, { ...NULL_GEOMETRI, kvart: 1, utsnitt: { x: 0, y: 0, w: 0.5, h: 1 } }), { w: 150, h: 400 });
  assert.match(transform(400, 300, { ...NULL_GEOMETRI, kvart: 1, speil: true }), /rotate\(90\).*scale\(-1 1\)/);
});

test('redigering: endret, hjulet og svg-teksten', () => {
  assert.equal(erEndret(NY_REDIGERING), false);
  assert.equal(erEndret({ ...NY_REDIGERING, justering: { ...NULL_JUSTERING, lys: 3 } }), true);
  assert.equal(erEndret({ ...NY_REDIGERING, geometri: speilvend(NULL_GEOMETRI) }), true);
  assert.equal(hjulVerdi(0, -40, 4, -100, 100), 10, 'dra til venstre øker');
  assert.equal(hjulVerdi(0, 1000, 4, -100, 100), -100, 'stopper ved grensen');
  assert.equal(hjulVerdi(20, 76, 4, -100, 100), 0, 'snapper til 0');
  const svg = svgTekst('data:x"y', 400, 300, { ...NY_REDIGERING, justering: { ...NULL_JUSTERING, kontrast: 20, vignett: 50, skarphet: 40 } }, { w: 400, h: 300 });
  assert.match(svg, /feColorMatrix/);
  assert.match(svg, /feComposite/);
  assert.match(svg, /radialGradient/);
  assert.match(svg, /data:x&quot;y/);
  assert.doesNotMatch(svgTekst('a', 4, 3, NY_REDIGERING, { w: 4, h: 3 }), /filter/);
});

test('visning: datokapselen', () => {
  const na = new Date(2026, 10, 30, 20, 0);
  assert.deepEqual(datoKapsel(new Date(2026, 10, 30, 17, 48).toISOString(), na), { dag: 'I dag', tid: '17:48' });
  assert.equal(datoKapsel(new Date(2026, 10, 29, 9, 5).toISOString(), na).dag, 'I går');
  assert.deepEqual(datoKapsel(new Date(2026, 10, 19, 12, 1).toISOString(), na), { dag: '19. nov. 2026', tid: '12:01' });
  assert.deepEqual(datoKapsel('tull', na), { dag: '', tid: '' });
});

// Bruk en SVG-transform (translate, rotate, scale) på et punkt.
function bruk(t: string, [x, y]: [number, number]): [number, number] {
  const deler = [...t.matchAll(/(\w+)\(([^)]*)\)/g)].map((m) => ({ f: m[1], a: m[2].trim().split(/[\s,]+/).map(Number) }));
  let p: [number, number] = [x, y];
  for (const d of deler.reverse()) {
    if (d.f === 'translate') p = [p[0] + d.a[0], p[1] + (d.a[1] ?? 0)];
    else if (d.f === 'scale') p = [p[0] * d.a[0], p[1] * (d.a[1] ?? d.a[0])];
    else if (d.f === 'rotate') {
      const r = (d.a[0] * Math.PI) / 180;
      p = [p[0] * Math.cos(r) - p[1] * Math.sin(r), p[0] * Math.sin(r) + p[1] * Math.cos(r)];
    }
  }
  return [Math.round(p[0] * 1000) / 1000 + 0, Math.round(p[1] * 1000) / 1000 + 0];
}

test('exif: rå piksler rettes opp', () => {
  // Orientering 6: rå 4 × 3 (liggende), står rett som 3 × 4. Rått øverst til venstre havner øverst til høyre.
  const t6 = transform(3, 4, NULL_GEOMETRI, exifRetting(6));
  assert.deepEqual(bruk(t6, [0, 0]), [3, 0]);
  assert.deepEqual(bruk(t6, [4, 3]), [0, 4]);
  assert.deepEqual(raStorrelse(3, 4, exifRetting(6)), { w: 4, h: 3 });
  // Orientering 8: rått øverst til venstre havner nederst til venstre.
  assert.deepEqual(bruk(transform(3, 4, NULL_GEOMETRI, exifRetting(8)), [0, 0]), [0, 4]);
  // Orientering 3: snudd.
  assert.deepEqual(bruk(transform(4, 3, NULL_GEOMETRI, exifRetting(3)), [0, 0]), [4, 3]);
  // Orientering 5 (transponert): x og y bytter plass.
  assert.deepEqual(bruk(transform(3, 4, NULL_GEOMETRI, exifRetting(5)), [4, 1]), [1, 4]);
  // Uten orientering er det det samme som før.
  assert.equal(transform(4, 3, NULL_GEOMETRI, exifRetting(1)), transform(4, 3, NULL_GEOMETRI));
});

test('exif: brukerens rotasjon og speiling kommer etter rettingen', () => {
  // Samme punkt i det rette bildet skal havne samme sted, enten bildet var rått eller rett fra før.
  // Rått (0,0) er rett (3,0) for orientering 6, og rått (4,3) er rett (0,4).
  const geos = [NULL_GEOMETRI, speilvend(NULL_GEOMETRI), roterVenstre(NULL_GEOMETRI), roterVenstre(speilvend(NULL_GEOMETRI)), { ...NULL_GEOMETRI, kvart: 2 as const, speil: true }];
  for (const g of geos) {
    assert.deepEqual(bruk(transform(3, 4, g, exifRetting(6)), [0, 0]), bruk(transform(3, 4, g), [3, 0]), JSON.stringify(g));
    assert.deepEqual(bruk(transform(3, 4, g, exifRetting(6)), [4, 3]), bruk(transform(3, 4, g), [0, 4]), JSON.stringify(g));
  }
});

test('exif: målt størrelse snus til samme form som forhåndsvisningen', () => {
  assert.deepEqual(rettStorrelse({ w: 4032, h: 3024 }, { w: 1080, h: 1440 }), { w: 3024, h: 4032 });
  assert.deepEqual(rettStorrelse({ w: 3024, h: 4032 }, { w: 1080, h: 1440 }), { w: 3024, h: 4032 });
  assert.deepEqual(rettStorrelse({ w: 1000, h: 1000 }, { w: 1080, h: 1440 }), { w: 1000, h: 1000 });
});

test('iPad viser hele måneden og tar med årstallet for eldre bilder', () => {
  const na = new Date(2026, 11, 19);
  assert.deepEqual(datoKapsel(new Date(2026, 11, 12, 23, 18).toISOString(), na, true), { dag: '12. desember', tid: '23:18' });
  assert.equal(datoKapsel(new Date(2025, 8, 7).toISOString(), na, true).dag, '7. september 2025');
});

test('iPhone viser sted over dato, og dato over klokkeslett uten sted', () => {
  const iso = new Date(2024, 7, 7, 13, 32).toISOString();
  const na = new Date(2026, 11, 20);
  assert.deepEqual(telefonKapsel(iso, ' Oslo - Skøyen ', na), { dag: 'Oslo - Skøyen', tid: '7. august 2024  13:32' });
  assert.deepEqual(telefonKapsel(iso, ' ', na), { dag: '7. august 2024', tid: '13:32' });
});

import { angre, endre, gjenta, type Historikk } from '../src/redigering/historikk.ts';

test('Ett drag er ett angresteg, og en ny endring forkaster det som kan gjøres om', () => {
  const h: Historikk = { foer: [], naa: NY_REDIGERING, etter: [] };
  const a = endre(h, { ...h.naa, justering: medStil('klar') });
  const b = endre(a, { ...a.naa, geometri: { ...NULL_GEOMETRI, vinkel: 3 } }, 1);
  const c = endre(b, { ...b.naa, geometri: { ...NULL_GEOMETRI, vinkel: 7 } }, 1);
  assert.equal(angre(c).naa, a.naa);
  assert.equal(gjenta(angre(c)).naa, c.naa);
  assert.equal(endre(angre(c), NY_REDIGERING).etter.length, 0);
});

test('Nye sideforhold holder seg innenfor bildet og snus ved rotasjon', () => {
  for (const forhold of ['5:4', '4:5', '2:3'] as const) {
    const ratio = forholdTall(forhold, 1)!;
    const utsnitt = utsnittForForhold(ratio, 1200, 800);
    assert.ok(Math.abs(utsnitt.w * 1200 / (utsnitt.h * 800) - ratio) < 1e-6);
    const ny = roterVenstre({ ...NULL_GEOMETRI, utsnitt, forhold });
    assert.equal(forholdTall(ny.forhold, 1), 1 / ratio);
  }
});
