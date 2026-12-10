import { afterAll, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseBuffer } from 'music-metadata';
import { Db } from '../src/db.js';
import { id3v2 } from '../src/mediefiler.js';
import { iVindu, kategoriNavn, opptakSti, RadioOpptak, SangDeler, vurderSang, type FerdigBit } from '../src/radioopptak.js';
import { fakeApner, icyStrom } from './icy.js';

const mapper: string[] = [];
afterAll(() => { for (const d of mapper) rmSync(d, { recursive: true, force: true }); });

describe('hva som er en sang', () => {
  it('godtar «Artist - Tittel» som er lange nok', () => {
    expect(vurderSang('a-ha - Take On Me', 225, 'NRK P1')).toEqual({ ok: true, artist: 'a-ha', tittel: 'Take On Me' });
  });

  it('hopper over korte biter, tom tittel, kanalnavnet, reklame og nyheter', () => {
    expect(vurderSang('a-ha - Take On Me', 40, 'NRK P1')).toMatchObject({ ok: false, grunn: 'for kort' });
    expect(vurderSang('', 200, 'NRK P1')).toMatchObject({ ok: false, grunn: 'tom tittel' });
    expect(vurderSang('NRK P1', 200, 'NRK P1')).toMatchObject({ ok: false, grunn: 'kanalnavnet' });
    expect(vurderSang('NRK P1 - Morgen', 200, 'NRK P1')).toMatchObject({ ok: false, grunn: 'kanalnavnet' });
    expect(vurderSang('Reklame', 120, 'Radio Norge')).toMatchObject({ ok: false });
    expect(vurderSang('Nyheter - Dagsnytt', 300, 'Radio Norge')).toMatchObject({ ok: false });
    expect(vurderSang('Hør mer på www.radio.no', 120, 'Radio Norge')).toMatchObject({ ok: false });
    expect(vurderSang('Bare en tittel', 200, 'Radio Norge')).toMatchObject({ ok: false, grunn: 'mangler artist' });
    expect(vurderSang('Pink Floyd - Echoes', 23 * 60, 'Radio Norge')).toMatchObject({ ok: false, grunn: 'for lang' });
  });
});

describe('mapper og filnavn for opptak', () => {
  it('lager <Kategori>/<Artist>/<Artist> - <Tittel>.<ext>, eller bare artistmappa', () => {
    expect(opptakSti('/m', 'Pop', 'Sigrid', 'Strangers', 'mp3')).toBe('/m/Pop/Sigrid/Sigrid - Strangers.mp3');
    expect(opptakSti('/m', null, 'AC/DC', 'T.N.T.', 'aac')).toBe('/m/AC-DC/AC-DC - T.N.T.aac');
  });

  it('velger kategori: artist, sjanger fra kanalen, eller egen', () => {
    expect(kategoriNavn({ type: 'artist' }, { sjangre: ['pop'] })).toBeNull();
    expect(kategoriNavn({ type: 'sjanger' }, { sjangre: ['norway', 'classical'] })).toBe('Klassisk');
    expect(kategoriNavn({ type: 'sjanger' }, { sjangre: ['indie rock'] })).toBe('Indie Rock');
    expect(kategoriNavn({ type: 'sjanger' }, { sjangre: [] })).toBe('Radio');
    expect(kategoriNavn({ type: 'egen', navn: 'Hytta/2026' }, { sjangre: [] })).toBe('Hytta-2026');
  });

  it('skriver ID3-tagger som andre programmer kan lese', async () => {
    const meta = await parseBuffer(new Uint8Array(Buffer.concat([id3v2({ artist: 'Sigrid', tittel: 'Strangers', album: 'NRK P3', sjanger: 'Pop' }), Buffer.alloc(64)])), { mimeType: 'audio/mpeg' });
    expect(meta.common).toMatchObject({ artist: 'Sigrid', title: 'Strangers', album: 'NRK P3', genres: ['Pop'] });
  });
});

describe('oppdeling ved tittelbytte', () => {
  it('lagrer bare hele sanger: ikke den første (startet midt i) eller den siste (avbrutt)', () => {
    const ferdige: FerdigBit[] = [];
    const kastet: string[] = [];
    const d = new SangDeler({ bytesPerSek: 10, ferdig: (b) => ferdige.push(b), kastet: (raw, grunn) => kastet.push(`${raw}: ${grunn}`) });
    d.lyd(Buffer.alloc(50)); // før første tittel: ingenting
    d.nyTittel('Midt i - Sang');
    d.lyd(Buffer.alloc(300));
    d.nyTittel('A - En');
    d.lyd(Buffer.alloc(700));
    d.lyd(Buffer.alloc(300));
    d.nyTittel('A - En'); // samme tittel igjen: ingen ny sang
    d.lyd(Buffer.alloc(200));
    d.nyTittel('B - To');
    d.lyd(Buffer.alloc(100));
    d.stopp();
    expect(ferdige.map((f) => [f.raw, f.bytes, f.sekunder])).toEqual([['A - En', 1200, 120]]);
    expect(Buffer.concat(ferdige[0]!.data).length).toBe(1200);
    expect(kastet).toEqual(['Midt i - Sang: startet midt i', 'B - To: ikke ferdig']);
  });

  it('bruker klokka når kanalen ikke sier bitraten', () => {
    let t = 0;
    const ferdige: FerdigBit[] = [];
    const d = new SangDeler({ naa: () => t, ferdig: (b) => ferdige.push(b) });
    d.nyTittel('X - Start');
    d.nyTittel('A - En');
    t = 95_000;
    d.nyTittel('B - To');
    expect(ferdige[0]!.sekunder).toBe(95);
  });
});

