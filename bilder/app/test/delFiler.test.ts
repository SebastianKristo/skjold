// «Del» med selve filene: filnavn, typer og fremdrift (src/delFilerLogikk.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  delingsnavn, endelseFraMime, felles, filnavnFraHode, fremdriftTekst, gamleMapper, medParam, mimeFraNavn, rensMime, trygtNavn, uniktNavn,
} from '../src/delFilerLogikk.ts';

test('filnavnet i Content-Disposition', () => {
  assert.equal(filnavnFraHode(`attachment; filename*=UTF-8''IMG_%C3%98ya%201.HEIC`), 'IMG_Øya 1.HEIC');
  assert.equal(filnavnFraHode('attachment; filename="ferie.jpg"'), 'ferie.jpg');
  assert.equal(filnavnFraHode('attachment; filename=ferie.jpg'), 'ferie.jpg');
  assert.equal(filnavnFraHode('inline'), null);
  assert.equal(filnavnFraHode(null), null);
});

test('trygge filnavn', () => {
  assert.equal(trygtNavn('mappe/undermappe/IMG_1.jpg'), 'IMG_1.jpg');
  assert.equal(trygtNavn('a:b*c?.png'), 'a_b_c_.png');
  assert.equal(trygtNavn('', 'video-3'), 'video-3');
  assert.equal(trygtNavn('..skjult.jpg'), 'skjult.jpg');
  const langt = trygtNavn(`${'x'.repeat(300)}.jpeg`);
  assert.equal(langt.length, 120);
  assert.ok(langt.endsWith('.jpeg'));
});

test('endelsen passer typen, så delingsarket kjenner igjen filen', () => {
  assert.equal(delingsnavn('IMG_1.HEIC', 'image/heic'), 'IMG_1.HEIC');
  assert.equal(delingsnavn('IMG_1.jpeg', 'image/jpeg'), 'IMG_1.jpeg');
  // Reserven (forhåndsvisningen) er webp, videoen for avspilling mp4.
  assert.equal(delingsnavn('IMG_1.HEIC', 'image/webp'), 'IMG_1.webp');
  assert.equal(delingsnavn(null, 'video/mp4', 'video-2'), 'video-2.mp4');
  assert.equal(delingsnavn('uten', null), 'uten');
});

test('like navn blir unike', () => {
  const brukt = new Set<string>();
  assert.equal(uniktNavn('IMG.jpg', brukt), 'IMG.jpg');
  assert.equal(uniktNavn('img.JPG', brukt), 'img (2).JPG');
  assert.equal(uniktNavn('IMG.jpg', brukt), 'IMG (3).jpg');
  assert.equal(uniktNavn('README', brukt), 'README');
  assert.equal(uniktNavn('README', brukt), 'README (2)');
});

test('typer', () => {
  assert.equal(rensMime('image/jpeg; charset=binary'), 'image/jpeg');
  assert.equal(rensMime('tull'), null);
  assert.equal(endelseFraMime('video/quicktime'), 'mov');
  assert.equal(mimeFraNavn('a.MOV'), 'video/quicktime');
  assert.equal(mimeFraNavn('a.dng'), 'image/x-adobe-dng');
  assert.equal(felles(['image/jpeg', 'image/jpeg']), 'image/jpeg');
  assert.equal(felles(['image/jpeg', 'image/heic']), 'image/*');
  assert.equal(felles(['image/jpeg', 'video/mp4']), '*/*');
  assert.equal(felles(['image/jpeg', null]), '*/*');
});

test('fremdrift', () => {
  assert.equal(fremdriftTekst(0, 1), 'Gjør klar bildet …');
  assert.equal(fremdriftTekst(0, 12), 'Gjør klar 1 av 12 …');
  assert.equal(fremdriftTekst(2, 12), 'Gjør klar 3 av 12 …');
  assert.equal(fremdriftTekst(12, 12), 'Gjør klar 12 av 12 …');
});

test('adresser og opprydding', () => {
  assert.equal(medParam('https://x/a/original', 'download=true'), 'https://x/a/original?download=true');
  assert.equal(medParam('https://x/a/original?t=1', 'download=true'), 'https://x/a/original?t=1&download=true');
  const naa = 10_000_000;
  assert.deepEqual(gamleMapper(['9999000', '1000', 'rot/'], naa, 60_000), ['1000', 'rot/']);
});
