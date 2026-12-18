import { mkdtempSync, mkdirSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalize } from '../src/library.js';
import type { Album, Artist, Playlist, Track } from '../src/types.js';
import type { YubalJob } from '../src/yubal.js';
import { erSpilleliste, finnAlbum, finnIBiblioteket, finnSang, nesteSammeTittel, sammeArtist, sammeTittel, velgSpilleliste, velgSpor, YubalOppslag, type Søkbart } from '../src/yubalBibliotek.js';
import { mappeAdvarsel, nyttIMappa, YubalSkanning, type Skanner } from '../src/yubalSkann.js';

const spor = (id: string, title: string, artist: string, extra: Partial<Track> = {}): Track => ({ id: `nd:${id}`, sourceId: 'nd', title, artist, albumId: 'nd:al1', ...extra });

/** Et lite bibliotek: søket treffer når alle ordene i spørringen finnes i tittel eller artist (som Navidrome, uten aksenter). */
function bibliotek(tracks: Track[], albums: Album[] = [], artists: Artist[] = [], albumSpor: Record<string, Track[]> = {}) {
  const søk: string[] = [];
  const treff = (q: string, ...felt: string[]) => normalize(q).split(' ').every((w) => felt.some((f) => normalize(f).includes(w)));
  const lib: Søkbart = {
    search: async (q: string, limit = 20) => {
      søk.push(q);
      return {
        tracks: tracks.filter((t) => treff(q, t.title, t.artist)).slice(0, limit),
        albums: albums.filter((a) => treff(q, a.title, a.artist)),
        artists: artists.filter((a) => treff(q, a.name)),
        warnings: [],
      };
    },
    source: (() => ({
      album: async (id: string) => ({ id: `nd:${id}`, sourceId: 'nd', title: 'x', artist: 'x', tracks: albumSpor[id] ?? [] }),
      artist: async (id: string) => ({ ...artists.find((a) => a.id === `nd:${id}`)!, albums: Object.keys(albumSpor).map((k) => ({ id: `nd:${k}`, sourceId: 'nd', title: k, artist: 'x' })) }),
    })) as unknown as Søkbart['source'],
  };
  return { lib, søk };
}

describe('normalize og sammenligning', () => {
  it('svenske og tyske tegn blir like (NFKD tar ä, ö, ü; ß blir ss)', () => {
    expect(normalize('Två mörka ögon')).toBe('tva morka ogon');
    expect(normalize('Über')).toBe('uber');
    expect(normalize('Straße')).toBe('strasse');
    expect(normalize('Blåbærsyltetøy')).toBe('blabaersyltetoy');
  });

  it('parenteser og haler i tittelen', () => {
    expect(sammeTittel('Ya Nunca Mas (Spansk version av Never Again)', 'Ya Nunca Más')).toBe(true);
    expect(sammeTittel('As Time Goes By - 2005 Remaster', 'As Time Goes By')).toBe(true);
    expect(sammeTittel('June In January [Mono]', 'June in January')).toBe(true);
    expect(sammeTittel('Torparrock', 'Två mörka ögon')).toBe(false);
  });

  it('tilgivende tittel: starter likt eller inneholder hele ord', () => {
    expect(nesteSammeTittel('Han måste gå', 'Han måste gå (Live 1972)')).toBe(true);
    expect(nesteSammeTittel('Jag ringer på fredag', 'Jag ringer på fredag (från filmen)')).toBe(true);
    expect(nesteSammeTittel('Love', 'Lovely Day')).toBe(false);
    expect(nesteSammeTittel('Ya', 'Ya Nunca Mas')).toBe(false);
  });

  it('artist: Topic-kanaler, orkestre, flere artister, men ikke andre artister', () => {
    expect(sammeArtist('Gunnar Wiklund - Topic', 'Gunnar Wiklund')).toBe(true);
    expect(sammeArtist('Harry James & His Orchestra', 'Harry James')).toBe(true);
    expect(sammeArtist('Dean Martin', 'Dean Martin, Frank Sinatra')).toBe(true);
    expect(sammeArtist('Sven-Ingvars', 'Sven Ingvars')).toBe(true);
    expect(sammeArtist('Harry James', 'Harry Belafonte')).toBe(false);
    expect(sammeArtist('Tomas Ledin', 'Tomas Andersson Wij')).toBe(false);
    expect(sammeArtist('', 'Hvem som helst')).toBe(true);
  });
});

