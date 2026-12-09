// Kjør: node --experimental-strip-types --test test/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_AGE_MS, MAX_SAVED, RECOVER_DELAYS, parseSaved, resumeQueue, snapshot } from '../src/playerSession.ts';
import type { Track } from '../src/types.ts';

const who = { server: 'https://musikk.eksempel.no', user: 1 };
const track = (i: number, extra: Partial<Track> = {}): Track => ({ id: `navidrome:s-${i}`, title: `Sang ${i}`, artist: 'Artist', durationMs: 200_000, ...extra }) as Track;

test('køen og plassen lagres og leses tilbake (ny sideinnlasting gir «Fortsett» i stedet for tom spiller)', () => {
  const queue = [track(1), track(2), track(3)];
  const snap = snapshot({ queue, index: 1, positionSec: 73.6, context: 'playlist:p1' }, who, 1000);
  assert.ok(snap);
  const back = parseSaved(JSON.stringify(snap), who, 2000);
  assert.ok(back);
  assert.equal(back.index, 1);
  assert.equal(back.queue[back.index]!.title, 'Sang 2');
  assert.equal(back.positionSec, 73);
  assert.equal(back.context, 'playlist:p1');
});

test('ingenting lagres når ingenting spilles', () => {
  assert.equal(snapshot({ queue: [], index: -1, positionSec: 0, context: null }, who), null);
  assert.equal(snapshot({ queue: [track(1)], index: 3, positionSec: 0, context: null }, who), null);
});

test('lange køer kortes ned rundt sangen som spilles', () => {
  const queue = Array.from({ length: 1000 }, (_, i) => track(i));
  const snap = snapshot({ queue, index: 600, positionSec: 10, context: null }, who)!;
  assert.equal(snap.queue.length, MAX_SAVED);
  assert.equal(snap.queue[snap.index]!.id, 'navidrome:s-600');
  const end = snapshot({ queue, index: 999, positionSec: 10, context: null }, who)!;
  assert.equal(end.queue[end.index]!.id, 'navidrome:s-999');
});

test('en annen bruker eller server, gamle eller ødelagte data gir ingen «Fortsett»', () => {
  const raw = JSON.stringify(snapshot({ queue: [track(1)], index: 0, positionSec: 5, context: null }, who, 1000));
  assert.equal(parseSaved(raw, { ...who, user: 2 }, 2000), null);
  assert.equal(parseSaved(raw, { ...who, server: 'https://annen.eksempel.no' }, 2000), null);
  assert.equal(parseSaved(raw, who, 1000 + MAX_AGE_MS + 1), null);
  assert.equal(parseSaved('{ikke json', who), null);
  assert.equal(parseSaved(JSON.stringify({ v: 1, queue: [track(1)], index: 4, at: 1000, ...who }), who, 2000), null);
  assert.equal(parseSaved(null, who), null);
});

test('fortsett: samme sted i sangen, men fra starten når den nesten var ferdig', () => {
  const mid = parseSaved(JSON.stringify(snapshot({ queue: [track(1)], index: 0, positionSec: 120, context: null }, who, 1000)), who, 2000)!;
  assert.equal(resumeQueue(mid).startAt, 120);
  const nearEnd = parseSaved(JSON.stringify(snapshot({ queue: [track(1)], index: 0, positionSec: 198, context: null }, who, 1000)), who, 2000)!;
  assert.equal(resumeQueue(nearEnd).startAt, 0);
});

test('podkaster: den gamle plassen fra serveren tas bort, så det ikke hoppes to ganger', () => {
  const ep = track(9, { durationMs: 3_600_000, podcast: { feedUrl: 'https://pod.eksempel.no/feed', guid: 'g1', resumeSec: 30 } });
  const s = parseSaved(JSON.stringify(snapshot({ queue: [ep], index: 0, positionSec: 600, context: null }, who, 1000)), who, 2000)!;
  const r = resumeQueue(s);
  assert.equal(r.queue[0]!.podcast!.resumeSec, undefined);
  assert.equal(r.startAt, 600);
});

test('nye forsøk på strømmen kommer med økende pause og gir opp etter noen minutter', () => {
  for (let i = 1; i < RECOVER_DELAYS.length; i++) assert.ok(RECOVER_DELAYS[i]! >= RECOVER_DELAYS[i - 1]!);
  const total = RECOVER_DELAYS.reduce((a, b) => a + b, 0);
  assert.ok(total >= 60_000 && total <= 10 * 60_000);
});
