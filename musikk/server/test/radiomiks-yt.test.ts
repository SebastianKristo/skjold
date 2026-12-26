import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { normalize } from '../src/library.js';
import type { ArtistRelated } from '../src/ytmusic.js';

// Radio og autospill med sanger fra YouTube Music (det du ikke har selv). Falske kilder og falsk
// YouTube Music, ingen nett.

const ARTISTER: Record<string, { id: string; sjanger: string }> = {
  'Kari Bremnes': { id: 'ar-1', sjanger: 'Visesang' },
  'Mari Boine': { id: 'ar-2', sjanger: 'Folk' },
  // Flere lignende artister i biblioteket, så det finnes nok egne sanger til en hel radio.
  ...Object.fromEntries([3, 4, 5, 6, 7, 8].map((i) => [`Folkeartist ${i}`, { id: `ar-${i}`, sjanger: 'Folk' }])),
};
const sanger = (navn: string) => Array.from({ length: 6 }, (_, i) => ({
  id: `${ARTISTER[navn].id}-s${i}`, title: `${navn} sang ${i}`, artist: navn, artistId: ARTISTER[navn].id,
  album: `${navn} album`, albumId: `${ARTISTER[navn].id}-al`, duration: 200, genre: ARTISTER[navn].sjanger, suffix: 'flac',
}));

async function falskNavidrome(): Promise<{ app: FastifyInstance; url: string }> {
  const app = Fastify();
  const ok = (body: object) => ({ 'subsonic-response': { status: 'ok', version: '1.16.1', type: 'navidrome', serverVersion: '0.58.0', ...body } });
  app.get('/rest/:method', async (req) => {
    const q = req.query as Record<string, string>;
    switch ((req.params as { method: string }).method) {
      case 'search3': {
        const navn = Object.keys(ARTISTER).find((a) => normalize(a) === normalize(q.query ?? ''));
        return ok({ searchResult3: navn ? { song: sanger(navn), artist: [{ id: ARTISTER[navn].id, name: navn }] } : {} });
      }
      case 'getArtistInfo2':
        return ok({ artistInfo2: { similarArtist: q.id === 'ar-1' ? Object.entries(ARTISTER).filter(([, a]) => a.id !== 'ar-1').map(([name, a]) => ({ id: a.id, name })) : [] } });
      default:
        return ok({});
    }
  });
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  return { app, url };
}

// Elleve tegn, som ekte YouTube-id-er.
const vid = (n: string) => n.padEnd(11, 'x').slice(0, 11);
const sang = (title: string, artist: string, id: string) => ({
  kind: 'song' as const, title, artist, durationMs: 180_000,
  thumbnail: `https://lh3.googleusercontent.com/${id}`, url: `https://music.youtube.com/watch?v=${vid(id)}`,
});
// Kari Bremnes på YouTube Music: én sang du har selv (med «(Remastered)» i tittelen) og to nye.
// «Fans liker også»: Ola Ukjent og Lise Ukjent, som du ikke har noe av.
const RELATERT: Record<string, ArtistRelated> = {
  [normalize('Kari Bremnes')]: {
    name: 'Kari Bremnes', albums: [], similar: ['Ola Ukjent', 'Lise Ukjent'],
    similarArtists: [{ name: 'Ola Ukjent' }, { name: 'Lise Ukjent' }],
    songs: [sang('Kari Bremnes sang 2 (Remastered 2020)', 'Kari Bremnes', 'karieget'), sang('Mitt ville hjerte', 'Kari Bremnes', 'kariny1'), sang('Byen', 'Kari Bremnes', 'kariny2')],
  },
  [normalize('Ola Ukjent')]: { name: 'Ola Ukjent', albums: [], similar: [], songs: [1, 2, 3, 4, 5].map((i) => sang(`Ola ${i}`, 'Ola Ukjent', `ola${i}`)) },
  [normalize('Lise Ukjent')]: { name: 'Lise Ukjent', albums: [], similar: [], songs: [1, 2, 3, 4, 5].map((i) => sang(`Lise ${i}`, 'Lise Ukjent', `lise${i}`)) },
};

let nd: { app: FastifyInstance; url: string };
const apper: FastifyInstance[] = [];
const relatertKall: string[] = [];

async function start(ytmusicSearch: boolean) {
  const lms: string[][] = [];
  const built = await buildApp({
    config: { port: 0, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch },
    db: new Db(':memory:'),
    artistRelated: async (name) => { relatertKall.push(name); return RELATERT[normalize(name)] ?? null; },
    outputsFetch: (async (_input: string | URL | Request, init?: RequestInit) => {
      const [, cmd] = JSON.parse(String(init?.body)).params as [string, string[]];
      lms.push(cmd);
      return new Response(JSON.stringify({ result: {} }), { headers: { 'content-type': 'application/json' } });
    }) as typeof fetch,
  });
  const app = built.app;
  apper.push(app);
  await app.ready();
  const token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token as string;
  const headers = { authorization: `Bearer ${token}` };
  const add = await app.inject({ method: 'POST', url: '/api/sources', headers, payload: { kind: 'navidrome', url: nd.url, username: 'lytter', password: 'hemmelig' } });
  expect(add.statusCode).toBe(201);
  const mix = async (utforsk: string, id = 'navidrome:ar-1-s0', title = 'Kari Bremnes sang 0') => {
    const r = await app.inject({ url: `/api/mix/${id}?${new URLSearchParams({ artist: 'Kari Bremnes', title, genre: 'Visesang', utforsk })}`, headers });
    expect(r.statusCode).toBe(200);
    return r.json().tracks as { id: string; sourceId: string; title: string; artist: string; url?: string; coverId?: string; reason?: string }[];
  };
  return { app, headers, mix, lms, token };
}