describe('velgSpor', () => {
  it('ingen falske treff på andre artister, selv med lik tittel', () => {
    const t = [spor('1', 'As Time Goes By', 'Dooley Wilson'), spor('2', 'As Time Goes By', 'Harry James')];
    expect(velgSpor(t, 'As Time Goes By', 'Harry James')?.id).toBe('nd:2');
    expect(velgSpor(t.slice(0, 1), 'As Time Goes By', 'Harry James')).toBeNull();
  });

  it('tilgivende treff krever kjent artist og varighet innenfor ±5 s', () => {
    const t = [spor('1', 'Han måste gå (Live)', 'Gunnar Wiklund', { durationMs: 180_000 })];
    expect(velgSpor(t, 'Han måste gå', 'Gunnar Wiklund')?.id).toBe('nd:1');
    expect(velgSpor(t, 'Han måste gå', 'Gunnar Wiklund', 183_000)?.id).toBe('nd:1');
    expect(velgSpor(t, 'Han måste gå', 'Gunnar Wiklund', 200_000)).toBeNull();
    expect(velgSpor(t, 'Han måste gå', 'Gunnar Wiklund - Topic')?.id).toBe('nd:1');
    // Ukjent artist: bare lik tittel (parenteser teller ikke), ikke den tilgivende
    expect(velgSpor(t, 'Han måste gå', '')?.id).toBe('nd:1');
    expect(velgSpor([spor('2', 'Han måste gå i natt', 'Gunnar Wiklund')], 'Han måste gå', '')).toBeNull();
    expect(velgSpor([spor('2', 'Han måste gå i natt', 'Gunnar Wiklund')], 'Han måste gå', 'Gunnar Wiklund')?.id).toBe('nd:2');
  });
});

describe('finnSang', () => {
  it('finner sangen når tittelsøket ikke treffer (aksenter i kilden)', async () => {
    const { lib } = bibliotek([spor('1', 'Två mörka ögon', 'Sven-Ingvars')]);
    // Søket «Tva morka ogon» (uten aksenter) treffer i dette biblioteket; første søk er med aksenter, og treffer også.
    expect((await finnSang(lib, 'Två mörka ögon', 'Sven-Ingvars'))?.id).toBe('nd:1');
  });

  it('prøver «artist tittel» når tittelen alene gir for mange andre treff', async () => {
    const andre = Array.from({ length: 25 }, (_, i) => spor(`x${i}`, 'June In January', `Annen artist ${i}`));
    const { lib, søk } = bibliotek([...andre, spor('dm', 'June In January', 'Dean Martin')]);
    expect((await finnSang(lib, 'June In January', 'Dean Martin'))?.id).toBe('nd:dm');
    expect(søk).toContain('Dean Martin June In January');
  });

  it('finner «Spansk version av …» med annen tittel i taggene via artistens spor', async () => {
    const { lib } = bibliotek([spor('tl', 'Ya Nunca Más', 'Tomas Ledin')]);
    expect((await finnSang(lib, 'Ya Nunca Mas (Spansk version av Never Again)', 'Tomas Ledin'))?.id).toBe('nd:tl');
  });

  it('leter gjennom artistens album når søket ikke gir sporet', async () => {
    const artist: Artist = { id: 'nd:ar1', sourceId: 'nd', name: 'Sven-Ingvars' };
    const { lib } = bibliotek([], [], [artist], { al9: [spor('t', 'Torparrock - 1966 version', 'Sven-Ingvars')] });
    expect((await finnSang(lib, 'Torparrock', 'Sven-Ingvars - Topic'))?.id).toBe('nd:t');
  });

  it('gir null for en annen artist', async () => {
    const { lib } = bibliotek([spor('1', 'Han måste gå', 'Noen andre')]);
    expect(await finnSang(lib, 'Han måste gå', 'Gunnar Wiklund')).toBeNull();
  });
});

