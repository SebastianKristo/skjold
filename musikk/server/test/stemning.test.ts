import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { frotall } from '../src/anbefal/index.js';
import {
  passer, sangEnergi, tidspunkt, tolkSymbol, vaerTekst, velgForStemning, velgStemninger, type Tidspunkt, type Vaer,
} from '../src/stemning.js';
import { MET_USER_AGENT, tolkMet, tolkPosisjon, VaerKilde } from '../src/vaer.js';

// Lokal tid i Oslo: desember er UTC+1.
const oslo = (iso: string) => tidspunkt(new Date(iso), 'Europe/Oslo');
const regn: Vaer = { type: 'regn', tempC: 6.2 };
const sol: Vaer = { type: 'sol', tempC: 14 };

describe('tid på døgnet', () => {
  it('bruker tidssonen, ikke serverens klokke', () => {
    // 06:30 UTC er 07:30 i Oslo en onsdag.
    expect(oslo('2026-12-09T06:30:00Z')).toMatchObject({ tidsrom: 'morgen', time: 7, ukedag: 3, helg: false, festkveld: null });
    expect(oslo('2026-12-09T20:00:00Z')).toMatchObject({ tidsrom: 'kveld', time: 21 });
    expect(oslo('2026-12-09T23:30:00Z').tidsrom).toBe('natt');
  });

  it('fredag kveld og natt til lørdag er festkveld', () => {
    expect(oslo('2026-12-11T18:00:00Z').festkveld).toBe('fredag');
    expect(oslo('2026-12-12T00:30:00Z').festkveld).toBe('fredag');
    expect(oslo('2026-12-12T19:00:00Z').festkveld).toBe('lordag');
    expect(oslo('2026-12-11T10:00:00Z').festkveld).toBeNull();
  });
});

describe('regelmotoren: vær + tid → stemning', () => {
  const t = (p: Partial<Tidspunkt>): Tidspunkt => ({ tidsrom: 'morgen', time: 8, ukedag: 2, helg: false, festkveld: null, ...p });

  it('regn om morgenen gir «Regnværsmorgen» med rolige sanger', () => {
    const [forste, andre] = velgStemninger(regn, t({}));
    expect(forste).toMatchObject({ id: 'regnmorgen', tittel: 'Regnværsmorgen', forklaring: 'Regn og 6° – rolige sanger' });
    expect(forste.energi[1]).toBeLessThanOrEqual(0.5);
    expect(andre.id).toBe('roligmorgen');
  });

  it('sol om ettermiddagen gir sanger med driv', () => {
    const [s] = velgStemninger(sol, t({ tidsrom: 'ettermiddag', time: 15 }));
    expect(s).toMatchObject({ id: 'solettermiddag', tittel: 'Solskinn ettermiddag', forklaring: 'Sol og 14° – sanger med driv' });
    expect(s.energi[0]).toBeGreaterThanOrEqual(0.5);
    expect(velgStemninger({ type: 'sol', tempC: 24 }, t({ tidsrom: 'ettermiddag', time: 15 }))[0].id).toBe('sommer');
  });

  it('uten vær: bare klokka («Rolig kveld»)', () => {
    const l = velgStemninger(null, t({ tidsrom: 'kveld', time: 21 }));
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ id: 'roligkveld', tittel: 'Rolig kveld', forklaring: 'Kveld – rolige sanger' });
  });

  it('fredagskveld kommer først, også i regnvær', () => {
    const l = velgStemninger(regn, t({ tidsrom: 'kveld', time: 20, ukedag: 5, festkveld: 'fredag' }));
    expect(l.map((x) => x.id)).toEqual(['fredagskveld', 'regnkveld', 'roligkveld']);
    expect(l[0].forklaring).toBe('Regn og 6° ute – festlåter');
    expect(l[0].energi[0]).toBeGreaterThanOrEqual(0.6);
  });

  it('helgemorgen, snø og minusgrader', () => {
    const l = velgStemninger({ type: 'sno', tempC: -3.4 }, t({ ukedag: 0, helg: true }));
    expect(l[0]).toMatchObject({ id: 'helgemorgen', tittel: 'Søndagsmorgen' });
    expect(l[1]).toMatchObject({ id: 'sno', tittel: 'Snømorgen', forklaring: 'Snø og −3° – lune sanger' });
  });

  it('været uten egen regel for tiden står i forklaringen til tidslista', () => {
    const l = velgStemninger({ type: 'skyet', tempC: 9 }, t({ tidsrom: 'kveld', time: 21 }));
    expect(l).toEqual([expect.objectContaining({ id: 'roligkveld', forklaring: 'Overskyet, 9° – rolige sanger' })]);
  });

  it('tolker MET-symbolene', () => {
    expect(tolkSymbol('lightrainshowers_day')).toBe('regn');
    expect(tolkSymbol('heavysnowandthunder')).toBe('torden');
    expect(tolkSymbol('sleet')).toBe('sludd');
    expect(tolkSymbol('clearsky_night')).toBe('sol');
    expect(tolkSymbol('partlycloudy_polartwilight')).toBe('lettskyet');
    expect(tolkSymbol('fog')).toBe('take');
    expect(tolkSymbol(undefined)).toBeNull();
    expect(vaerTekst({ type: 'skyet', tempC: 9.6 })).toBe('Overskyet, 10°');
  });
});

