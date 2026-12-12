import { afterAll, describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { podmeFil } from '../src/podmeHls.js';
import { PodmeClient } from '../src/podme.js';

const dirs: string[] = [];
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'podme-hls-')); dirs.push(d); return d; };
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

let harFfmpeg = true;
try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { harFfmpeg = false; }

describe('Podme: HLS med mange småbiter', () => {
  it('lager filen bare én gang selv om den spørres etter to ganger samtidig', async () => {
    let kall = 0;
    const remux = async (_url: string, out: string) => { kall++; await new Promise((r) => setTimeout(r, 20)); (await import('node:fs')).writeFileSync(out, 'LYD'); };
    const dir = tmp();
    const [a, b] = await Promise.all([podmeFil(dir, 1, 'http://x/a.m3u8', remux), podmeFil(dir, 1, 'http://x/a.m3u8', remux)]);
    expect(a).toBe(b);
    expect(kall).toBe(1);
    expect(readFileSync(a, 'utf8')).toBe('LYD');
    expect(readdirSync(dir)).toEqual(['1.m4a']);   // ingen .tmp igjen
    await podmeFil(dir, 1, 'http://x/a.m3u8', remux);
    expect(kall).toBe(1);   // ligger i mellomlagringen
  });

  it.skipIf(!harFfmpeg)('setter sammen en ekte HLS-strøm til én mp4-fil', async () => {
    const kilde = tmp();
    execFileSync('ffmpeg', ['-nostdin', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6', '-c:a', 'aac', '-b:a', '64k',
      '-f', 'hls', '-hls_time', '2', '-hls_segment_type', 'fmp4', '-hls_playlist_type', 'vod', join(kilde, 'index.m3u8')]);
    const cdn = Fastify();
    cdn.get('/*', async (req, reply) => reply.send(readFileSync(join(kilde, (req.params as { '*': string })['*']))));
    const url = await cdn.listen({ port: 0, host: '127.0.0.1' });
    try {
      // Klienten kjenner igjen at det er mange biter (ikke én fil med byte-områder).
      const pm = new PodmeClient('a', 'b', { load: () => null, save: () => undefined }, fetch);
      const src = await (pm as unknown as { resolveHls(u: string): Promise<{ kind: string; url: string }> }).resolveHls(`${url}/index.m3u8`);
      expect(src.kind).toBe('hls');
      const fil = await podmeFil(tmp(), 2, src.url);
      const buf = readFileSync(fil);
      expect(buf.subarray(4, 8).toString()).toBe('ftyp');
      expect(buf.length).toBeGreaterThan(20_000);
    } finally { await cdn.close(); }
  }, 30_000);

  it('én mp4-fil med signert adresse: spørringen (nøkkelen) blir med', async () => {
    const master = 'https://cdn.eksempel.no/ep/master.m3u8';
    const sider: Record<string, string> = {
      [master]: '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=64000\nlyd.m3u8?sig=abc&exp=9\n',
      'https://cdn.eksempel.no/ep/lyd.m3u8?sig=abc&exp=9': '#EXTM3U\n#EXT-X-MAP:URI="ep.mp4?sig=abc&exp=9",BYTERANGE="800@0"\n#EXTINF:6,\n#EXT-X-BYTERANGE:1000@800\nep.mp4?sig=abc&exp=9\n#EXTINF:6,\n#EXT-X-BYTERANGE:1000@1800\nep.mp4?sig=abc&exp=9\n',
    };
    const f = (async (u: string) => new Response(sider[String(u)] ?? '', { status: sider[String(u)] ? 200 : 404 })) as typeof fetch;
    const pm = new PodmeClient('a', 'b', { load: () => null, save: () => undefined }, f);
    const src = await (pm as unknown as { resolveHls(u: string): Promise<{ kind: string; url: string }> }).resolveHls(master);
    expect(src).toEqual({ kind: 'file', url: 'https://cdn.eksempel.no/ep/ep.mp4?sig=abc&exp=9' });
  });
});