type Oppsett = Awaited<ReturnType<typeof start>>;
let med: Oppsett;
let uten: Oppsett;

beforeAll(async () => {
  nd = await falskNavidrome();
  med = await start(true);
  uten = await start(false);
});

afterAll(async () => {
  await Promise.all([...apper.map((a) => a.close()), nd?.app.close()]);
});

const erYt = (t: { id: string }) => t.id.startsWith('youtube:');

describe('radio med YouTube Music (/api/mix)', () => {
  it('tar med sanger fra YouTube Music i en form appen kan spille', async () => {
    const tracks = await med.mix('2');
    const yt = tracks.filter(erYt);
    expect(yt.length).toBeGreaterThan(0);
    for (const t of yt) {
      expect(t.sourceId).toBe('youtube');
      expect(t.id).toMatch(/^youtube:[\w-]{11}$/);
      expect(t.url).toBe(`/api/yt/stream/${t.id.slice('youtube:'.length)}`);
      expect(t.coverId).toMatch(/^https:\/\//);
    }
    // Både fra frøartisten og fra lignende artister.
    expect(yt.some((t) => t.artist === 'Kari Bremnes')).toBe(true);
    expect(yt.some((t) => t.artist === 'Ola Ukjent' || t.artist === 'Lise Ukjent')).toBe(true);
    expect(relatertKall).toContain('Ola Ukjent');
  });

  it('bruker din egen versjon når du har sangen selv', async () => {
    for (const n of ['1', '2']) {
      const tracks = await med.mix(n);
      expect(tracks.some((t) => t.id === `youtube:${vid('karieget')}`)).toBe(false);
    }
  });

  it('lar ikke YouTube-sangene dominere, og gir flere jo mer du vil utforske', async () => {
    const antall = async (n: string) => {
      let sum = 0;
      for (let i = 0; i < 5; i++) {
        const tracks = await med.mix(n);
        const yt = tracks.filter(erYt).length;
        sum += yt;
        // Kjent: ingen når biblioteket ditt har nok. Ellers høyst en tredjedel.
        if (n === '0') expect(yt).toBe(0);
        expect(yt).toBeLessThanOrEqual(Math.ceil(tracks.length * 0.3));
      }
      return sum;
    };
    const [kjent, balansert, utforsk] = [await antall('0'), await antall('1'), await antall('2')];
    expect(balansert).toBeGreaterThan(0);
    expect(utforsk).toBeGreaterThanOrEqual(balansert);
    expect(kjent).toBe(0);
  });

  it('fyller på fra YouTube Music når frøet selv er fra YouTube, også på Kjent', async () => {
    const tracks = await med.mix('0', `youtube:${vid('kariny2')}`, 'Byen');
    const yt = tracks.filter(erYt);
    expect(yt.length).toBeGreaterThan(0);
    expect(yt.length).toBeLessThanOrEqual(5);
    expect(tracks.some((t) => t.id === `youtube:${vid('kariny2')}`)).toBe(false);
  });

  it('uten YouTube Music virker radioen som før', async () => {
    const før = relatertKall.length;
    for (const n of ['0', '1', '2']) {
      const tracks = await uten.mix(n);
      expect(tracks.length).toBeGreaterThan(0);
      expect(tracks.some(erYt)).toBe(false);
      expect(new Set(tracks.map((t) => t.artist)).has('Mari Boine')).toBe(true);
    }
    expect(relatertKall.length).toBe(før);
  });

  it('rommene (Lyrion) får YouTube-sangene fra Musikk-serveren (WAV de kan spole i)', async () => {
    const settings = await med.app.inject({ method: 'PUT', url: '/api/outputs/settings', headers: med.headers, payload: { lmsUrl: 'http://lms.eksempel.no:9000', streamBase: 'http://musikk.eksempel.no' } });
    expect(settings.statusCode).toBe(200);
    const r = await med.app.inject({
      method: 'POST', url: '/api/outputs/lms:aa:01/play', headers: med.headers,
      payload: { tracks: [{ id: 'navidrome:ar-1-s0', title: 'Kari Bremnes sang 0', artist: 'Kari Bremnes' }, { id: `youtube:${vid('kariny1')}`, title: 'Mitt ville hjerte', artist: 'Kari Bremnes', url: 'http://feil' }], index: 0 },
    });
    expect(r.statusCode).toBe(200);
    const urls = med.lms.filter((c) => c[0] === 'playlist' && (c[1] === 'play' || c[1] === 'add')).map((c) => c[2]);
    // Lydtoken (bare lyd), ikke innloggingsnøkkelen.
    expect(urls).toContainEqual(expect.stringMatching(/^http:\/\/musikk\.eksempel\.no\/api\/stream\/navidrome%3Aar-1-s0\?t=[\w.%-]+&lms=1$/));
    expect(urls).toContainEqual(expect.stringMatching(new RegExp(`^http://musikk\\.eksempel\\.no/api/yt/lms/${vid('kariny1')}\\.wav\\?t=[\\w.%-]+$`)));
    expect(urls.some((u) => u.includes(encodeURIComponent(med.token)))).toBe(false);
  });
});