describe('finnAlbum og finnIBiblioteket', () => {
  it('finner album med tittelforskjell', async () => {
    const album: Album = { id: 'nd:al1', sourceId: 'nd', title: 'Sven-Ingvars (Remastered)', artist: 'Sven-Ingvars' };
    const { lib } = bibliotek([], [album], [], { al1: [spor('a', 'Torparrock', 'Sven-Ingvars')] });
    expect((await finnAlbum(lib, 'Sven-Ingvars', 'Sven-Ingvars'))?.tracks.map((t) => t.id)).toEqual(['nd:a']);
  });

  it('missing etter en time, scanning før', async () => {
    const { lib } = bibliotek([]);
    const job: YubalJob = { id: 'j', url: 'https://music.youtube.com/watch?v=x', status: 'completed', progress: 100, completed_at: '2026-12-14T10:00:00Z', content_info: { title: 'Torparrock', artist: 'Sven-Ingvars' } };
    expect((await finnIBiblioteket(lib, job, undefined, Date.parse('2026-12-14T10:30:00Z'))).state).toBe('scanning');
    expect((await finnIBiblioteket(lib, job, undefined, Date.parse('2026-12-14T12:00:00Z'))).state).toBe('missing');
  });
});

describe('YubalOppslag', () => {
  it('«finnes ikke» slås opp igjen etter 5 minutter, og tøm glemmer alt', async () => {
    const c = new YubalOppslag();
    let n = 0;
    const finn = async () => (n++, { state: 'missing' as const });
    await c.slåOpp('1:j', finn, 0);
    await c.slåOpp('1:j', finn, 4 * 60_000);
    expect(n).toBe(1);
    await c.slåOpp('1:j', finn, 6 * 60_000);
    expect(n).toBe(2);
    expect([...c.ikkeFunnet()]).toEqual([['j', 'missing']]);
    c.tøm();
    await c.slåOpp('1:j', finn, 6 * 60_000 + 1);
    expect(n).toBe(3);
  });
});

describe('YubalSkanning', () => {
  const jobb = (id: string, completed_at = '2026-12-14T10:00:00Z'): YubalJob => ({ id, url: 'u', status: 'completed', progress: 100, completed_at });
  const lager = () => {
    let ids: string[] = [];
    return { hent: () => ids, lagre: (x: string[]) => { ids = x; }, get ids() { return ids; } };
  };
  const skanner = (opt: { scanning?: boolean; feil?: boolean } = {}) => {
    const s = { startet: 0, scanning: opt.scanning ?? false } as { startet: number; scanning: boolean } & Skanner;
    s.startScan = async () => { if (opt.feil) throw new Error('nede'); s.startet++; };
    s.scanStatus = async () => ({ scanning: s.scanning });
    return s;
  };
  const t0 = Date.parse('2026-12-14T10:01:00Z');

  it('ny jobb: starter skanning og merker den som sett', async () => {
    const l = lager();
    const s = skanner();
    expect(await new YubalSkanning(l).etterYubal([jobb('a')], [s], new Set(), { now: t0 })).toBe('startet');
    expect(s.startet).toBe(1);
    expect(l.ids).toEqual(['a']);
  });

  it('venter til en pågående skanning er ferdig, og merker ikke som sett før', async () => {
    const l = lager();
    const s = skanner({ scanning: true });
    const sk = new YubalSkanning(l);
    expect(await sk.etterYubal([jobb('a')], [s], new Set(), { now: t0 })).toBe('venter');
    expect(s.startet).toBe(0);
    expect(l.ids).toEqual([]);
    s.scanning = false;
    expect(await sk.etterYubal([jobb('a')], [s], new Set(), { now: t0 + 3000 })).toBe('startet');
    expect(s.startet).toBe(1);
    expect(l.ids).toEqual(['a']);
  });

  it('feil svelges ikke: jobben er ikke sett, og vi prøver igjen etter 30 s', async () => {
    const l = lager();
    const sk = new YubalSkanning(l);
    expect(await sk.etterYubal([jobb('a')], [skanner({ feil: true })], new Set(), { now: t0 })).toBe('feilet');
    expect(l.ids).toEqual([]);
    const s = skanner();
    expect(await sk.etterYubal([jobb('a')], [s], new Set(), { now: t0 + 10_000 })).toBe('feilet');
    expect(await sk.etterYubal([jobb('a')], [s], new Set(), { now: t0 + 31_000 })).toBe('startet');
    expect(l.ids).toEqual(['a']);
  });

  it('ny skanning høyst hvert 5. minutt så lenge noe ikke er funnet, og ikke etter to døgn', async () => {
    const l = lager();
    const s = skanner();
    const sk = new YubalSkanning(l);
    await sk.etterYubal([jobb('a')], [s], new Set(), { now: t0 });
    const ikke = new Set(['a']);
    expect(await sk.etterYubal([jobb('a')], [s], ikke, { now: t0 + 60_000 })).toBe('ingenting');
    expect(await sk.etterYubal([jobb('a')], [s], ikke, { now: t0 + 5 * 60_000 })).toBe('startet');
    expect(await sk.etterYubal([jobb('a')], [s], new Set(), { now: t0 + 20 * 60_000 })).toBe('ingenting');
    expect(await sk.etterYubal([jobb('a')], [s], ikke, { now: t0 + 3 * 24 * 60 * 60_000 })).toBe('ingenting');
    expect(s.startet).toBe(2);
  });

  it('knappen tvinger skanning, men ikke to ganger på rad', async () => {
    const s = skanner();
    const sk = new YubalSkanning(lager());
    expect(await sk.etterYubal([], [s], new Set(), { now: t0, tving: true })).toBe('startet');
    expect(await sk.etterYubal([], [s], new Set(), { now: t0 + 5000, tving: true })).toBe('startet');
    expect(s.startet).toBe(1);
  });
});

