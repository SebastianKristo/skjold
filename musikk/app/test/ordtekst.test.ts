import test from 'node:test';
import assert from 'node:assert/strict';
import { harOrd, hentLrclib, hentUnison, lesUnison, velgTekst } from '../src/ordtekst.ts';

const ttml = (p: string) => `<?xml version="1.0"?><tt xmlns:ttm="x"><head><metadata><ttm:title>A</ttm:title></metadata></head><body><div>${p}</div></body></tt>`;
const svar = (lyrics: string, mer = {}) => ({ success: true, data: { videoId: '0123456789a', format: 'ttml', lyrics, submitter: { keyId: 'abc', displayName: 'Liv' }, ...mer } });
const hei = '<p begin="0:01.000"><span begin="1s" end="1.4s">Hei</span> <span begin="1400ms" end="00:00:02.050">d&amp;u</span><span ttm:role="x-bg"><span begin="1s" end="2s">(å)</span></span></p>';
const sang = { id: 'nd:1', title: 'En sang (Official Video)', artist: 'Liv - Topic', durationMs: 153000 };
const nett = (f: (url: URL) => unknown) => {
  const kall: URL[] = [];
  const hent = (async (u: string) => { kall.push(new URL(u)); const r = f(new URL(u)); return r === null ? new Response('', { status: 404 }) : Response.json(r); }) as typeof fetch;
  return { hent, kall };
};

test('leser ord, kor og linjer uten ordtider', () => {
  const l = lesUnison(svar(ttml(hei + '<p begin="5s" end="6s">Bare linje</p>')))!;
  assert.deepEqual(l.lines, [
    { text: 'Hei d&u', startMs: 1000, backing: '(å)', words: [{ startMs: 1000, endMs: 1400, text: 'Hei ' }, { startMs: 1400, endMs: 2050, text: 'd&u' }] },
    { startMs: 5000, text: 'Bare linje' },
  ]);
});

test('avviser ødelagt tekst, feil format og manglende kreditering', () => {
  for (const s of [svar('<tt><p></tt>'), svar('<!DOCTYPE a>' + hei), svar(ttml(hei), { format: 'lrc' }), svar(ttml(hei), { submitter: null }), null, {}]) assert.equal(lesUnison(s), null);
});

test('YouTube-nummeret først, så tittel med lengde', async () => {
  const n = nett((u) => (u.searchParams.has('v') ? null : svar(ttml(hei))));
  assert.ok(harOrd(await hentUnison({ ...sang, id: 'youtube:abcdefghijk' }, n.hent)));
  assert.equal(n.kall[0]!.searchParams.get('v'), 'abcdefghijk');
  assert.deepEqual(Object.fromEntries(n.kall[1]!.searchParams), { song: 'En sang', artist: 'Liv', duration: '153' });
  // Uten lengde kan ordene være fra en annen innspilling.
  assert.equal(await hentUnison({ ...sang, durationMs: undefined }, n.hent), null);
});

test('LRCLIB velger synkronisert tekst med riktig lengde', async () => {
  const n = nett(() => [{ duration: 200, syncedLyrics: '[00:01.00]Feil' }, { duration: 153, plainLyrics: 'Ren' }, { duration: 155, syncedLyrics: '[00:02.5]To\n[00:01.00]En' }]);
  assert.deepEqual((await hentLrclib(sang, n.hent))!.lines, [{ startMs: 1000, text: 'En' }, { startMs: 2500, text: 'To' }]);
});

test('gammel server gir linjer, telefonen henter ordene', async () => {
  const linjer = { synced: true, provider: 'lrclib' as const, lines: [{ startMs: 1, text: 'x' }] };
  const n = nett(() => svar(ttml(hei)));
  assert.equal((await velgTekst(sang, 'auto', async () => linjer, n.hent))!.provider, 'unison');
  const ingen = nett(() => null);
  assert.equal(await velgTekst(sang, 'auto', async () => linjer, ingen.hent), linjer);
  // Har serveren ordene, spør ikke telefonen.
  const medOrd = lesUnison(svar(ttml(hei)))!, n2 = nett(() => null);
  assert.equal(await velgTekst(sang, 'auto', async () => medOrd, n2.hent), medOrd);
  assert.equal(n2.kall.length, 0);
  // Valgt kilde er serverens sak.
  assert.equal(await velgTekst(sang, 'kilde', async () => linjer, n2.hent), linjer);
  assert.equal(n2.kall.length, 0);
});

test('uten server brukes Unison og så LRCLIB, og serverfeil vises bare når alt mangler', async () => {
  const n = nett((u) => (u.host === 'lrclib.net' ? [{ plainLyrics: 'Hei' }] : null));
  assert.equal((await velgTekst(sang, 'auto', null, n.hent))!.provider, 'lrclib');
  const ingen = nett(() => null);
  assert.equal(await velgTekst(sang, 'auto', null, ingen.hent), null);
  await assert.rejects(velgTekst(sang, 'auto', async () => { throw Error('nede'); }, ingen.hent), /nede/);
});
