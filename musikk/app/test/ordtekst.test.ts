import test from 'node:test';
import assert from 'node:assert/strict';
import { harOrd, hentLrclib, hentUnison, lesUnison, velgTekst, anslaaOrd, ferskTekst, kanLagres, lesLyricsfile, lesLyricsPlus, renTittel, utgave } from '../src/ordtekst.ts';

const ttml = (p: string) => `<?xml version="1.0"?><tt xmlns:ttm="x"><head><metadata><ttm:title>A</ttm:title></metadata></head><body><div>${p}</div></body></tt>`;
const svar = (lyrics: string, mer = {}) => ({ success: true, data: { videoId: '0123456789a', format: 'ttml', lyrics, submitter: { keyId: 'abc', displayName: 'Liv' }, ...mer } });
const hei = '<p begin="0:01.000"><span begin="1s" end="1.4s">Hei</span> <span begin="1400ms" end="00:00:02.050">d&amp;u</span><span ttm:role="x-bg"><span begin="1s" end="2s">(å)</span></span></p>';
const sang = { id: 'nd:1', title: 'En sang (Official Video)', artist: 'Liv - Topic', durationMs: 153000 };
const nett = (f: (url: URL) => unknown) => {
  const kall: URL[] = [];
  const hent = (async (u: string) => { kall.push(new URL(u)); const r = await f(new URL(u)); return r === null ? new Response('', { status: 404 }) : Response.json(r); }) as typeof fetch;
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

const pluss = (o: object = {}) => ({ type: 'Word', metadata: { totalDuration: '2:33.100' }, lyrics: [
  { time: 2000, duration: 900, text: 'ja da (å ja)', syllabus: [{ time: 2000, duration: 300, text: 'ja ' }, { time: 2300, duration: 300, text: 'da ' }, { time: 2400, duration: 300, text: '(å ', isBackground: true }, { time: 2700, duration: 200, text: 'ja)', isBackground: true }] },
  { time: 1000, duration: 800, text: 'Hei verden', syllabus: [{ time: 1000, duration: 300, text: 'Hei ' }, { time: 1300, duration: 200, text: 'ver' }, { time: 1500, duration: 300, text: 'den' }] },
], ...o });

test('LyricsPlus: stavelser samles til ord, kor for seg, og feil lengde avvises', () => {
  const l = lesLyricsPlus(pluss(), 153_000)!;
  assert.equal(l.provider, 'lyricsplus');
  assert.deepEqual(l.lines.map((x) => [x.startMs, x.text, x.backing]), [[1000, 'Hei verden', undefined], [2000, 'ja da', 'å ja']]);
  assert.deepEqual(l.lines[0]!.words![1], { startMs: 1300, endMs: 1800, text: 'verden', parts: [{ startMs: 1300, endMs: 1500, length: 3 }, { startMs: 1500, endMs: 1800, length: 3 }] });
  // En annen innspilling, eller et svar uten lengde, kan være feil sang.
  for (const feil of [pluss({ metadata: { totalDuration: '3:10.000' } }), pluss({ metadata: {} }), { error: {} }, null]) assert.equal(lesLyricsPlus(feil, 153_000), null);
  assert.equal(lesLyricsPlus(pluss(), undefined), null);
  assert.equal(lesLyricsPlus(pluss({ type: 'Line', metadata: { totalDuration: 153.1 }, lyrics: [{ time: 5, duration: 9, text: 'Bare linje' }] }), 153_000)!.lines[0]!.words, undefined);
});

test('kildene spørres samtidig, og ord går foran linjer', async () => {
  const treg = (ms: number, v: unknown) => new Promise((r) => setTimeout(() => r(v), ms));
  // LRCLIB svarer først, men LyricsPlus har ordene.
  const n = nett((u) => (u.host === 'lrclib.net' ? [{ duration: 153, syncedLyrics: '[00:01.00]En' }] : u.host.startsWith('lyricsplus') ? treg(30, pluss()) : null));
  assert.equal((await velgTekst(sang, 'auto', null, n.hent))!.provider, 'lyricsplus');
  // Kommer ordene for sent, brukes linjene.
  const sen = nett((u) => (u.host === 'lrclib.net' ? [{ duration: 153, syncedLyrics: '[00:01.00]En' }] : u.host.startsWith('lyricsplus') ? treg(200, pluss()) : null));
  assert.equal((await velgTekst(sang, 'auto', null, sen.hent, { ord: 10, linjer: 40, server: 10 }))!.provider, 'lrclib');
  // Unison er sikrest og får en kort frist til å slå LyricsPlus.
  const begge = nett((u) => (u.host.startsWith('unison') ? treg(25, svar(ttml(hei))) : u.host.startsWith('lyricsplus') ? pluss() : null));
  assert.equal((await velgTekst(sang, 'auto', null, begge.hent))!.provider, 'unison');
  // En treg server holder ikke igjen tekstkildene.
  const tregServer = () => treg(150, null) as Promise<null>;
  const t0 = Date.now();
  assert.equal((await velgTekst(sang, 'auto', tregServer, nett((u) => (u.host.startsWith('lyricsplus') ? pluss() : null)).hent, { ord: 10, linjer: 2500, server: 10 }))!.provider, 'lyricsplus');
  assert.ok(Date.now() - t0 < 120);
  assert.equal((await velgTekst(sang, 'lyricsplus', null, n.hent))!.provider, 'lyricsplus');
});

test('tekst der alle linjer står på samme tid, er ikke synkronisert', async () => {
  const n = nett(() => [{ duration: 153, syncedLyrics: '[00:00.00]En\n[00:00.00]To\n[00:00.00]Tre' }]);
  assert.deepEqual(await hentLrclib(sang, n.hent), { provider: 'lrclib', synced: false, lines: [{ text: 'En' }, { text: 'To' }, { text: 'Tre' }] });
  assert.equal(renTittel('Sang (Remastered 2009) [Live] | Kanal'), 'Sang');
});

test('anslåtte ordtider: lange ord får mer tid, og linja slutter før den neste', () => {
  const l = anslaaOrd({ synced: true, provider: 'lrclib', lines: [{ startMs: 1000, text: 'Jeg elsker sommerferien' }, { startMs: 2000, text: '' }, { startMs: 3000, text: 'Slutt' }] });
  assert.equal(l.gjettet, true);
  const ord = l.lines[0]!.words!;
  assert.deepEqual(ord.map((o) => o.text), ['Jeg ', 'elsker ', 'sommerferien']);
  assert.equal(ord[0]!.startMs, 1000);
  assert.ok(ord[2]!.endMs - ord[2]!.startMs > ord[0]!.endMs - ord[0]!.startMs);
  assert.ok(ord[2]!.endMs <= 1000 + 1000 * 0.85 + 1);
  assert.equal(l.lines[1]!.words, undefined);
  // Ekte ordtider og usynkronisert tekst røres ikke.
  const ekte = lesUnison(svar(ttml(hei)))!;
  assert.equal(anslaaOrd(ekte), ekte);
  const ren = { synced: false, lines: [{ text: 'a b' }] };
  assert.equal(anslaaOrd(ren), ren);
});

test('lagret tekst: ord huskes lenger enn linjer, og bibliotekets tekst lagres ikke', () => {
  const ord = lesUnison(svar(ttml(hei)))!, linjer = { synced: true, provider: 'lrclib' as const, lines: [{ startMs: 1, text: 'x' }] };
  const dag = 86_400_000;
  assert.equal(ferskTekst({ id: 'a', at: 0, lyrics: ord }, 29 * dag), true);
  assert.equal(ferskTekst({ id: 'a', at: 0, lyrics: ord }, 31 * dag), false);
  assert.equal(ferskTekst({ id: 'a', at: 0, lyrics: linjer }, 8 * dag), false);
  assert.equal(ferskTekst({ id: 'a', at: 5, lyrics: linjer }, 1), false);
  assert.equal(kanLagres(ord), true);
  assert.equal(kanLagres(anslaaOrd(linjer)), false);
  assert.equal(kanLagres({ ...linjer, provider: 'egen' }), false);
  assert.equal(kanLagres(null), false);
});

const yaml = `version: "1.0"
metadata:
  title: En sang
  duration_ms: 153000
lines:
- text: "Hei verden, "
  start_ms: 1000
  end_ms: 2000
  words:
  - text: "Hei "
    start_ms: 1000
    end_ms: 1300
  - text: ver
    start_ms: 1300
    end_ms: 1500
  - text: "den, "
    start_ms: 1500
    end_ms: 2000
- text: 'Det''s bra'
  start_ms: 3000
  end_ms: 4000
  words:
  - text: "Feil "
    start_ms: 3000
    end_ms: 3500
`;

test('LRCLIB med ordtider: stavelser samles, og ord som ikke stemmer med linja, droppes', async () => {
  const l = lesLyricsfile(yaml)!;
  assert.deepEqual(l[0]!.words!.map((o) => [o.text, o.startMs, o.endMs]), [['Hei ', 1000, 1300], ['verden, ', 1300, 2000]]);
  assert.deepEqual(l[1], { startMs: 3000, text: "Det's bra" });
  for (const feil of [yaml.replace('"1.0"', '"2.0"'), yaml.replace('start_ms: 1300', 'start_ms: &a 1300'), 'lines: []', null, 5]) assert.equal(lesLyricsfile(feil), null);
  // Treffet med ordtider går foran et som ligger nærmere i lengde, og det nøyaktige oppslaget sparer søket.
  const n = nett((u) => (u.pathname.endsWith('/get') ? null : [{ duration: 153, syncedLyrics: '[00:01.00]Linje' }, { duration: 155, hasWordSync: true, syncedLyrics: '[00:01.00]Hei verden,', lyricsfile: yaml }]));
  assert.equal(harOrd(await hentLrclib(sang, n.hent)), true);
  const presis = nett((u) => (u.pathname.endsWith('/get') ? { duration: 153, hasWordSync: true, syncedLyrics: '[00:01.00]Hei', lyricsfile: yaml } : []));
  assert.equal(harOrd(await hentLrclib(sang, presis.hent)), true);
  assert.equal(presis.kall.length, 1);
  // Ødelagt fil gir linjetidene.
  const odelagt = nett(() => [{ duration: 153, hasWordSync: true, syncedLyrics: '[00:01.00]Linje', lyricsfile: 'tull' }]);
  assert.deepEqual((await hentLrclib(sang, odelagt.hent))!.lines, [{ startMs: 1000, text: 'Linje' }]);
});

test('tekst fra en annen utgave (remiks, konsert) brukes ikke', async () => {
  assert.equal(utgave('En sang (Live at Rockefeller) [Remix]'), 'live remix');
  assert.equal(utgave('Alive'), '');
  const n = nett((u) => (u.pathname.endsWith('/get') ? null : [{ trackName: 'En sang (Live)', duration: 153, syncedLyrics: '[00:01.00]Konsert' }, { trackName: 'En sang', duration: 155, syncedLyrics: '[00:02.00]Studio' }]));
  assert.deepEqual((await hentLrclib(sang, n.hent))!.lines, [{ startMs: 2000, text: 'Studio' }]);
});