describe('musikkmappa', () => {
  const lagMappe = (alder: number) => {
    const rot = mkdtempSync(join(tmpdir(), 'musikk-'));
    mkdirSync(join(rot, 'Sven-Ingvars', '1966 - Album'), { recursive: true });
    const t = (Date.now() - alder) / 1000;
    for (const d of [join(rot, 'Sven-Ingvars', '1966 - Album'), join(rot, 'Sven-Ingvars'), rot]) utimesSync(d, t, t);
    return rot;
  };
  const jobb = (min: number): YubalJob => ({ id: 'j', url: 'u', status: 'completed', progress: 100, completed_at: new Date(Date.now() - min * 60_000).toISOString() });

  it('ser nye mapper', async () => {
    const rot = lagMappe(0);
    expect(await nyttIMappa(rot, Date.now() - 60_000)).toBe(true);
    expect(await nyttIMappa(join(rot, 'finnes-ikke'), 0)).toBeNull();
  });

  it('advarer bare når ingenting nytt har kommet siden Yubal ble ferdig', async () => {
    const gammel = lagMappe(24 * 60 * 60_000);
    expect(await mappeAdvarsel(gammel, [jobb(60)], new Set(['j']))).toMatch(/samme musikkmappe som Navidrome leser/);
    expect(await mappeAdvarsel(gammel, [jobb(60)], new Set())).toBeNull();
    expect(await mappeAdvarsel(gammel, [jobb(5)], new Set(['j']))).toBeNull();
    expect(await mappeAdvarsel(undefined, [jobb(60)], new Set(['j']))).toBeNull();
    const ny = lagMappe(30 * 60_000);
    expect(await mappeAdvarsel(ny, [jobb(60)], new Set(['j']))).toBeNull();
  });
});

