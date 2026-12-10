import { afterAll, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { episodeSti, planlegg, PodkastLagring, type EpisodeInn } from '../src/podkastlagring.js';

const mapper: string[] = [];
const nyMappe = () => {
  const d = mkdtempSync(join(tmpdir(), 'klang-podkast-'));
  mapper.push(d);
  return d;
};
afterAll(() => { for (const d of mapper) rmSync(d, { recursive: true, force: true }); });

const dag = 86400_000;
const NAA = Date.parse('2026-12-10T12:00:00Z');
const ep = (n: number, dagerSiden: number): EpisodeInn => ({
  guid: `ep-${n}`, feedUrl: 'https://pod.example/feed.xml', title: `Episode ${n}`,
  audioUrl: `https://pod.example/${n}.mp3`, publishedAt: new Date(NAA - dagerSiden * dag).toISOString(),
});

describe('filnavn for podkaster', () => {
  it('lager <Podkast>/<dato> - <Tittel>.<ext> med trygge navn', () => {
    expect(episodeSti('/media/podkaster', 'Fredagspodden', '2026-12-10T08:00:00Z', 'Episode 214: Sesongstart', 'mp3'))
      .toBe('/media/podkaster/Fredagspodden/2026-12-10 - Episode 214 Sesongstart.mp3');
    expect(episodeSti('/m', 'A/B', '2026-01-02T00:00:00Z', 'Hva?', 'mp4')).toBe('/m/A-B/2026-01-02 - Hva.mp4');
  });
});

describe('automatisk lagring og rydding', () => {
  const episoder = [ep(5, 1), ep(4, 8), ep(3, 15), ep(2, 40), ep(1, 90)];

  it('henter de N nyeste som mangler', () => {
    const p = planlegg({ behold: 3, maksDager: null }, episoder, [{ guid: 'ep-5', auto: true, publisert: null }], NAA);
    expect(p.hent.map((e) => e.guid)).toEqual(['ep-4', 'ep-3']);
    expect(p.slett).toEqual([]);
  });

  it('rydder bort automatisk lagrede som ikke lenger er blant de N nyeste, men lar egne ligge', () => {
    const lagrede = [
      { guid: 'ep-5', auto: true, publisert: episoder[0]!.publishedAt! },
      { guid: 'ep-2', auto: true, publisert: episoder[3]!.publishedAt! },
      { guid: 'ep-1', auto: false, publisert: episoder[4]!.publishedAt! },
    ];
    const p = planlegg({ behold: 2, maksDager: null }, episoder, lagrede, NAA);
    expect(p.hent.map((e) => e.guid)).toEqual(['ep-4']);
    expect(p.slett).toEqual(['ep-2']);
  });

  it('henter ikke, og rydder bort, episoder eldre enn X dager', () => {
    const lagrede = [{ guid: 'ep-3', auto: true, publisert: episoder[2]!.publishedAt! }];
    const p = planlegg({ behold: 10, maksDager: 10 }, episoder, lagrede, NAA);
    expect(p.hent.map((e) => e.guid)).toEqual(['ep-5', 'ep-4']);
    expect(p.slett).toEqual(['ep-3']);
  });
});

describe('lagring på serveren', () => {
  const kall: string[] = [];
  const f = (async (input: string | URL | Request) => {
    const u = String(input);
    kall.push(u);
    if (u.endsWith('.jpg')) return new Response(Buffer.from('JPEG'), { headers: { 'content-type': 'image/jpeg' } });
    if (u.endsWith('.mp4')) return new Response(Buffer.from('VIDEO'), { headers: { 'content-type': 'video/mp4' } });
    if (u.includes('/feil')) return new Response('nei', { status: 404 });
    return new Response(Buffer.from(`MP3-${u}`), { headers: { 'content-type': 'audio/mpeg', 'content-length': String(`MP3-${u}`.length) } });
  }) as typeof fetch;

  it('lagrer i originalformatet med omslag, og rydder etter regelen', async () => {
    const dir = nyMappe();
    const remuxet: string[] = [];
    let episoder = [ep(3, 1), ep(2, 5), ep(1, 9)];
    const l = new PodkastLagring({
      db: new Db(':memory:'), dir, fetch: f,
      resolve: async (u) => (u.startsWith('/api/nrk/') ? 'https://cdn.example/master.m3u8' : u),
      remux: async (url, out) => { remuxet.push(url); writeFileSync(out, 'M4A'); },
      feed: async () => ({ title: 'Klangpodden', image: 'https://pod.example/a.jpg', episodes: episoder }),
    });

    l.leggIKo({ ...ep(9, 2), audioUrl: 'https://pod.example/video.mp4', title: 'Video: del 1' }, { title: 'Klangpodden', image: 'https://pod.example/a.jpg' });
    l.leggIKo({ ...ep(8, 3), audioUrl: '/api/nrk/x', title: 'Fra NRK' }, { title: 'Klangpodden' });
    l.leggIKo({ ...ep(7, 3), audioUrl: 'https://pod.example/feil.mp3' }, { title: 'Klangpodden' });
    await l.ferdig();
    expect(readFileSync(join(dir, 'Klangpodden', `${ep(9, 2).publishedAt!.slice(0, 10)} - Video del 1.mp4`), 'utf8')).toBe('VIDEO');
    expect(existsSync(join(dir, 'Klangpodden', `${ep(8, 3).publishedAt!.slice(0, 10)} - Fra NRK.m4a`))).toBe(true);
    expect(remuxet).toEqual(['https://cdn.example/master.m3u8']);
    expect(readFileSync(join(dir, 'Klangpodden', 'cover.jpg'), 'utf8')).toBe('JPEG');
    expect(l.aktiveJobber().find((j) => j.guid === 'ep-7')).toMatchObject({ status: 'feil' });

    l.settRegel({ feedUrl: 'https://pod.example/feed.xml', podkast: 'Klangpodden', behold: 2, maksDager: null });
    expect(await l.kjorAuto(NAA)).toEqual({ hentet: 2, slettet: 0 });
    await l.ferdig();
    expect(l.lagret().filter((x) => x.auto).map((x) => x.guid).sort()).toEqual(['ep-2', 'ep-3']);

    // Ny episode: den eldste automatiske ryddes bort, de du lagret selv blir liggende.
    episoder = [ep(4, 0), ...episoder];
    expect(await l.kjorAuto(NAA)).toEqual({ hentet: 1, slettet: 1 });
    await l.ferdig();
    const igjen = l.lagret();
    expect(igjen.filter((x) => x.auto).map((x) => x.guid).sort()).toEqual(['ep-3', 'ep-4']);
    expect(igjen.some((x) => x.guid === 'ep-9')).toBe(true);
    expect(existsSync(join(dir, igjen.find((x) => x.guid === 'ep-3')!.fil))).toBe(true);
    expect(l.bruk()).toMatchObject({ podkaster: 1, episoder: 4 });

    expect(l.slett('ep-9')).toBe(true);
    expect(l.lagret().some((x) => x.guid === 'ep-9')).toBe(false);
  });

  it('API-et sier tydelig fra når mappa ikke er satt', async () => {
    const { app } = await buildApp({ config: { port: 0, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch: false }, db: new Db(':memory:'), podcastFetch: f });
    await app.ready();
    const token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token;
    const auth = { authorization: `Bearer ${token}` };
    expect((await app.inject({ url: '/api/podcasts/lagring', headers: auth })).json()).toMatchObject({ configured: false, dir: null });
    const r = await app.inject({ method: 'POST', url: '/api/podcasts/lagring', headers: auth, payload: { episode: ep(1, 1), show: { title: 'X' } } });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toContain('KLANG_PODKAST_DIR');
    await app.close();
  });

  it('API-et lagrer en episode når mappa er satt', async () => {
    const dir = nyMappe();
    const { app } = await buildApp({ config: { port: 0, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch: false, podcastDir: dir }, db: new Db(':memory:'), podcastFetch: f });
    await app.ready();
    const token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token;
    const auth = { authorization: `Bearer ${token}` };
    const r = await app.inject({ method: 'POST', url: '/api/podcasts/lagring', headers: auth, payload: { episode: ep(1, 1), show: { title: 'Klangpodden' } } });
    expect(r.statusCode).toBe(200);
    for (let i = 0; i < 50 && !(await app.inject({ url: '/api/podcasts/lagring', headers: auth })).json().lagret.length; i++) await new Promise((res) => setTimeout(res, 20));
    const s = (await app.inject({ url: '/api/podcasts/lagring', headers: auth })).json();
    expect(s.lagret[0]).toMatchObject({ guid: 'ep-1', podkast: 'Klangpodden', auto: false });
    expect(s.lagret[0].fil).toMatch(/^Klangpodden\/\d{4}-\d{2}-\d{2} - Episode 1\.mp3$/);
    expect((await app.inject({ method: 'DELETE', url: '/api/podcasts/lagring?guid=ep-1', headers: auth })).statusCode).toBe(200);
    await app.close();
  });
});
