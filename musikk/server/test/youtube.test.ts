import { afterAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { YouTubeAudio, videoIdOf } from '../src/youtube.js';

const dir = mkdtempSync(join(tmpdir(), 'klang-yt-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('YouTube Music-lyd', () => {
  it('finner video-id i lenker', () => {
    expect(videoIdOf('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=x')).toBe('dQw4w9WgXcQ');
    expect(videoIdOf('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(videoIdOf('nei')).toBeNull();
  });

  it('spør yt-dlp én gang, bruker cookies og husker svaret til det går ut', async () => {
    const calls: string[][] = [];
    const exp = Math.floor(Date.now() / 1000) + 6 * 3600;
    const yt = new YouTubeAudio(dir, async (args) => {
      calls.push(args);
      return `https://rr1.googlevideo.com/videoplayback?expire=${exp}&itag=141\nm4a\n256\n`;
    });
    yt.setCookies('.youtube.com\tTRUE\t/\tTRUE\t0\tSAPISID\tabc');
    expect(readFileSync(yt.cookiesFile, 'utf8')).toMatch(/^# Netscape/);
    const [a, b] = await Promise.all([yt.resolve('dQw4w9WgXcQ'), yt.resolve('dQw4w9WgXcQ')]);
    expect(a).toBe(b);
    expect(a).toMatchObject({ ext: 'm4a', abr: 256 });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('--cookies');
    expect(calls[0].at(-1)).toBe('https://music.youtube.com/watch?v=dQw4w9WgXcQ');
    await expect(yt.resolve('nei')).rejects.toThrow('Ugyldig');
    expect(() => yt.setCookies('tull')).toThrow('youtube.com');
  });

  it('gir en lesbar feil når yt-dlp feiler', async () => {
    const yt = new YouTubeAudio(dir, async () => { throw new Error('Video unavailable'); });
    await expect(yt.resolve('aaaaaaaaaaa')).rejects.toThrow('YouTube Music: Video unavailable');
  });
});