describe('spillelister fra Yubal', () => {
  const liste = (id: string, name: string, extra: Partial<Playlist> = {}): Playlist => ({ id: `nd:${id}`, sourceId: 'nd', name, ...extra });
  const job = (title: string, kind = 'playlist', completed = '2026-12-16T10:00:00Z'): YubalJob => ({
    id: 'j1',
    url: 'https://music.youtube.com/playlist?list=PL123',
    status: 'completed',
    progress: 100,
    completed_at: completed,
    content_info: { title, artist: 'Meg', kind },
  });
  function medLister(lister: Playlist[], sporI: Record<string, Track[]>): Søkbart {
    const { lib } = bibliotek([]);
    return {
      ...lib,
      playlists: async () => ({ playlists: lister, warnings: [] }),
      source: (() => ({ playlist: async (id: string) => ({ ...lister.find((p) => p.id === `nd:${id}`)!, tracks: sporI[id] ?? [] }) })) as unknown as Søkbart['source'],
    };
  }

  it('godtar bare én skrivebeskyttet liste med riktig navn og antall', async () => {
    const j = job('2000');
    j.content_info!.track_count = 1;
    const p = liste('p1', '2000', { smart: true, trackCount: 1 });
    const finn = (l: Playlist[]) => finnIBiblioteket(medLister(l, { p1: [spor('a', 'A', 'X')] }), j);
    expect((await finn([p])).state).toBe('ready');
    expect((await finn([{ ...p, trackCount: 2 }])).state).not.toBe('ready');
    expect((await finn([p, { ...p, id: 'nd:p2' }])).state).not.toBe('ready');
  });

  it('kjenner igjen spillelister', () => {
    expect(erSpilleliste(job('2000'))).toBe(true);
    expect(erSpilleliste(job('OK Computer', 'album'))).toBe(false);
  });

  it('finner spillelista med Yubal-merket i navnet, ikke et album med samme navn', async () => {
    const lib = medLister([liste('p1', '2000 [n2g-XhDv]', { trackCount: 2 }), liste('p2', '2001')], { p1: [spor('a', 'Sang A', 'X'), spor('b', 'Sang B', 'Y')] });
    const v = await finnIBiblioteket(lib, job('2000'), undefined, Date.parse('2026-12-16T10:05:00Z'));
    expect(v).toMatchObject({ state: 'ready', kind: 'playlist', playlistId: 'nd:p1' });
    expect(v.state === 'ready' && v.tracks.map((t) => t.id)).toEqual(['nd:a', 'nd:b']);
  });

  it('finner riktig M3U8 med endret navn og samme liste-ID', async () => {
    const lib = medLister([liste('a', 'Før', { trackCount: 8 }), liste('b', 'Etter [PL123].m3u8', { smart: true })],
      { a: [spor('a', 'Feil', 'X')], b: [spor('b', 'Rett', 'Y')] });
    expect(await finnIBiblioteket(lib, job('Før'))).toMatchObject({ state: 'ready', playlistId: 'nd:b' });
  });

  it('prøver neste kilde når den første listen er tom', async () => {
    const lib = medLister([liste('a', 'Helg', { trackCount: 8 }), liste('b', 'Helg [x].m3u')],
      { b: [spor('b', 'Sang', 'Y')] });
    expect(await finnIBiblioteket(lib, job('Helg'))).toMatchObject({ state: 'ready', playlistId: 'nd:b' });
  });

  it('skiller lister uten PL-prefiks fra album når typen mangler', () => {
    const utenType = job('Helg', '');
    expect(erSpilleliste({ ...utenType, url: utenType.url.replace('PL123', 'LM') })).toBe(true);
    expect(erSpilleliste({ ...utenType, url: utenType.url.replace('PL123', 'OLAK5uy_456') })).toBe(false);
  });

  it('velger lista med flest sanger, og hopper over smarte lister', () => {
    const v = velgSpilleliste([liste('s', 'Musikk', { smart: true, trackCount: 99 }), liste('a', 'Musikk [x1]', { trackCount: 3 }), liste('b', 'musikk', { trackCount: 10 })], 'Musikk');
    expect(v?.id).toBe('nd:b');
    expect(velgSpilleliste([liste('a', '2000 og litt')], '2000')).toBeNull();
  });

  it('venter på skanning, og sier «finnes ikke» etter en time', async () => {
    const lib = medLister([], {});
    expect(await finnIBiblioteket(lib, job('2000'), undefined, Date.parse('2026-12-16T10:05:00Z'))).toEqual({ state: 'scanning' });
    expect(await finnIBiblioteket(lib, job('2000'), undefined, Date.parse('2026-12-16T12:00:00Z'))).toEqual({ state: 'missing' });
  });
});

it('godtar entydig albumartist på samleplate uten å bytte ut utøveren', async () => {
  const t = spor('a', 'Vinter', 'Sol');
  const finn = (tracks: Track[], album: Track[]) => finnSang(bibliotek(tracks, [], [], { al1: album }).lib, 'Vinter', 'x artist');
  const lib = bibliotek([t], [], [], { al1: [t] }).lib;
  const medAlbum = (tracks: Track[]) => ({ ...lib, source: (() => ({
    album: async () => ({ artist: 'Flere artister', tracks }),
  })) as unknown as Søkbart['source'] });
  expect(await finnSang(medAlbum([t]), 'Vinter', 'Flere artister')).toEqual(t);
  expect(await finnSang(medAlbum([]), 'Vinter', 'Flere artister')).toBeNull();
  expect(await finn([t], [t])).toBeNull();
  expect(await finnSang({ ...medAlbum([t]), search: bibliotek([t, spor('b','Vinter','Måne')]).lib.search }, 'Vinter', 'Flere artister')).toBeNull();
});
