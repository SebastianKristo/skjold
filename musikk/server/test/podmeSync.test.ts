import { describe, expect, it } from 'vitest';
import { Db } from '../src/db.js';
import { PodmeClient, podmeProgress, podmeTime } from '../src/podme.js';
import { importPodmeProgress, pushPendingPodme, pushPodmeProgress } from '../src/podmeSync.js';

/** Falsk Podme-API: husker kallene, og kan svare med feil. */
function fakePodme(opts: { fail?: number; episodes?: Record<string, unknown>[] } = {}) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const state = { fail: opts.fail ?? 0 };
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(input));
    const path = u.pathname.replace('/mobile/api/', '');
    calls.push({ method: init?.method ?? 'GET', path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (state.fail) return new Response('feil', { status: state.fail });
    if (path.startsWith('v2/episodes/podcast/')) return Response.json(Number(u.searchParams.get('page')) ? [] : opts.episodes ?? []);
    return new Response(null, { status: 200 });
  }) as typeof fetch;
  // Gyldig innlogging fra før, så testene ikke går via Schibsted.
  const store = { load: () => ({ access_token: 'tok', refresh_token: 'ref', expiration_time: Date.now() / 1000 + 3600 }), save: () => undefined };
  return { client: new PodmeClient('a@eksempel.no', 'pw', store, fetchImpl), calls, state };
}

describe('Podme-fremdrift (kartlegging)', () => {
  it('leser plass, hørt og tidspunkt slik Podme sender dem', () => {
    // Som i podme_api sine testdata: sju desimaler i tidspunktet.
    const p = podmeProgress({ id: 1, currentSpot: '00:10:31', currentSpotSec: 631, hasPlayed: true, hasCompleted: false, playInfoUpdatedAt: '2024-10-10T10:28:11.7241554+00:00' }, 4298);
    expect(p).toEqual({ positionSec: 631, durationSec: 4298, completed: false, updatedAt: '2024-10-10T10:28:11.724Z' });
    // Hørt ferdig: plassen settes til slutten.
    expect(podmeProgress({ currentSpotSec: 10, hasCompleted: true, playInfoUpdatedAt: '2024-10-10T10:00:00Z' }, 600)).toMatchObject({ positionSec: 600, completed: true });
  });

  it('aldri spilt («0001-01-01») gir ingen fremdrift, og uten tidspunkt vinner den aldri', () => {
    expect(podmeTime('0001-01-01T12:00:00+00:00')).toBeNull();
    expect(podmeProgress({ currentSpotSec: 0, hasCompleted: false, hasPlayed: false, playInfoUpdatedAt: '0001-01-01T12:00:00+00:00' })).toBeNull();
    expect(podmeProgress({ currentSpotSec: 300 })?.updatedAt).toBe('1970-01-01T00:00:00.000Z');
  });

  it('tar med «ikke hørt» satt i Podme-appen (tidspunkt, men ingen plass)', () => {
    expect(podmeProgress({ currentSpotSec: 0, hasPlayed: false, hasCompleted: false, playInfoUpdatedAt: '2026-12-01T10:00:00Z' }, 600))
      .toEqual({ positionSec: 0, durationSec: 600, completed: false, updatedAt: '2026-12-01T10:00:00.000Z' });
  });
});

