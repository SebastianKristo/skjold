import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import {
  aggreger, avrundPosisjon, byggLyttekart, finnSted, gyldigNett, lagreStedForAvspilling, lagSted, endreSted, settLyttekart,
  slettStedshistorikk, steder, tidTekst, type Avspilling, type Sted,
} from '../src/lyttekart.js';
import { buildRecap } from '../src/recap.js';

const MIN = 60_000;
const sted = (id: number, navn: string, p: Partial<Sted> = {}): Sted => ({ id, navn, rom: [], nett: [], lat: null, lon: null, ...p });
const avsp = (artist: string, title: string, minutter: number, p: Partial<Avspilling> = {}): Avspilling => ({
  track_id: `nd:${title}`, title, artist, cover_id: null, played_ms: minutter * MIN, played_at: '2026-06-01T12:00:00.000Z',
  output_id: null, room: null, net: null, lat: null, lon: null, ...p,
});

describe('stedsavrunding', () => {
  it('avrunder til to desimaler (~1 km)', () => {
    expect(avrundPosisjon(60.39123, 5.32456)).toEqual({ lat: 60.39, lon: 5.32 });
    expect(avrundPosisjon('59.9139', '10.7522')).toEqual({ lat: 59.91, lon: 10.75 });
    expect(avrundPosisjon(-33.86785, 151.20732)).toEqual({ lat: -33.87, lon: 151.21 });
  });

  it('avviser ugyldige posisjoner', () => {
    expect(avrundPosisjon(null, 5)).toBeNull();
    expect(avrundPosisjon(91, 5)).toBeNull();
    expect(avrundPosisjon(60, 181)).toBeNull();
    expect(avrundPosisjon('nord', 'vest')).toBeNull();
  });

  it('godtar bare nettverksnøkler, aldri adresser eller wifi-navn', () => {
    expect(gyldigNett('nett-3fa2k9')).toBe('nett-3fa2k9');
    expect(gyldigNett('192.168.1.20')).toBeNull();
    expect(gyldigNett('Hytta-wifi')).toBeNull();
  });

  it('finner stedet: rommet først, så nettverket, så posisjonen innen 2 km', () => {
    const hytta = sted(1, 'Hytta', { rom: ['lms:aa:bb'], lat: 61.12, lon: 8.95 });
    const hjemme = sted(2, 'Hjemme', { nett: ['nett-abc'] });
    expect(finnSted({ outputId: 'lms:aa:bb', net: 'nett-abc' }, [hytta, hjemme])?.navn).toBe('Hytta');
    expect(finnSted({ net: 'nett-abc' }, [hytta, hjemme])?.navn).toBe('Hjemme');
    expect(finnSted({ lat: 61.13, lon: 8.96 }, [hytta, hjemme])?.navn).toBe('Hytta');
    expect(finnSted({ lat: 61.3, lon: 8.95 }, [hytta, hjemme])).toBeNull();
  });
});

describe('aggregering per sted', () => {
  it('lager «Hytta: mest Vømmøl, 42 t i år» med toppartister og toppsanger', () => {
    const hytta = sted(1, 'Hytta', { rom: ['lms:hytte'] });
    const hjemme = sted(2, 'Hjemme', { nett: ['nett-hjem'] });
    const rader = [
      ...Array.from({ length: 6 }, (_, i) => avsp('Vømmøl Spellmannslag', i % 2 ? 'Vårres Vise' : 'Lærra', 300, { output_id: 'lms:hytte', room: 'Stua på hytta' })),
      avsp('Halvdan Sivertsen', 'Kjærlighetsvisa', 720, { output_id: 'lms:hytte' }),
      avsp('Röyksopp', 'Eple', 30, { net: 'nett-hjem' }),
      avsp('Röyksopp', 'Eple', 30, { net: 'nett-hjem' }),
      avsp('Ukjent', 'Et sted', 15, { net: 'nett-nytt' }),
      avsp('Kjøkkenartist', 'Kjøkkensang', 10, { output_id: 'lms:kjokken', room: 'Kjøkkenet' }),
    ];
    const k = aggreger(rader, [hytta, hjemme]);
    expect(k.steder.map((s) => s.navn)).toEqual(['Hytta', 'Hjemme']);
    const h = k.steder[0];
    expect(h.minutter).toBe(6 * 300 + 720);
    expect(h.toppArtister[0]).toMatchObject({ navn: 'Vømmøl Spellmannslag', minutter: 1800 });
    expect(h.toppSanger[0].avspillinger).toBe(3);
    expect(h.oppsummering).toBe('Hytta: mest Vømmøl Spellmannslag, 42 t i år');
    expect(k.steder[1]).toMatchObject({ avspillinger: 2, minutter: 60 });
    // Rom og nettverk uten sted foreslås, så de kan få navn.
    expect(k.ukjente.map((u) => [u.art, u.etikett])).toEqual([['nett', 'Nettverk NYTT'], ['rom', 'Kjøkkenet']]);
    expect(k.medSted).toBe(2520 + 60);
  });

  it('tidTekst', () => {
    expect(tidTekst(2520)).toBe('42 t');
    expect(tidTekst(190)).toBe('3 t 10 min');
    expect(tidTekst(25)).toBe('25 min');
  });
});

