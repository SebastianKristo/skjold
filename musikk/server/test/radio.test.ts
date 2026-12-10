import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { delArtistTittel, IcyLeser, lesSpillesNa, lesStreamTitle, RadioKatalog } from '../src/radio.js';
import { endelseFra, trygtNavn } from '../src/mediefiler.js';
import { fakeApner, icyStrom } from './icy.js';

describe('ICY-metadata', () => {
  it('leser StreamTitle, også med apostrof og StreamUrl etter', () => {
    expect(lesStreamTitle("StreamTitle='Sigrid - Strangers';StreamUrl='';")).toBe('Sigrid - Strangers');
    expect(lesStreamTitle("StreamTitle='Guns N' Roses - Don't Cry';")).toBe("Guns N' Roses - Don't Cry");
    expect(lesStreamTitle("StreamTitle='';")).toBe('');
    expect(lesStreamTitle('noe annet')).toBeNull();
  });

  it('deler «Artist - Tittel»', () => {
    expect(delArtistTittel('a-ha - Take On Me')).toEqual({ artist: 'a-ha', tittel: 'Take On Me' });
    expect(delArtistTittel('Kygo – Firestone')).toEqual({ artist: 'Kygo', tittel: 'Firestone' });
    expect(delArtistTittel('NRK P3 Morgen')).toEqual({ tittel: 'NRK P3 Morgen' });
  });

  it('skiller lyd og metadata, også når bitene deles midt i en blokk', () => {
    const strom = icyStrom(16, [{ lyd: Buffer.alloc(40, 1), tittel: 'A - En' }, { lyd: Buffer.alloc(40, 2), tittel: 'B - To' }]);
    const lyd: Buffer[] = [];
    const titler: string[] = [];
    const leser = new IcyLeser(16, (b) => lyd.push(Buffer.from(b)), (t) => titler.push(t));
    for (let i = 0; i < strom.length; i += 7) leser.push(strom.subarray(i, i + 7));
    expect(Buffer.concat(lyd).length).toBe(80);
    expect(Buffer.concat(lyd).every((x) => x === 1 || x === 2)).toBe(true);
    expect(titler).toContain('A - En');
    expect(titler).toContain('B - To');
  });

  it('henter «spilles nå» fra strømmen, og null når kanalen ikke sender metadata', async () => {
    const strom = icyStrom(32, [{ lyd: Buffer.alloc(100, 0), tittel: 'Sigrid - Strangers' }]);
    expect(await lesSpillesNa('http://radio.example/p3', fakeApner(strom, { 'icy-metaint': '32' }))).toEqual({ raw: 'Sigrid - Strangers', artist: 'Sigrid', tittel: 'Strangers' });
    expect(await lesSpillesNa('http://radio.example/p3', fakeApner(Buffer.alloc(100), {}))).toEqual({ raw: null });
  });
});

describe('filnavn', () => {
  it('lager trygge filnavn', () => {
    expect(trygtNavn('AC/DC: Live?')).toBe('AC-DC Live');
    expect(trygtNavn('  ..skjult..  ')).toBe('skjult');
    expect(trygtNavn('CON')).toBe('Ukjent');
    expect(trygtNavn('')).toBe('Ukjent');
    expect(trygtNavn('a'.repeat(300)).length).toBe(120);
    expect(trygtNavn('Bjørk «Jóga»\n')).toBe('Bjørk «Jóga»');
  });

  it('finner filendelsen uten å omkode', () => {
    expect(endelseFra('audio/mpeg')).toBe('mp3');
    expect(endelseFra('audio/aacp')).toBe('aac');
    expect(endelseFra('video/mp4')).toBe('mp4');
    expect(endelseFra('application/octet-stream', 'https://cdn.example/ep.m4a?x=1')).toBe('m4a');
    expect(endelseFra(null, 'https://cdn.example/strom')).toBe('mp3');
  });
});

describe('Radio Browser', () => {
  it('bruker et speil fra servers-lista, og reserven når speilet feiler', async () => {
    const kall: string[] = [];
    const f = (async (input: string | URL | Request) => {
      const u = String(input);
      kall.push(u);
      if (u.endsWith('/json/servers')) return new Response(JSON.stringify([{ name: 'speil.example' }]));
      if (u.startsWith('https://speil.example')) return new Response('nede', { status: 503 });
      return new Response(JSON.stringify([{ stationuuid: 'u1', name: 'NRK P1', url_resolved: 'https://lyd.example/p1.mp3', tags: 'news,talk', countrycode: 'NO', codec: 'MP3', bitrate: 128 }]));
    }) as typeof fetch;
    const k = new RadioKatalog(f);
    const norske = await k.norske();
    expect(norske[0]).toMatchObject({ id: 'rb:u1', navn: 'NRK P1', sjangre: ['news', 'talk'], landkode: 'NO' });
    expect(kall.some((u) => u.startsWith('https://de1.api.radio-browser.info/json/stations/search') && u.includes('countrycode=NO'))).toBe(true);
  });
});