describe('planlagte opptak', () => {
  const d = (s: string) => new Date(s);
  it('finner vinduet, også over midnatt og bare på valgte dager', () => {
    expect(iVindu('20:00', '22:00', [], d('2026-12-10T21:15:00'))).toBe(true);
    expect(iVindu('20:00', '22:00', [], d('2026-12-10T22:00:00'))).toBe(false);
    expect(iVindu('23:00', '01:00', [], d('2026-12-11T00:30:00'))).toBe(true);
    // 10.12.2026 er en torsdag (4).
    expect(iVindu('20:00', '22:00', [4], d('2026-12-10T20:30:00'))).toBe(true);
    expect(iVindu('20:00', '22:00', [5], d('2026-12-10T20:30:00'))).toBe(false);
    expect(iVindu('23:00', '01:00', [4], d('2026-12-11T00:30:00'))).toBe(true);
  });
});

describe('opptak fra en kanal', () => {
  it('tar opp hele sanger, hopper over reklame, korte biter og duplikater, og ber om ny skanning', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'klang-opptak-'));
    mapper.push(dir);
    // 1 kbps = 125 byte per sekund, så 10 000 byte = 80 s.
    const lyd = (n: number, b: number) => Buffer.alloc(n, b);
    const strom = icyStrom(500, [
      { lyd: lyd(2000, 1), tittel: 'Kygo - Firestone' }, // startet midt i
      { lyd: lyd(10_000, 2), tittel: 'a-ha - Take On Me' },
      { lyd: lyd(10_000, 3), tittel: 'Reklame' },
      { lyd: lyd(3000, 4), tittel: 'Sigrid - Kort' }, // 24 s
      { lyd: lyd(10_000, 5), tittel: 'Sigrid - Strangers' },
      { lyd: lyd(10_000, 6), tittel: 'A-ha - Take on me' }, // finnes fra før
      { lyd: lyd(10_000, 7), tittel: 'Kygo - Siste' }, // avbrutt
    ]);
    let skann = 0;
    const db = new Db(':memory:');
    const o = new RadioOpptak({
      db, dir,
      apne: fakeApner(strom, { 'icy-metaint': '500', 'icy-br': '1', 'content-type': 'audio/mpeg' }, 333),
      rescan: () => { skann++; },
      vent: async () => undefined,
    });
    const p = o.start({ id: 'rb:x', navn: 'Radio Test', url: 'http://radio.example/test', sjangre: ['pop'] }, { type: 'sjanger' });
    for (let i = 0; i < 200 && o.pagaende()[0]!.aktiv; i++) await new Promise((r) => setTimeout(r, 5));
    const sanger = o.sanger();
    expect(sanger.map((s) => `${s.artist} - ${s.tittel}`).sort()).toEqual(['Sigrid - Strangers', 'a-ha - Take On Me']);
    const takeOnMe = readFileSync(join(dir, 'Pop', 'a-ha', 'a-ha - Take On Me.mp3'));
    expect(takeOnMe.subarray(0, 3).toString()).toBe('ID3');
    expect(takeOnMe.subarray(takeOnMe.length - 10_000).every((x) => x === 2)).toBe(true);
    expect(existsSync(join(dir, 'Pop', 'Kygo'))).toBe(false);
    const meta = await parseBuffer(new Uint8Array(takeOnMe), { mimeType: 'audio/mpeg' });
    expect(meta.common).toMatchObject({ artist: 'a-ha', title: 'Take On Me', album: 'Radio Test' });
    expect(o.pagaende()[0]).toMatchObject({ id: p.id, aktiv: false });
    expect(o.pagaende()[0]!.hoppet).toBeGreaterThanOrEqual(3);
    expect(o.kanalKategorier()['rb:x']).toEqual({ type: 'sjanger' });

    expect(o.slettSang(sanger.find((s) => s.artist === 'Sigrid')!.id)).toBe(true);
    expect(existsSync(join(dir, 'Pop', 'Sigrid', 'Sigrid - Strangers.mp3'))).toBe(false);
    expect(skann).toBe(0); // skanningen venter to minutter, så flere sanger tas med samme gang
  });

  it('sier fra når kanalen ikke sender sangtitler', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'klang-opptak-'));
    mapper.push(dir);
    const o = new RadioOpptak({ db: new Db(':memory:'), dir, apne: fakeApner(Buffer.alloc(1000), { 'content-type': 'audio/mpeg' }), vent: async () => undefined });
    o.start({ id: 'rb:y', navn: 'Uten', url: 'http://radio.example/uten', sjangre: [] }, { type: 'artist' });
    for (let i = 0; i < 100 && o.pagaende()[0]!.aktiv; i++) await new Promise((r) => setTimeout(r, 5));
    expect(o.pagaende()[0]!.feil).toContain('ICY');
  });

  it('er av uten KLANG_OPPTAK_DIR', () => {
    const o = new RadioOpptak({ db: new Db(':memory:') });
    expect(() => o.start({ id: 'rb:z', navn: 'Z', url: 'http://radio.example/z', sjangre: [] }, { type: 'artist' })).toThrow(/KLANG_OPPTAK_DIR/);
  });
});