describe('sangene som passer', () => {
  it('energi fra sjanger og tempo', () => {
    expect(sangEnergi({ genre: 'Ambient' })!).toBeLessThan(0.2);
    expect(sangEnergi({ genre: 'Heavy Metal' })!).toBeGreaterThan(0.8);
    expect(sangEnergi({ bpm: 170 })).toBe(1);
    expect(sangEnergi({ genre: 'Jazz', bpm: 170 })!).toBeGreaterThan(sangEnergi({ genre: 'Jazz' })!);
    expect(sangEnergi({})).toBeNull();
  });

  it('rolig liste: jazz og viser inn, metal ut', () => {
    const [st] = velgStemninger(regn, tidspunkt(new Date('2026-12-09T07:00:00Z')));
    expect(passer({ genre: 'Jazz' }, st)).toBeGreaterThan(0.9);
    expect(passer({ genre: 'Viser', bpm: 80 }, st)).toBeGreaterThan(0.9);
    expect(passer({ genre: 'Death Metal' }, st)).toBe(0);
    expect(passer({}, st)).toBeNull();
  });

  it('velger de som passer, og fyller bare på med ukjente når det er for få', () => {
    const [fest] = velgStemninger(null, { tidsrom: 'kveld', time: 21, ukedag: 5, helg: false, festkveld: 'fredag' });
    const sanger = [
      { id: 'a', genre: 'Disco' }, { id: 'b', genre: 'Ambient' }, { id: 'c', genre: 'Dance', bpm: 124 },
      { id: 'd', genre: 'Klassisk' }, { id: 'e' }, { id: 'f', genre: 'Hip Hop' },
    ];
    const valgt = velgForStemning(sanger, fest, 3, frotall(7)).map((s) => s.id);
    expect(valgt.sort()).toEqual(['a', 'c', 'f']);
    const fa = velgForStemning([{ id: 'x' }, { id: 'y' }, { id: 'z', genre: 'Klassisk' }], fest, 6, frotall(1)).map((s) => s.id);
    expect(fa.sort()).toEqual(['x', 'y']);
  });
});