describe('radio-API', () => {
  let app: FastifyInstance;
  let token = '';
  const lyrion: { params: unknown[] }[] = [];
  const auth = () => ({ authorization: `Bearer ${token}` });

  beforeAll(async () => {
    const db = new Db(':memory:');
    db.setSetting('lmsUrl', 'http://lms.example:9000');
    const built = await buildApp({
      config: { port: 0, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch: false },
      db,
      radioFetch: (async (input: string | URL | Request) => {
        const u = String(input);
        if (u.endsWith('/json/servers')) return new Response(JSON.stringify([]));
        if (u.endsWith('.pls')) return new Response('[playlist]\nFile1=http://stream.example/egen.mp3\n');
        return new Response(JSON.stringify([{ stationuuid: '00000000-0000-0000-0000-000000000001', name: 'Jazzkanalen', url_resolved: 'http://stream.example/jazz', tags: 'jazz' }]));
      }) as typeof fetch,
      radioApne: fakeApner(icyStrom(32, [{ lyd: Buffer.alloc(64), tittel: 'Kygo - Firestone' }]), { 'icy-metaint': '32', 'content-type': 'audio/mpeg' }),
      outputsFetch: (async (_u: string, init?: RequestInit) => {
        lyrion.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({ result: {} }));
      }) as typeof fetch,
    });
    app = built.app;
    await app.ready();
    token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token;
  });
  afterAll(() => app?.close());

  it('søker, lagrer egne kanaler og favoritt 1–4', async () => {
    const sok = (await app.inject({ url: '/api/radio/sok?sjanger=jazz', headers: auth() })).json();
    expect(sok.kanaler[0]).toMatchObject({ navn: 'Jazzkanalen', id: 'rb:00000000-0000-0000-0000-000000000001' });

    const ny = (await app.inject({ method: 'POST', url: '/api/radio/egne', headers: auth(), payload: { navn: 'Hytteradio', url: 'https://radio.example/liste.pls' } })).json();
    expect(ny.kanal).toMatchObject({ navn: 'Hytteradio', url: 'http://stream.example/egen.mp3', egen: true });
    expect((await app.inject({ method: 'POST', url: '/api/radio/egne', headers: auth(), payload: { navn: 'Feil', url: 'ftp://x' } })).statusCode).toBe(400);

    const fav = (await app.inject({ method: 'PUT', url: '/api/radio/favoritter', headers: auth(), payload: { plass: 2, kanal: ny.kanal } })).json();
    expect(fav.favoritter.map((f: { kanal: unknown }) => Boolean(f.kanal))).toEqual([false, true, false, false]);
    expect((await app.inject({ method: 'PUT', url: '/api/radio/favoritter', headers: auth(), payload: { plass: 5, kanal: ny.kanal } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'DELETE', url: `/api/radio/egne/${encodeURIComponent(ny.kanal.id)}`, headers: auth() })).statusCode).toBe(200);
  });

  it('viser hva som spilles nå', async () => {
    const r = (await app.inject({ url: `/api/radio/spilles-na?url=${encodeURIComponent('http://stream.example/jazz')}`, headers: auth() })).json();
    expect(r).toMatchObject({ raw: 'Kygo - Firestone', artist: 'Kygo', tittel: 'Firestone' });
  });

  it('sier fra at opptak er av uten KLANG_OPPTAK_DIR', async () => {
    expect((await app.inject({ url: '/api/radio/opptak', headers: auth() })).json()).toMatchObject({ configured: false, pagaende: [], sanger: [] });
    const r = await app.inject({ method: 'POST', url: '/api/radio/opptak', headers: auth(), payload: { kanal: { navn: 'Jazz', url: 'http://stream.example/jazz' }, kategori: { type: 'artist' } } });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toContain('KLANG_OPPTAK_DIR');
  });

  it('spiller kanalen i et rom via Lyrion', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/radio/spill', headers: auth(), payload: { output: 'lms:aa:bb', kanal: { navn: 'Jazzkanalen', url: 'http://stream.example/jazz' } } });
    expect(r.statusCode).toBe(200);
    expect(JSON.stringify(lyrion)).toContain('http://stream.example/jazz');
  });
});
