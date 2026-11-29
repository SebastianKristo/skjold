import { describe, expect, it } from 'vitest';
import { Db } from '../src/db.js';
import { matchScore, PodcastVideo, videoLinkIn } from '../src/podvideo.js';

const db = () => new Db(':memory:');

describe('video til podkaster', () => {
  it('finner videolenker i beskrivelsen', () => {
    expect(videoLinkIn('Se episoden: https://www.youtube.com/watch?v=abcdefghijk&amp;t=1 her')).toBe('https://www.youtube.com/watch?v=abcdefghijk');
    expect(videoLinkIn('https://www.vgtv.no/video/289012/sportsklubben-123')).toContain('vgtv.no/video/289012');
    expect(videoLinkIn('ingen video')).toBeNull();
  });

  it('gir høy poengsum til riktig episode og lav til feil nummer', () => {
    const ep = { show: 'The Joe Rogan Experience', title: '#2420 - Elon Musk', durationSec: 10_800 };
    expect(matchScore(ep, { title: 'Joe Rogan Experience #2420 - Elon Musk', channel: 'PowerfulJRE', durationSec: 10_700 })).toBeGreaterThan(1);
    expect(matchScore(ep, { title: 'Joe Rogan Experience #2419 - Someone Else', channel: 'PowerfulJRE', durationSec: 10_700 })).toBeLessThan(0.6);
  });

  it('søker på YouTube, husker treffet og lar deg lime inn egen lenke', async () => {
    let calls = 0;
    const run = async (args: string[]) => {
      calls++;
      expect(args.at(-1)).toMatch(/^ytsearch8:/);
      return JSON.stringify({ entries: [
        { id: 'aaaaaaaaaaa', title: 'Random clip', channel: 'X', duration: 60 },
        { id: 'bbbbbbbbbbb', title: 'Joe Rogan Experience #2420 - Elon Musk', channel: 'PowerfulJRE', duration: 10_750 },
      ] });
    };
    const d = db();
    const pv = new PodcastVideo(d, run);
    const ep = { guid: 'g1', show: 'The Joe Rogan Experience', title: '#2420 - Elon Musk', durationSec: 10_800 };
    expect((await pv.find(ep))?.url).toBe('https://www.youtube.com/watch?v=bbbbbbbbbbb');
    expect((await new PodcastVideo(d, run).find(ep))?.url).toContain('bbbbbbbbbbb');
    expect(calls).toBe(1);
    pv.setManual('g1', 'https://www.vgtv.no/video/1/x');
    expect(await pv.find(ep)).toMatchObject({ source: 'vgtv', manual: true });
  });

  it('skriver om HLS så segmentene går via serveren, og avviser falske signaturer', () => {
    const pv = new PodcastVideo(db(), async () => '');
    const out = pv.rewrite('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="key.bin"\n#EXTINF:5,\nseg1.ts\nhttps://cdn.example/seg2.ts\n', 'https://cdn.example/path/index.m3u8');
    const lines = out.split('\n').filter((l) => l.startsWith('/api/video/p/'));
    expect(lines.length).toBe(2);
    const [, sig, u] = lines[0].match(/^\/api\/video\/p\/([^?]+)\?u=(.+)$/)!;
    expect(pv.verify(sig, u)).toBe('https://cdn.example/path/seg1.ts');
    expect(out).toContain('URI="/api/video/p/');
    expect(() => pv.verify('feil', u)).toThrow();
  });
});