describe('lyttekartet i databasen', () => {
  const play = (db: Db, artist: string, at: string, ms = 10 * MIN) =>
    db.addPlay({ user_id: 1, track_id: `nd:${artist}`, source_id: 'nd', title: `Sang av ${artist}`, artist, album: null, album_id: null, cover_id: null, genre: null, duration_ms: ms, played_ms: ms, played_at: at });

  it('lagrer ingenting før brukeren har slått det på', () => {
    const db = new Db(':memory:');
    const id = play(db, 'A', '2026-03-01T10:00:00.000Z');
    expect(lagreStedForAvspilling(db, 1, id, { outputId: 'lms:x', lat: 60.391, lon: 5.324 })).toBe(false);
    expect(db.sql.prepare('SELECT COUNT(*) n FROM play_places').get()).toEqual({ n: 0 });
  });

  it('lagrer grovt sted, kobler til steder i ettertid, og kan slettes', () => {
    const db = new Db(':memory:');
    settLyttekart(db, 1, true);
    const a = play(db, 'Vømmøl', '2026-03-01T10:00:00.000Z', 120 * MIN);
    const b = play(db, 'Röyksopp', '2026-03-02T10:00:00.000Z');
    const c = play(db, 'Vømmøl', '2025-03-02T10:00:00.000Z');
    expect(lagreStedForAvspilling(db, 1, a, { net: 'nett-hytte', lat: 61.123456, lon: 8.954321 })).toBe(true);
    lagreStedForAvspilling(db, 1, b, { outputId: 'lms:stua', room: 'Stua' });
    lagreStedForAvspilling(db, 1, c, { net: 'nett-hytte' });
    // Posisjonen lagres avrundet.
    expect(db.sql.prepare('SELECT lat, lon FROM play_places WHERE play_id = ?').get(a)).toEqual({ lat: 61.12, lon: 8.95 });
    // Før stedet finnes: ukjent nettverk.
    expect(byggLyttekart(db, 1, '2026-01-01', '2027-01-01').ukjente.map((u) => u.art).sort()).toEqual(['nett', 'rom']);
    // Gi nettverket et navn: det du hørte der før, kommer med.
    const hytta = lagSted(db, 1, { navn: 'Hytta', nett: ['nett-hytte'] });
    const kart = byggLyttekart(db, 1, '2026-01-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z');
    expect(kart.steder).toHaveLength(1);
    expect(kart.steder[0]).toMatchObject({ navn: 'Hytta', minutter: 120, avspillinger: 1 });
    // Et rom flyttes fra ett sted til et annet.
    const hjemme = lagSted(db, 1, { navn: 'Hjemme', rom: ['lms:stua'] });
    endreSted(db, 1, hytta.id, { rom: ['lms:stua'] });
    expect(steder(db, 1).find((s) => s.id === hjemme.id)?.rom).toEqual([]);
    // Recap får de største stedene.
    expect(buildRecap(db, 2026, 1).places[0]).toMatchObject({ name: 'Hytta', artist: 'Vømmøl' });
    // Andre brukere ser ingenting.
    expect(byggLyttekart(db, 2, '2000-01-01', '2100-01-01').steder).toEqual([]);
    expect(slettStedshistorikk(db, 1)).toBe(3);
    expect(byggLyttekart(db, 1, '2000-01-01', '2100-01-01').steder).toEqual([]);
    expect(steder(db, 1)).toHaveLength(2);
    slettStedshistorikk(db, 1, true);
    expect(steder(db, 1)).toHaveLength(0);
  });

  it('API-et: samtykke, avspilling med sted, steder og sletting', async () => {
    const { app } = await buildApp({ config: { port: 0, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch: false }, db: new Db(':memory:') });
    await app.ready();
    const token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token;
    const headers = { authorization: `Bearer ${token}` };
    const spill = () => app.inject({ method: 'POST', url: '/api/plays', headers, payload: { trackId: 'navidrome:s-1', title: 'Lærra', artist: 'Vømmøl', playedMs: 200_000, durationMs: 200_000, place: { outputId: 'lms:00:11', room: 'Hytta stue' } } });
    expect((await app.inject({ url: '/api/lyttekart', headers })).json().pa).toBe(false);
    await spill();
    expect((await app.inject({ url: '/api/lyttekart', headers })).json().kart.ukjente).toEqual([]);
    await app.inject({ method: 'PUT', url: '/api/lyttekart', headers, payload: { pa: true } });
    await spill();
    const k1 = (await app.inject({ url: '/api/lyttekart', headers })).json();
    expect(k1.kart.ukjente[0]).toMatchObject({ art: 'rom', etikett: 'Hytta stue', avspillinger: 1 });
    expect((await app.inject({ method: 'POST', url: '/api/lyttekart/steder', headers, payload: { navn: ' ' } })).statusCode).toBe(400);
    const s = (await app.inject({ method: 'POST', url: '/api/lyttekart/steder', headers, payload: { navn: 'Hytta', rom: ['lms:00:11'] } })).json().sted;
    const k2 = (await app.inject({ url: '/api/lyttekart?periode=alt', headers })).json();
    expect(k2.kart.steder[0].oppsummering).toBe('Hytta: mest Vømmøl, 3 min totalt');
    expect((await app.inject({ method: 'DELETE', url: '/api/lyttekart', headers })).json().slettet).toBe(1);
    expect((await app.inject({ method: 'DELETE', url: `/api/lyttekart/steder/${s.id}`, headers })).statusCode).toBe(200);
    await app.close();
  });
});
