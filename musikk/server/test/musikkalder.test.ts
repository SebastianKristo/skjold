import { describe, expect, it } from 'vitest';
import { Db } from '../src/db.js';
import { beregnMusikkalder, fyllInnAar, type AarRad, type Musikkalder } from '../src/musikkalder.js';
import { buildRecap } from '../src/recap.js';

const MIN = 60_000;
const rad = (title: string, year: number | null, minutter: number, artist = 'Artist'): AarRad => ({ title, artist, year, ms: minutter * MIN });
const ok = (x: ReturnType<typeof beregnMusikkalder>) => {
  if (!x || 'forLiteData' in x) throw new Error('forventet en musikkalder');
  return x as Musikkalder;
};

describe('musikkalder', () => {
  it('hører du mest på musikk fra 2004, er du 40 i 2026', () => {
    const r = ok(beregnMusikkalder([
      rad('A', 2004, 300), rad('B', 2003, 120), rad('C', 2005, 150), rad('D', 2004, 90), rad('E', 2021, 40), rad('F', 1984, 30),
    ], 2026));
    expect(r.aar).toBe(2004);
    expect(r.alder).toBe(40);
    expect(r.tiar).toBe(2000);
    expect(r.tiarNavn).toBe('2000-tallet');
    expect(r.tiarAndel).toBeGreaterThan(0.8);
    expect(r.dekning).toBe(1);
    expect(r.tiarFordeling.map((t) => t.tiar)).toEqual([1980, 2000, 2020]);
  });

  it('bruker toppen, ikke snittet, når lyttingen har to tyngdepunkt', () => {
    // Mye 1985 og litt mindre 2020: snittet ville gitt 2000, som ingen av dem hører på.
    const r = ok(beregnMusikkalder([
      rad('Gammel 1', 1985, 200), rad('Gammel 2', 1986, 180), rad('Gammel 3', 1984, 120),
      rad('Ny 1', 2020, 150), rad('Ny 2', 2021, 140),
    ], 2026));
    expect(r.aar).toBeGreaterThanOrEqual(1984);
    expect(r.aar).toBeLessThanOrEqual(1986);
    expect(r.alder).toBe(2026 - r.aar + 18);
    expect(r.tiarNavn).toBe('1980-tallet');
  });

  it('vekter etter lyttetid, ikke antall sanger', () => {
    const mange = Array.from({ length: 10 }, (_, i) => rad(`Ny ${i}`, 2024, 3));
    const r = ok(beregnMusikkalder([...mange, rad('Klassiker', 1975, 200)], 2026));
    expect(r.aar).toBe(1975);
    expect(r.alder).toBe(69);
  });

  it('bare ny musikk gir 18, ikke yngre', () => {
    const r = ok(beregnMusikkalder(Array.from({ length: 6 }, (_, i) => rad(`Ny ${i}`, 2026, 30)), 2026));
    expect(r.alder).toBe(18);
    expect(r.trekker).toEqual([]);
  });

  it('finner de sangene som trekker alderen mest opp', () => {
    const r = ok(beregnMusikkalder([
      rad('Ny', 2023, 400), rad('Ny 2', 2022, 200), rad('Ny 3', 2024, 100),
      rad('Litt gammel', 2010, 60), rad('Veldig gammel', 1969, 50), rad('Gammel lite spilt', 1960, 4),
    ], 2026));
    expect(r.trekker.map((t) => t.title)).toEqual(['Veldig gammel', 'Litt gammel', 'Ny 2']);
    expect(r.trekker[0]).toMatchObject({ year: 1969, minutter: 50 });
  });

  it('for lite data når de fleste sangene mangler år', () => {
    const r = beregnMusikkalder([rad('A', 2001, 30), rad('B', null, 200), rad('C', null, 100), rad('D', 2002, 20), rad('E', 1999, 20), rad('F', 2000, 20), rad('G', 2003, 20)], 2026);
    expect(r).toMatchObject({ forLiteData: true });
    expect((r as { dekning: number }).dekning).toBeLessThan(0.5);
    // Svært lite lytting totalt er også for lite.
    expect(beregnMusikkalder([rad('A', 2001, 3), rad('B', 2002, 3)], 2026)).toMatchObject({ forLiteData: true });
    // Ingen lytting: ikke noe kort i det hele tatt.
    expect(beregnMusikkalder([], 2026)).toBeNull();
  });

  it('ignorerer år som ikke gir mening (0, fremtiden)', () => {
    const r = ok(beregnMusikkalder([rad('A', 0, 300), rad('B', 2099, 300), ...Array.from({ length: 6 }, (_, i) => rad(`C${i}`, 1999, 120))], 2026));
    expect(r.aar).toBe(1999);
    expect(r.dekning).toBeCloseTo(720 / 1320, 2);
  });
});

describe('musikkalder i Recap', () => {
  it('fyller inn år fra albumet og regner ut alderen for brukeren', async () => {
    const db = new Db(':memory:');
    const at = new Date(Date.UTC(2026, 2, 10, 12)).toISOString();
    const play = (user: number, title: string, albumId: string | null, year: number | null, min: number) => db.addPlay({
      user_id: user, track_id: `nd:${title}`, source_id: 'nd', title, artist: 'Kari', album: 'X', album_id: albumId, cover_id: null,
      genre: null, duration_ms: 200_000, played_ms: min * MIN, played_at: at, year,
    });
    for (let i = 0; i < 6; i++) play(1, `Gammel ${i}`, 'nd:al-1', null, 40);
    play(1, 'Ny', null, 2025, 30);
    play(2, 'Annen bruker', 'nd:al-2', 2024, 500);
    expect(buildRecap(db, 2026, 1).musicAge).toMatchObject({ forLiteData: true });
    const hentet: string[] = [];
    const n = await fyllInnAar(db, async (id) => { hentet.push(id); return id === 'nd:al-1' ? 1994 : null; }, { userId: 1 });
    expect(n).toBe(1);
    expect(hentet).toEqual(['nd:al-1']);
    const age = buildRecap(db, 2026, 1).musicAge as Musikkalder;
    expect(age.aar).toBe(1994);
    expect(age.alder).toBe(50);
    expect(age.tiarNavn).toBe('1990-tallet');
    // Nye avspillinger fra samme album får året med en gang.
    play(1, 'Gammel 7', 'nd:al-1', null, 10);
    expect((db.sql.prepare("SELECT year FROM plays WHERE title = 'Gammel 7'").get() as { year: number }).year).toBe(1994);
    // Albumet slås ikke opp igjen.
    await fyllInnAar(db, async (id) => { hentet.push(id); return null; }, { userId: 1 });
    expect(hentet).toEqual(['nd:al-1']);
  });
});