describe('været fra MET', () => {
  const met = {
    properties: {
      timeseries: [
        { time: '2026-12-10T06:00:00Z', data: { instant: { details: { air_temperature: 4 } }, next_1_hours: { summary: { symbol_code: 'cloudy' } } } },
        { time: '2026-12-10T07:00:00Z', data: { instant: { details: { air_temperature: 6.2, wind_speed: 5 } }, next_1_hours: { summary: { symbol_code: 'rain' }, details: { precipitation_amount: 1.2 } } } },
      ],
    },
  };

  it('plukker tidspunktet nærmest nå', () => {
    expect(tolkMet(met, Date.parse('2026-12-10T07:10:00Z'))).toMatchObject({ type: 'regn', tempC: 6.2, nedborMm: 1.2, symbol: 'rain' });
    expect(tolkMet(met, Date.parse('2026-12-10T05:50:00Z'))).toMatchObject({ type: 'skyet', tempC: 4 });
    expect(tolkMet({})).toBeNull();
  });

  it('sender User-Agent, avrunder posisjonen og husker svaret', async () => {
    const kall: { url: string; ua: string | null }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      kall.push({ url, ua: new Headers(init?.headers).get('user-agent') });
      return new Response(JSON.stringify(met), { headers: { expires: new Date(Date.now() + 30 * 60_000).toUTCString() } });
    }) as unknown as typeof fetch;
    const k = new VaerKilde(f);
    const v = await k.hent(60.391234, 5.324567);
    expect(v?.type).toBeTruthy();
    await k.hent(60.39, 5.32);
    expect(kall).toHaveLength(1);
    expect(kall[0].url).toBe('https://api.met.no/weatherdata/locationforecast/2.0/compact?lat=60.39&lon=5.32');
    expect(kall[0].ua).toBe(MET_USER_AGENT);
  });

  it('feil fra MET gir null, ikke et krasj', async () => {
    const k = new VaerKilde((async () => new Response('nei', { status: 503 })) as unknown as typeof fetch);
    expect(await k.hent(60, 5)).toBeNull();
  });

  it('tolker posisjonen fra innstillingene', () => {
    expect(tolkPosisjon('60.39, 5.32')).toEqual({ lat: 60.39, lon: 5.32 });
    expect(tolkPosisjon('60.39;5.32')).toEqual({ lat: 60.39, lon: 5.32 });
    expect(tolkPosisjon('Bergen')).toBeNull();
  });

  it('API-et: «Akkurat nå» med vær, og innstillingene', async () => {
    const f = (async () => new Response(JSON.stringify({
      properties: { timeseries: [{ time: new Date().toISOString(), data: { instant: { details: { air_temperature: 6 } }, next_1_hours: { summary: { symbol_code: 'rain' } } } }] },
    }))) as unknown as typeof fetch;
    const db = new Db(':memory:');
    const { app } = await buildApp({ config: { port: 0, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch: false }, db, vaerFetch: f });
    await app.ready();
    const token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token;
    const headers = { authorization: `Bearer ${token}` };
    // Uten posisjon: bare klokka, ingen vær.
    expect((await app.inject({ url: '/api/naa', headers })).json().vaer).toBeNull();
    expect((await app.inject({ method: 'PUT', url: '/api/naa/innstillinger', headers, payload: { posisjon: 'Bergen' } })).statusCode).toBe(400);
    const inn = (await app.inject({ method: 'PUT', url: '/api/naa/innstillinger', headers, payload: { posisjon: '60.3913, 5.3221', navn: 'Bergen' } })).json();
    expect(inn).toMatchObject({ pa: true, posisjon: '60.39,5.32', navn: 'Bergen' });
    // Litt historikk med sjanger, så listene har noe å velge fra.
    for (const [i, g] of ['Jazz', 'Viser', 'Disco', 'Ambient', 'Pop', 'Rock'].entries()) {
      db.addPlay({ user_id: 1, track_id: `navidrome:s-${i}`, source_id: 'navidrome', title: `Sang ${i}`, artist: `Artist ${i}`, album: null, album_id: null, cover_id: 'c', genre: g, duration_ms: 200_000, played_ms: 200_000, played_at: new Date(Date.now() - 86400_000 * 3).toISOString() });
    }
    const naa = (await app.inject({ url: '/api/naa', headers })).json();
    expect(naa.vaer).toMatchObject({ type: 'regn', tekst: 'Regn og 6°' });
    expect(naa.sted).toBe('Bergen');
    expect(naa.lister.length).toBeGreaterThan(0);
    expect(naa.lister[0].forklaring).toMatch(/–/);
    const en = (await app.inject({ url: `/api/naa/liste/${naa.lister[0].id}`, headers })).json();
    expect(en.tracks.length).toBe(naa.lister[0].tracks.length);
    expect((await app.inject({ url: '/api/naa/liste/finnes-ikke', headers })).statusCode).toBe(404);
    await app.close();
  });
});
