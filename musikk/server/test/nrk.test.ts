import { describe, expect, it } from 'vitest';
import { nrkAudio, nrkFeed, nrkRef, searchNrk } from '../src/nrk.js';

const fake = (routes: Record<string, unknown>) => (async (url: string | URL) => {
  const u = String(url).replace('https://psapi.nrk.no', '');
  const key = Object.keys(routes).find((k) => u.startsWith(k));
  return key ? new Response(JSON.stringify(routes[key]), { status: 200 }) : new Response('nei', { status: 404 });
}) as typeof fetch;

describe('NRK Radio', () => {
  it('søker og gir feed-adresser med nrk:', async () => {
    const shows = await searchNrk('abels', fake({ '/radio/search/search': { results: { series: { results: [
      { seriesId: 'abels_taarn', type: 'podcast', title: 'Abels tårn', images_1_1: ['https://gfx/1'] },
      { seriesId: 'abels_taarn', type: 'customSeason', title: 'Tårnet' },
    ] } } } }));
    expect(shows).toEqual([expect.objectContaining({ feedUrl: 'nrk:podcast:abels_taarn', title: 'Abels tårn', author: 'NRK' })]);
    expect(nrkRef('nrk:series:dagsnytt_atten')).toEqual({ type: 'series', id: 'dagsnytt_atten' });
  });

  it('henter episoder og lydadresser', async () => {
    const f = fake({
      '/radio/catalog/podcast/abels_taarn/episodes': { _embedded: { episodes: [{ episodeId: 'l_1', titles: { title: 'Kan vin lukte?' }, durationInSeconds: 3456, date: '2026-11-27T06:00:00+01:00', availability: { status: 'available' } }] } },
      '/radio/catalog/podcast/abels_taarn': { titles: { title: 'Abels tårn' } },
      '/playback/manifest/podcast/l_1': { playable: { assets: [{ url: 'https://podkast.nrk.no/fil/x.mp3' }] } },
    });
    const feed = await nrkFeed('nrk:podcast:abels_taarn', f);
    expect(feed.title).toBe('Abels tårn');
    expect(feed.episodes[0]).toMatchObject({ guid: 'nrk-l_1', audioUrl: '/api/podcasts/nrk/audio/podcast/l_1', durationSec: 3456 });
    expect(await nrkAudio('podcast', 'l_1', f)).toBe('https://podkast.nrk.no/fil/x.mp3');
  });
});
