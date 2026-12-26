import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { normalize } from '../src/library.js';

// Radio fra en sang (/api/mix): kandidater fra lignende artister, fra kilden (Navidrome) og fra
// YouTube Music, slått opp i ditt eget bibliotek. Falske kilder, ingen nett.

const ARTISTER: Record<string, { id: string; sjanger: string }> = {
  'Kari Bremnes': { id: 'ar-1', sjanger: 'Visesang' },
  'Mari Boine': { id: 'ar-2', sjanger: 'Folk' },
  'Sinikka Langeland': { id: 'ar-3', sjanger: 'Folk' },
  Metallica: { id: 'ar-4', sjanger: 'Metal' },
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
      // «Lignende artister» i Navidrome (Last.fm): Kari Bremnes → Mari Boine.
      case 'getArtistInfo2':
        return ok({ artistInfo2: { similarArtist: q.id === 'ar-1' ? [{ id: 'ar-2', name: 'Mari Boine' }] : [] } });
      // Ofte tomt uten Last.fm.
      case 'getSimilarSongs2':
        return ok({ similarSongs2: {} });
      default:
        return ok({});
    }
  });
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  return { app, url };
}

let nd: { app: FastifyInstance; url: string };
let app: FastifyInstance;
let db: Db;
let headers: Record<string, string>;
const relatertKall: string[] = [];

beforeAll(async () => {
  nd = await falskNavidrome();
  db = new Db(':memory:');
  const built = await buildApp({
    config: { port: 0, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch: true },
    db,
    // YouTube Music: «Fans liker også» Sinikka Langeland (og en artist du ikke har).
    artistRelated: async (name) => {
      relatertKall.push(name);
      return normalize(name) === normalize('Kari Bremnes')
        ? { name, songs: [], albums: [], similar: ['Sinikka Langeland', 'Ukjent for deg'], similarArtists: [{ name: 'Sinikka Langeland' }, { name: 'Ukjent for deg' }] }
        : null;
    },
  });
  app = built.app;
  await app.ready();
  const token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token;
  headers = { authorization: `Bearer ${token}` };
  const add = await app.inject({ method: 'POST', url: '/api/sources', headers, payload: { kind: 'navidrome', url: nd.url, username: 'lytter', password: 'hemmelig' } });
  expect(add.statusCode).toBe(201);
  // Historikk: én Kari Bremnes-sang og én Metallica-sang spilt om og om igjen den siste måneden.
  const spill = (navn: string, i: number, dagerSiden: number) => {
    const s = sanger(navn)[i];
    db.addPlay({
      user_id: 1, track_id: `navidrome:${s.id}`, source_id: 'navidrome', title: s.title, artist: navn, album: null, album_id: null, cover_id: null,
      genre: s.genre, duration_ms: 200_000, played_ms: 200_000, played_at: new Date(Date.now() - dagerSiden * 86400_000).toISOString(),
    });
  };
  for (let d = 1; d <= 20; d++) { spill('Kari Bremnes', 1, d); spill('Metallica', 0, d + 0.1); }
});

afterAll(async () => {
  await Promise.all([app?.close(), nd?.app.close()]);
});

describe('radio fra en sang (/api/mix)', () => {
  const mix = (utforsk?: string) => app.inject({
    url: `/api/mix/navidrome:ar-1-s0?${new URLSearchParams({ artist: 'Kari Bremnes', title: 'Kari Bremnes sang 0', genre: 'Visesang', ...(utforsk ? { utforsk } : {}) })}`,
    headers,
  });

  it('tar med sanger fra lignende artister i biblioteket ditt (kilden og YouTube Music)', async () => {
    const r = await mix();
    expect(r.statusCode).toBe(200);
    const tracks = r.json().tracks as { id: string; artist: string; reason: string }[];
    const artister = new Set(tracks.map((t) => t.artist));
    expect(artister.has('Mari Boine')).toBe(true); // fra Navidrome
    expect(artister.has('Sinikka Langeland')).toBe(true); // fra YouTube Music
    expect(relatertKall).toContain('Kari Bremnes');
    // Frøet er ikke med, og den sangen du har hørt mest på kommer ikke øverst.
    expect(tracks.some((t) => t.id === 'navidrome:ar-1-s0')).toBe(false);
    expect(tracks[0]?.id).not.toBe('navidrome:ar-1-s1');
    // Ikke hele historikken: Metallica passer ikke til en visesang.
    expect(artister.has('Metallica')).toBe(false);
    // Høyst noen få per artist, og ikke samme artist på rad.
    for (let i = 1; i < tracks.length; i++) expect(tracks[i].artist).not.toBe(tracks[i - 1].artist);
  });

  it('godtar utforsk-nivået (Kjent / Balansert / Utforsk)', async () => {
    for (const n of ['0', '1', '2', 'tull']) {
      const r = await mix(n);
      expect(r.statusCode).toBe(200);
      expect((r.json().tracks as unknown[]).length).toBeGreaterThan(0);
    }
  });
});
