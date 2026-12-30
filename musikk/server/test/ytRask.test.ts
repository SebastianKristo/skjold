import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { YouTubeAudio } from '../src/youtube.js';
import { ArbeiderBorte, YtArbeider, type YtMaate, type YtOppslag, type YtSvar } from '../src/ytArbeider.js';

const dir = mkdtempSync(join(tmpdir(), 'klang-ytrask-'));
const ID = 'dQw4w9WgXcQ';
const svar = (url: string, abr = 129): YtSvar => ({ url, ext: 'm4a', abr, headers: { 'User-Agent': 'x', Accept: 'y' }, klar: null });

let kilde: Server;
let base = '';
beforeEach(async () => {
  // «nei» svarer 403, som YouTube når strømmen ikke kan sendes videre.
  kilde = createServer((q, r) => { r.statusCode = q.url!.startsWith('/nei') ? 403 : 206; r.end('ok'); });
  await new Promise<void>((ok) => kilde.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${(kilde.address() as AddressInfo).port}`;
});
afterEach(() => { kilde.close(); vi.useRealTimers(); });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const falsk = (f: (m: YtMaate, cookies: string | null) => Promise<YtSvar>) => {
  const kall: YtMaate[] = [];
  const o: YtOppslag = { klar: true, start() {}, stopp() {}, omstart() {}, slaaOpp: (_v, m, c) => { kall.push(m); return f(m, c); } };
  return { o, kall };
};
const ikkeKommando = async () => { throw new Error('kommandoen skulle ikke vært brukt'); };

describe('rask start fra YouTube', () => {
  it('bruker det raske oppslaget, og bare det, når det svarer', async () => {
    const { o, kall } = falsk(async () => svar(`${base}/ja`));
    const yt = new YouTubeAudio(dir, ikkeKommando, o);
    const [a, b] = await Promise.all([yt.resolve(ID), yt.resolve(ID)]);
    expect(a).toBe(b);
    expect(a).toMatchObject({ rask: true, abr: 129, headers: { 'User-Agent': 'x' } });
    expect(a.headers).not.toHaveProperty('Accept');
    expect(await yt.prepare(ID)).toBe('stream');
    expect(kall).toEqual(['rask']);
  });

  it('går over til det vanlige oppslaget når det raske blir avvist', async () => {
    const { o, kall } = falsk(async (m) => { if (m === 'rask') throw new Error('Sign in'); return svar(`${base}/ja`, 256); });
    const yt = new YouTubeAudio(dir, ikkeKommando, o);
    expect(await yt.resolve(ID)).toMatchObject({ abr: 256 });
    expect(kall).toEqual(['rask', 'full']);
  });

  it('prøver det vanlige oppslaget før sangen lastes ned når den raske strømmen gir 403', async () => {
    const { o, kall } = falsk(async (m) => svar(`${base}/${m === 'rask' ? 'nei' : 'ja'}`));
    const yt = new YouTubeAudio(dir, ikkeKommando, o);
    expect(await yt.spillbar(ID)).toMatchObject({ url: `${base}/ja` });
    expect(yt.isBlocked(ID)).toBe(false);
    expect(kall).toEqual(['rask', 'full']);
  });

  it('starter det vanlige ved siden av når det raske er tregt, og beholder den første strømmen', async () => {
    vi.useFakeTimers();
    let slipp!: (s: YtSvar) => void;
    const { o, kall } = falsk((m) => (m === 'rask' ? new Promise((r) => { slipp = r; }) : Promise.resolve(svar('https://x.test/full', 256))));
    const yt = new YouTubeAudio(dir, ikkeKommando, o);
    const p = yt.resolve(ID);
    await vi.advanceTimersByTimeAsync(1400);
    expect(kall).toEqual(['rask']);
    await vi.advanceTimersByTimeAsync(200);
    expect((await p).url).toBe('https://x.test/full');
    slipp(svar('https://x.test/rask'));
    await vi.advanceTimersByTimeAsync(0);
    expect((await yt.resolve(ID)).url).toBe('https://x.test/full');
  });

  it('henter beste kvalitet på forhånd når Premium-kontoen er lagt inn', async () => {
    const sett: (string | null)[] = [];
    const { o, kall } = falsk(async (_m, c) => { sett.push(c); return svar('https://x.test/a', 256); });
    const yt = new YouTubeAudio(mkdtempSync(join(dir, 'c-')), ikkeKommando, o);
    yt.setCookies('.youtube.com\tTRUE\t/\tTRUE\t0\tSAPISID\tabc');
    await yt.varm(ID);
    expect(kall).toEqual(['full']);
    expect(sett).toEqual([yt.cookiesFile]);
    expect((await yt.resolve(ID)).abr).toBe(256);
  });

  it('lar det raske oppslaget hvile etter fem feil på rad', async () => {
    const { o, kall } = falsk(async (m) => { if (m === 'rask') throw new Error('nei'); return svar('https://x.test/a'); });
    const yt = new YouTubeAudio(dir, ikkeKommando, o);
    for (let i = 0; i < 7; i++) await yt.resolve(`aaaaaaaaaa${i}`);
    expect(kall.filter((m) => m === 'rask')).toHaveLength(5);
  });

  it('venter til YouTube slipper strømmen fram', async () => {
    vi.useFakeTimers();
    const { o } = falsk(async () => ({ ...svar('https://x.test/a'), klar: Math.floor(Date.now() / 1000) + 5 }));
    const yt = new YouTubeAudio(dir, ikkeKommando, o);
    let ferdig = false;
    void yt.full(ID).then(() => { ferdig = true; });
    await vi.advanceTimersByTimeAsync(3000);
    expect(ferdig).toBe(false);
    await vi.advanceTimersByTimeAsync(2500);
    expect(ferdig).toBe(true);
  });

  it('bruker yt-dlp på vanlig måte når den ikke kan holdes klar', async () => {
    const { o } = falsk(async () => { throw new ArbeiderBorte('borte'); });
    const yt = new YouTubeAudio(dir, async () => 'https://x.test/kommando\nm4a\n128\n{}\n', o);
    expect((await yt.resolve(ID)).url).toBe('https://x.test/kommando');
  });
});

describe('yt-dlp klar i minnet', () => {
  const skript = (navn: string, kode: string) => { const f = join(dir, navn); writeFileSync(f, kode); return f; };
  const les = "let b='';process.stdin.on('data',d=>{b+=d;let i;while((i=b.indexOf('\\n'))>=0){const o=JSON.parse(b.slice(0,i));b=b.slice(i+1);";

  it('parer svarene med spørsmålene, også når de kommer i feil rekkefølge', async () => {
    const f = skript('a.cjs', `${les}setTimeout(()=>console.log(JSON.stringify(o.video==='feil'?{id:o.id,feil:'Video unavailable'}:{id:o.id,url:'https://x.test/'+o.video,ext:'m4a',abr:1,headers:{},klar:null})),o.video==='treg'?80:5)}})`);
    const a = new YtArbeider(f, () => f, process.execPath);
    const [t, r] = await Promise.all([a.slaaOpp('treg', 'full', null), a.slaaOpp('kvikk', 'rask', null)]);
    expect([t.url, r.url]).toEqual(['https://x.test/treg', 'https://x.test/kvikk']);
    await expect(a.slaaOpp('feil', 'rask', null)).rejects.toThrow('Video unavailable');
    a.stopp();
  });

  it('gir opp etter tre stopp uten svar, og prøver igjen etter en omstart', async () => {
    const f = skript('b.cjs', 'process.exit(1)');
    const a = new YtArbeider(f, () => f, process.execPath);
    for (let i = 0; i < 3; i++) await expect(a.slaaOpp('x', 'rask', null)).rejects.toBeInstanceOf(ArbeiderBorte);
    expect(a.klar).toBe(false);
    a.omstart();
    expect(a.klar).toBe(true);
    a.stopp();
  });

  it('er ikke klar uten yt-dlp', () => expect(new YtArbeider(undefined, () => null).klar).toBe(false));
});
