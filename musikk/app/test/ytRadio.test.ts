import assert from 'node:assert/strict';
import test from 'node:test';
import { hentYtRadio, lesYtRadio } from '../src/ytRadio.ts';

const rad = (videoId: string, title: string, linje: string, tid = '3:05') => ({ playlistPanelVideoRenderer: {
  videoId, title: { runs: [{ text: title }] }, longBylineText: { runs: linje.split(/(?= • )/).map((text) => ({ text })) },
  lengthText: { runs: [{ text: tid }] }, thumbnail: { thumbnails: [{ url: 'https://lh3.googleusercontent.com/x=w60-h60-l90', width: 60 }, { url: 'https://lh3.googleusercontent.com/y=w120-h120-l90', width: 120 }] },
} });
const svar = { contents: { dypt: [{ contents: [rad('aaaaaaaaaaa', 'Første', 'Nordlys • Album • 2020'), rad('bbbbbbbbbbb', 'Andre', 'Liv & Ola • Album • 2021', '1:02:03'), rad('bbbbbbbbbbb', 'Andre', 'Liv'), rad('kort', 'Ugyldig', 'x')] }] } };

test('radioen gir sangene etter den du startet fra', () => {
  const r = lesYtRadio(svar, 'aaaaaaaaaaa');
  assert.equal(r.length, 1);
  assert.deepEqual(r[0], { id: 'youtube:bbbbbbbbbbb', sourceId: 'youtube', title: 'Andre', artist: 'Liv & Ola', durationMs: 3723000, coverId: 'https://lh3.googleusercontent.com/y=w544-h544-l90' });
  assert.deepEqual(lesYtRadio({}), []);
});

test('spør etter radio for sangen, uten innlogging', async () => {
  let o: RequestInit = {};
  const hent = (async (_: string, x: RequestInit) => { o = x; return new Response(JSON.stringify(svar)); }) as unknown as typeof fetch;
  assert.equal((await hentYtRadio('aaaaaaaaaaa', hent)).length, 1);
  assert.equal(JSON.parse(String(o.body)).playlistId, 'RDAMVMaaaaaaaaaaa');
  assert.equal(o.credentials, 'omit');
  await assert.rejects(hentYtRadio('aaaaaaaaaaa', (async () => new Response('', { status: 429 })) as unknown as typeof fetch));
});