describe('Podme-fremdrift (lagring og synk)', () => {
  const ep = (progress: { positionSec: number; completed?: boolean; updatedAt: string }) =>
    ({ guid: 'podme-55', feedUrl: 'podme:7', progress: { durationSec: 2530, completed: false, ...progress } });

  it('lagrer det du hører her, og husker om det er sendt til Podme', () => {
    const db = new Db(':memory:');
    const at = db.savePodcastProgress(1, { guid: 'podme-55', feedUrl: 'podme:7', positionSec: 900, durationSec: 2530, synced: false });
    expect(db.podcastProgress(1, 'podme:7')['podme-55']).toMatchObject({ positionSec: 900, completed: false, updatedAt: at });
    expect(db.unsyncedPodcastProgress(1, 'podme:').map((p) => p.guid)).toEqual(['podme-55']);
    // RSS-podkaster skal ikke til Podme.
    db.savePodcastProgress(1, { guid: 'ep-1', feedUrl: 'https://pod.eksempel.no/feed.xml', positionSec: 60 });
    expect(db.unsyncedPodcastProgress(1, 'podme:')).toHaveLength(1);
    // Mindre enn ett minutt igjen = hørt.
    db.savePodcastProgress(1, { guid: 'podme-56', feedUrl: 'podme:7', positionSec: 2500, durationSec: 2530 });
    expect(db.podcastProgress(1)['podme-56'].completed).toBe(true);
  });

  it('det nyeste vinner: Podme overstyrer eldre fremdrift her, men ikke nyere', () => {
    const db = new Db(':memory:');
    // Ingenting her fra før: Podme tas inn, med tidspunktet fra Podme.
    expect(importPodmeProgress(db, 1, [ep({ positionSec: 300, updatedAt: '2026-12-01T10:00:00.000Z' })])).toBe(1);
    expect(db.podcastProgress(1)['podme-55']).toMatchObject({ positionSec: 300, updatedAt: '2026-12-01T10:00:00.000Z' });
    // Hørt videre her (nå): et eldre svar fra Podme endrer ingenting.
    db.savePodcastProgress(1, { guid: 'podme-55', feedUrl: 'podme:7', positionSec: 900, durationSec: 2530, synced: false });
    expect(importPodmeProgress(db, 1, [ep({ positionSec: 300, updatedAt: '2026-12-01T10:00:00.000Z' })])).toBe(0);
    expect(db.podcastProgress(1)['podme-55'].positionSec).toBe(900);
    expect(db.unsyncedPodcastProgress(1, 'podme:')).toHaveLength(1);
    // Hørt ferdig i Podme-appen senere: det tas inn, og venter ikke lenger på å sendes.
    const later = new Date(Date.now() + 60_000).toISOString();
    expect(importPodmeProgress(db, 1, [ep({ positionSec: 2530, completed: true, updatedAt: later })])).toBe(1);
    expect(db.podcastProgress(1)['podme-55']).toMatchObject({ positionSec: 2530, completed: true, updatedAt: later });
    expect(db.unsyncedPodcastProgress(1, 'podme:')).toHaveLength(0);
    // Uten tidspunkt fra Podme (1970) vinner den aldri over noe som finnes her.
    expect(importPodmeProgress(db, 1, [ep({ positionSec: 5, updatedAt: new Date(0).toISOString() })])).toBe(0);
    expect(importPodmeProgress(db, 1, [{ guid: 'podme-57', feedUrl: 'podme:7', progress: null }])).toBe(0);
  });

  it('sender plassen til Podme og merker den som sendt', async () => {
    const db = new Db(':memory:');
    const { client, calls } = fakePodme();
    const at = db.savePodcastProgress(1, { guid: 'podme-55', feedUrl: 'podme:7', positionSec: 900.4, durationSec: 2530, synced: false });
    await pushPodmeProgress(db, client, 1, { guid: 'podme-55', feedUrl: 'podme:7', positionSec: 900.4, durationSec: 2530, completed: false, updatedAt: at });
    expect(calls).toEqual([{ method: 'POST', path: 'v3/episodes/player-update', body: { episodeId: 55, currentSpotSec: 900, playMode: null, playAction: null } }]);
    expect(db.unsyncedPodcastProgress(1, 'podme:')).toHaveLength(0);
  });

  it('hørt ferdig → plassen og «completed»; satt tilbake → «uncompleted» og plass 0', async () => {
    const db = new Db(':memory:');
    const { client, calls } = fakePodme();
    await pushPodmeProgress(db, client, 1, { guid: 'podme-55', feedUrl: 'podme:7', positionSec: 2530, durationSec: 2530, completed: true, updatedAt: 'x' });
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST v3/episodes/player-update', 'PATCH v2/episodes/55/completed']);
    calls.length = 0;
    await pushPodmeProgress(db, client, 1, { guid: 'podme-55', feedUrl: 'podme:7', positionSec: 0, durationSec: 2530, completed: false, updatedAt: 'x' });
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['PATCH v2/episodes/55/uncompleted', 'POST v3/episodes/player-update']);
    expect(calls[1].body).toMatchObject({ currentSpotSec: 0 });
  });

  it('svarer ikke Podme, prøves det igjen ved neste synk', async () => {
    const db = new Db(':memory:');
    const { client, calls, state } = fakePodme({ fail: 503 });
    db.savePodcastProgress(1, { guid: 'podme-55', feedUrl: 'podme:7', positionSec: 900, durationSec: 2530, synced: false });
    db.savePodcastProgress(1, { guid: 'podme-60', feedUrl: 'podme:8', positionSec: 120, durationSec: 1800, synced: false });
    expect(await pushPendingPodme(db, client, 1)).toBe(0);
    expect(db.unsyncedPodcastProgress(1, 'podme:')).toHaveLength(2);
    // Stopper ved første feil (Podme er nede), så den ikke maser.
    expect(calls).toHaveLength(1);
    state.fail = 0;
    expect(await pushPendingPodme(db, client, 1)).toBe(2);
    expect(db.unsyncedPodcastProgress(1, 'podme:')).toHaveLength(0);
    expect(calls.slice(1).map((c) => (c.body as { episodeId: number }).episodeId)).toEqual([55, 60]);
  });

  it('episoder som er borte hos Podme (404) prøves ikke igjen', async () => {
    const db = new Db(':memory:');
    const { client } = fakePodme({ fail: 404 });
    db.savePodcastProgress(1, { guid: 'podme-55', feedUrl: 'podme:7', positionSec: 900, synced: false });
    await pushPendingPodme(db, client, 1);
    expect(db.unsyncedPodcastProgress(1, 'podme:')).toHaveLength(0);
  });

  it('henter fremdriften fra episodelista til Podme', async () => {
    const db = new Db(':memory:');
    const { client } = fakePodme({ episodes: [
      { id: 55, podcastId: 7, title: 'A', length: '00:42:10', currentSpotSec: 631, hasPlayed: true, hasCompleted: false, playInfoUpdatedAt: '2026-12-01T10:00:00Z' },
      { id: 56, podcastId: 7, title: 'B', length: '00:30:00', currentSpotSec: 0, hasPlayed: true, hasCompleted: true, playInfoUpdatedAt: '2026-12-02T10:00:00Z' },
      { id: 57, podcastId: 7, title: 'C', length: '00:30:00', currentSpotSec: 0, hasPlayed: false, hasCompleted: false, playInfoUpdatedAt: '0001-01-01T12:00:00+00:00' },
    ] });
    expect(importPodmeProgress(db, 1, await client.episodes(7))).toBe(2);
    expect(db.podcastProgress(1, 'podme:7')).toEqual({
      'podme-55': { positionSec: 631, durationSec: 2530, completed: false, updatedAt: '2026-12-01T10:00:00.000Z' },
      'podme-56': { positionSec: 1800, durationSec: 1800, completed: true, updatedAt: '2026-12-02T10:00:00.000Z' },
    });
  });
});
