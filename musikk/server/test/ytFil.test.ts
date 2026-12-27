import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { YouTubeAudio, type Pakker, type ResolvedAudio } from '../src/youtube.js';

const rot = mkdtempSync(join(tmpdir(), 'klang-ytfil-'));
const ID = 'dQw4w9WgXcQ';
const lyd = Buffer.from(Array.from({ length: 1_700_000 }, (_, i) => (i * 31) % 251));
const kopier: Pakker = async (fra, til) => { const { copyFileSync } = await import('node:fs'); copyFileSync(fra, til); };
const nei = async () => { throw new Error('yt-dlp skulle ikke vært brukt'); };

let kilde: Server;
let base = '';
let spurt: string[] = [];
let data = lyd;
beforeAll(async () => {
  kilde = createServer((q, r) => {
    spurt.push(String(q.headers.range));
    const m = /bytes=(\d+)-(\d+)/.exec(String(q.headers.range));
    if (q.url === '/nei' || !m) { r.statusCode = 403; return r.end(); }
    if (q.url === '/henger') return;
    if (q.url === '/ryker' && Number(m[1]) > 0) { r.statusCode = 403; return r.end(); }
    const til = Math.min(Number(m[2]), data.length - 1);
    const total = q.url === '/lang' ? 40_000_000 : data.length;
    r.writeHead(206, { 'content-range': `bytes ${m[1]}-${til}/${total}`, 'content-type': 'audio/mp4' });
    r.end(data.subarray(Number(m[1]), til + 1));
  });
  await new Promise<void>((ok) => kilde.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${(kilde.address() as AddressInfo).port}`;
});
afterAll(() => { kilde.closeAllConnections(); kilde.close(); rmSync(rot, { recursive: true, force: true }); });
let dir = '';
beforeEach(() => { dir = mkdtempSync(join(rot, 'd-')); spurt = []; data = lyd; });
const strom = (sti: string, rask = true): ResolvedAudio => ({ url: base + sti, ext: 'm4a', abr: 129, expiresAt: Date.now() + 3600_000, headers: {}, ...(rask ? { rask } : {}) });
const rester = () => (existsSync(join(dir, 'yt-cache')) ? readdirSync(join(dir, 'yt-cache')) : []);

describe('YouTube-sangen hentet i biter', () => {
  it('setter bitene riktig sammen, og spør aldri om alt på én gang', async () => {
    const yt = new YouTubeAudio(dir, nei, null, kopier);
    const fil = await yt.filEllerStrom(ID, strom('/ja'));
    expect(readFileSync(fil!).equals(lyd)).toBe(true);
    expect(spurt).toHaveLength(4);
    for (const s of spurt) { const [a, b] = s.slice(6).split('-').map(Number); expect(b! - a!).toBeLessThan(512 * 1024); }
    expect(yt.cached(ID)).toBe(fil);
    expect(rester()).toEqual([`${ID}.rask.m4a`]);
  });

  it('gir alle som spør samtidig samme svar', async () => {
    const yt = new YouTubeAudio(dir, nei, null, kopier);
    const alle = await Promise.all([1, 2, 3].map(() => yt.filEllerStrom(ID, strom('/ja'))));
    expect(new Set(alle).size).toBe(1);
    expect(spurt).toHaveLength(4);
  });

  it.each(['/nei', '/ryker', '/lang'])('bruker strømmen når fila ikke kan hentes (%s), uten å legge igjen rester', async (sti) => {
    const yt = new YouTubeAudio(dir, nei, null, kopier);
    expect(await yt.filEllerStrom(ID, strom(sti))).toBeNull();
    expect(yt.strommer(ID)).toBe(true);
    expect(rester()).toEqual([]);
  });

  it('venter ikke mer enn to sekunder, og blir på strømmen når den først er valgt', async () => {
    const yt = new YouTubeAudio(dir, nei, null, kopier);
    const start = Date.now();
    expect(await yt.filEllerStrom(ID, strom('/henger'))).toBeNull();
    expect(Date.now() - start).toBeLessThan(2500);
    expect(await yt.filEllerStrom(ID, strom('/ja'))).toBeNull();
  });

  it('henter beste kvalitet neste gang når Premium-kontoen er lagt inn', async () => {
    const yt = new YouTubeAudio(dir, nei, null, kopier);
    yt.setCookies('.youtube.com\tTRUE\t/\tTRUE\t0\tSAPISID\tabc');
    const rask = (await yt.hentFil(ID, strom('/ja')))!;
    expect(yt.cached(ID)).toBe(rask);
    const gammel = new Date(Date.now() - 7 * 3600_000);
    utimesSync(rask, gammel, gammel);
    expect(yt.cached(ID)).toBeNull();
    const full = await yt.hentFil(ID, strom('/ja', false));
    expect(full).toMatch(/dQw4w9WgXcQ\.m4a$/);
    expect(yt.cached(ID)).toBe(full);
  });

  const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
  it.runIf(ffmpeg)('gjør oppdelt m4a om til en vanlig, med innholdslisten først', async () => {
    const delt = join(dir, 'delt.m4a');
    execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=d=20', '-c:a', 'aac', '-movflags', '+dash+frag_keyframe+empty_moov', '-f', 'mp4', delt]);
    data = readFileSync(delt);
    expect(data.includes('moof')).toBe(true);
    const ut = readFileSync((await new YouTubeAudio(dir, nei).hentFil(ID, strom('/ja')))!);
    expect(ut.includes('moof')).toBe(false);
    expect(ut.indexOf('moov')).toBeGreaterThan(0);
    expect(ut.indexOf('moov')).toBeLessThan(ut.indexOf('mdat'));
  });
});
