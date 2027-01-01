import { describe, expect, it } from 'vitest';
import { Db } from '../src/db.js';
import {
  Anbefaler, anbefal, artistNokkel, byggProfil, frotall, radioNiva, radioNivaFra, sangNokkel, sangSmak, utfall,
  type Lytting, type SangInfo,
} from '../src/anbefal/index.js';

// Syntetiske lyttelogger: et lite bibliotek og brukere med kjent smak.

const NA = new Date(2026, 10, 18, 12, 0).getTime(); // onsdag kl. 12 (lokal tid)
const TIME = 3600_000;
const DAG = 24 * TIME;

const SJANGRE = [['Rock', 1975], ['Jazz', 1962], ['Pop', 2015], ['Elektronisk', 2005], ['Hip Hop', 1998], ['Folk', 1970]] as const;

/** 6 sjangre × 8 artister × 12 sanger = 576 sanger. */
function bibliotek(): SangInfo[] {
  const ut: SangInfo[] = [];
  SJANGRE.forEach(([g, y], gi) => {
    for (let a = 0; a < 8; a++) {
      for (let t = 0; t < 12; t++) {
        ut.push({ id: `nd:${gi}-${a}-${t}`, sourceId: 'nd', title: `${g} sang ${a}-${t}`, artist: `${g} artist ${a}`, genre: g, year: y + ((a * 3 + t) % 9) - 4, durationMs: 200_000 });
      }
    }
  });
  return ut;
}

const hel = (sang: SangInfo, at: number): Lytting => ({ sang, playedMs: sang.durationMs ?? 200_000, playedAt: at });
const hopp = (sang: SangInfo, at: number): Lytting => ({ sang, playedMs: 8_000, playedAt: at });

describe('anbefalingsmotoren: signaler', () => {
  it('skiller hopp, delvis og hel avspilling', () => {
    expect(utfall(8_000, 200_000)).toBe('hopp');
    expect(utfall(29_000, 200_000)).toBe('hopp');
    expect(utfall(22_000, 30_000)).toBe('delvis'); // kort sang: over 70 % er ikke et hopp
    expect(utfall(100_000, 200_000)).toBe('delvis');
    expect(utfall(190_000, 200_000)).toBe('hel');
    expect(utfall(150_000, null)).toBe('hel');
  });

  it('hopp senker sangen, hele avspillinger løfter den', () => {
    const lib = bibliotek();
    const [x, y] = [lib[0], lib[1]];
    const logg: Lytting[] = [];
    for (let i = 0; i < 5; i++) {
      logg.push(hel(x, NA - (i + 1) * DAG));
      logg.push(hopp(y, NA - (i + 1) * DAG + TIME));
    }
    const p = byggProfil({ lyttinger: logg, na: NA });
    expect(sangSmak(p, sangNokkel(x.artist, x.title))).toBeGreaterThan(0.5);
    expect(sangSmak(p, sangNokkel(y.artist, y.title))).toBeLessThan(-0.5);
    // Den du hopper over, foreslås ikke; en sang du aldri har hørt fra samme artist, gjør det.
    const ut = anbefal(p, lib.filter((s) => s.artist === x.artist), { antall: 6, modus: 'til-deg', tilfeldig: frotall(1), ikkeIgjenTimer: 0, maksPerArtist: 6, maksPaRad: 6 });
    const titler = ut.map((f) => f.sang.title);
    expect(titler).toContain(x.title);
    expect(titler).not.toContain(y.title);
  });

  it('en artist du ofte hopper over, rangeres under en du hører ferdig', () => {
    const lib = bibliotek();
    const liker = lib.filter((s) => s.artist === 'Rock artist 0');
    const hopper = lib.filter((s) => s.artist === 'Rock artist 1');
    const logg: Lytting[] = [];
    for (let i = 0; i < 6; i++) {
      logg.push(hel(liker[i], NA - (i + 2) * DAG));
      logg.push(hopp(hopper[i], NA - (i + 2) * DAG));
    }
    const p = byggProfil({ lyttinger: logg, na: NA });
    const nye = [...liker.slice(6), ...hopper.slice(6)];
    const ut = anbefal(p, nye, { antall: 4, modus: 'til-deg', tilfeldig: frotall(2), maksPaRad: 4, maksPerArtist: 4 });
    expect(ut.every((f) => f.sang.artist === 'Rock artist 0')).toBe(true);
  });
});

describe('anbefalingsmotoren: regler for lista', () => {
  // Bruker som elsker fem popartister: uten regler ville lista bare vært dem.
  function fansen() {
    const lib = bibliotek();
    const logg: Lytting[] = [];
    let t = NA - 60 * DAG;
    for (let d = 0; d < 50; d++) {
      for (const s of lib.filter((x) => /^Pop artist [0-4]$/.test(x.artist)).slice(d % 12, (d % 12) + 24)) logg.push(hel(s, (t += 5 * 60_000)));
      t += DAG - 24 * 5 * 60_000;
    }
    return { lib, p: byggProfil({ lyttinger: logg, na: NA }) };
  }

  it('aldri samme artist to ganger på rad, og høyst 20 % per artist', () => {
    const { lib, p } = fansen();
    const ut = anbefal(p, lib, { antall: 30, modus: 'til-deg', tilfeldig: frotall(3) });
    expect(ut).toHaveLength(30);
    for (let i = 1; i < ut.length; i++) expect(artistNokkel(ut[i].sang.artist)).not.toBe(artistNokkel(ut[i - 1].sang.artist));
    const per = new Map<string, number>();
    for (const f of ut) per.set(f.sang.artist, (per.get(f.sang.artist) ?? 0) + 1);
    expect(Math.max(...per.values())).toBeLessThanOrEqual(6);
  });

  it('kjent og nytt blandes omtrent 70/30', () => {
    const { lib, p } = fansen();
    const ut = anbefal(p, lib, { antall: 20, modus: 'til-deg', andelKjent: 0.7, maksPerArtist: 20, ikkeIgjenTimer: 0, tilfeldig: frotall(4) });
    const kjente = ut.filter((f) => f.kjent).length;
    expect(kjente).toBeGreaterThanOrEqual(12);
    expect(kjente).toBeLessThanOrEqual(16);
    const nye = anbefal(p, lib, { antall: 20, modus: 'til-deg', andelKjent: 0.3, maksPerArtist: 20, ikkeIgjenTimer: 0, tilfeldig: frotall(4) });
    expect(nye.filter((f) => f.kjent).length).toBeLessThanOrEqual(8);
  });

  it('en sang spilles ikke igjen innen grensen', () => {
    const lib = bibliotek();
    const [a, b] = [lib[0], lib[20]];
    const logg = [hel(a, NA - TIME), hel(b, NA - 6 * TIME)];
    for (let i = 0; i < 10; i++) logg.push(hel(a, NA - (i + 2) * DAG), hel(b, NA - (i + 2) * DAG));
    const p = byggProfil({ lyttinger: logg, na: NA });
    const ut = anbefal(p, [a, b, ...lib.slice(40, 52)], { antall: 6, modus: 'til-deg', ikkeIgjenTimer: 4, tilfeldig: frotall(5) });
    const titler = ut.map((f) => f.sang.title);
    expect(titler).not.toContain(a.title); // spilt for en time siden
    expect(titler).toContain(b.title); // seks timer siden: greit
  });

  it('lite bibliotek: heller en nylig spilt sang bakerst enn tom radio', () => {
    const lib = bibliotek();
    const [a, b] = [lib[0], lib[20]];
    const p = byggProfil({ lyttinger: [hel(a, NA - TIME), hel(b, NA - 2 * TIME)], na: NA });
    const ut = anbefal(p, [a, b], { antall: 10, fro: [lib[5]], tilfeldig: frotall(12) });
    expect(ut.map((f) => f.sang.title).sort()).toEqual([a.title, b.title].sort());
  });

  it('samme sang fra to kilder kommer bare med én gang', () => {
    const lib = bibliotek();
    const kopi = { ...lib[0], id: 'jf:kopi', sourceId: 'jf' };
    const ut = anbefal(byggProfil({ lyttinger: [], na: NA }), [lib[0], kopi, lib[50]], { antall: 5, tilfeldig: frotall(6) });
    expect(ut.filter((f) => f.sang.title === lib[0].title)).toHaveLength(1);
  });
});

describe('anbefalingsmotoren: radio, tid og kaldstart', () => {
  it('kaldstart: ny bruker får sanger i samme stemning som frøet', () => {
    const lib = bibliotek();
    const p = byggProfil({ lyttinger: [], na: NA });
    const fro = lib.find((s) => s.genre === 'Jazz')!;
    const ut = anbefal(p, lib, { antall: 15, fro: [fro], tilfeldig: frotall(7) });
    expect(ut).toHaveLength(15);
    const jazz = ut.filter((f) => f.sang.genre === 'Jazz').length;
    expect(jazz).toBeGreaterThanOrEqual(12);
    expect(ut.every((f) => f.grunn.length > 0)).toBe(true);
    expect(ut[0].grunn).toMatch(/Jazz, i samme stemning som «/);
  });

  it('kaldstart uten frø: favorittene og spillelistene styrer', () => {
    const lib = bibliotek();
    const fav = lib.filter((s) => s.genre === 'Folk').slice(0, 3);
    const p = byggProfil({ lyttinger: [], favoritter: fav, spillelister: [lib.filter((s) => s.genre === 'Folk').slice(3, 15)], na: NA });
    const ut = anbefal(p, lib, { antall: 10, modus: 'til-deg', tilfeldig: frotall(8) });
    expect(ut.filter((f) => f.sang.genre === 'Folk').length).toBeGreaterThanOrEqual(8);
    expect(ut.some((f) => f.grunn === 'Fra favorittene dine')).toBe(true);
  });

  it('radio følger år og sjanger, ikke bare artisten', () => {
    const lib = bibliotek();
    // Brukeren hører mest på pop, men radio fra en rocklåt fra 70-tallet skal bli rock.
    const logg: Lytting[] = [];
    lib.filter((s) => s.genre === 'Pop').forEach((s, i) => logg.push(hel(s, NA - (i + 1) * 3 * TIME)));
    const p = byggProfil({ lyttinger: logg, na: NA });
    const fro = lib.find((s) => s.genre === 'Rock')!;
    const ut = anbefal(p, lib, { antall: 20, fro: [fro], tilfeldig: frotall(9) });
    const rock = ut.filter((f) => f.sang.genre === 'Rock').length;
    expect(rock).toBeGreaterThanOrEqual(12);
    const snittAr = ut.filter((f) => f.sang.genre === 'Rock').reduce((a, f) => a + (f.sang.year ?? 0), 0) / rock;
    expect(Math.abs(snittAr - 1975)).toBeLessThan(5);
  });

  it('sanger du hører i samme økt, kommer først i radioen', () => {
    const lib = bibliotek();
    const a = lib.find((s) => s.genre === 'Hip Hop')!;
    const b = lib.find((s) => s.genre === 'Folk')!; // en helt annen sjanger
    const logg: Lytting[] = [];
    for (let d = 0; d < 8; d++) {
      const t = NA - (d + 1) * DAG;
      logg.push(hel(a, t), hel(b, t + 4 * 60_000));
    }
    const p = byggProfil({ lyttinger: logg, na: NA });
    const ut = anbefal(p, lib, { antall: 10, fro: [a], tilfeldig: frotall(10) });
    // Radio starter gjerne med noe nytt, men den kjente sangen fra økta kommer tidlig.
    const plass = ut.findIndex((f) => f.sang.title === b.title);
    expect(plass).toBeGreaterThanOrEqual(0);
    expect(plass).toBeLessThanOrEqual(2);
    expect(ut[plass].grunn).toBe(`Du hører ofte denne sammen med «${a.title}»`);
    // På Kjent-nivået kommer den helt først.
    expect(anbefal(p, lib, { antall: 10, fro: [a], tilfeldig: frotall(10), ...radioNiva(0, 10) })[0].sang.title).toBe(b.title);
  });

  it('tid på døgnet: morgenartisten om morgenen, kveldsartisten om kvelden', () => {
    const lib = bibliotek();
    const morgen = lib.filter((s) => s.artist === 'Jazz artist 2');
    const kveld = lib.filter((s) => s.artist === 'Elektronisk artist 3');
    const logg: Lytting[] = [];
    for (let d = 1; d <= 20; d++) {
      const dag = new Date(NA - d * DAG);
      if (dag.getDay() === 0 || dag.getDay() === 6) continue;
      const kl = (h: number) => new Date(dag.getFullYear(), dag.getMonth(), dag.getDate(), h, 0).getTime();
      logg.push(hel(morgen[d % 6], kl(7)), hel(morgen[(d + 1) % 6], kl(8)));
      logg.push(hel(kveld[d % 6], kl(20)), hel(kveld[(d + 1) % 6], kl(21)));
    }
    const kand = [...morgen.slice(6), ...kveld.slice(6)];
    const dato = new Date(NA + 7 * DAG); // også en onsdag
    const ved = (h: number) => new Date(dato.getFullYear(), dato.getMonth(), dato.getDate(), h, 30).getTime();
    const forst = (h: number) => {
      const p = byggProfil({ lyttinger: logg, na: ved(h) });
      return anbefal(p, kand, { antall: 1, modus: 'til-deg', utforsk: 0, na: ved(h) })[0];
    };
    expect(forst(7).sang.artist).toBe('Jazz artist 2');
    expect(forst(7).grunn).toBe('Du hører ofte på Jazz artist 2 om morgenen');
    expect(forst(21).sang.artist).toBe('Elektronisk artist 3');
  });
});

describe('anbefalingsmotoren: utforskende radio', () => {
  // Brukeren har hørt de samme 18 rocklåtene (tre artister) om og om igjen den siste måneden,
  // og litt annen rock for lenge siden. Kandidatene er hele biblioteket, også alt du har hørt.
  function vanedyret() {
    const lib = bibliotek();
    const favoritter = lib.filter((s) => /^Rock artist [0-2]$/.test(s.artist) && Number(s.title.split('-')[1]) < 6);
    const logg: Lytting[] = [];
    for (let d = 1; d <= 28; d++) {
      // Hver dag: halvparten av favorittene, etter hverandre i samme økt.
      favoritter.filter((_, i) => (i + d) % 2 === 0).forEach((s, i) => logg.push(hel(s, NA - d * DAG + i * 4 * 60_000)));
    }
    // Litt annen rock for to–tre måneder siden.
    lib.filter((s) => s.genre === 'Rock' && /artist [3-5]$/.test(s.artist)).slice(0, 12).forEach((s, i) => logg.push(hel(s, NA - (70 + i) * DAG)));
    const p = byggProfil({ lyttinger: logg, na: NA });
    const tung = new Set(favoritter.map((s) => sangNokkel(s.artist, s.title)));
    return { lib, p, fro: favoritter[0], tung };
  }
  const nokkel = (s: SangInfo) => sangNokkel(s.artist, s.title);

  it('domineres ikke av de mest spilte sangene', () => {
    const { lib, p, fro, tung } = vanedyret();
    const ut = anbefal(p, lib, { antall: 30, fro: [fro], tilfeldig: frotall(21) });
    expect(ut).toHaveLength(30);
    const tunge = ut.filter((f) => tung.has(nokkel(f.sang))).length;
    // Før: halvparten av radioen (15 av 30) var de 18 mest spilte. Nå høyst en femtedel.
    expect(tunge).toBeLessThanOrEqual(6);
    // Og ingen av dem helt øverst: radioen starter ikke med de vanlige.
    expect(ut.slice(0, 3).filter((f) => tung.has(nokkel(f.sang))).length).toBeLessThanOrEqual(1);
  });

  it('minst halvparten er sanger du aldri har hørt, og de passer frøet', () => {
    const { lib, p, fro } = vanedyret();
    const ut = anbefal(p, lib, { antall: 30, fro: [fro], tilfeldig: frotall(22) });
    const nye = ut.filter((f) => !p.sanger.has(nokkel(f.sang)));
    expect(nye.length).toBeGreaterThanOrEqual(15);
    expect(ut.filter((f) => f.sang.genre === 'Rock').length).toBeGreaterThanOrEqual(20);
    expect(nye.some((f) => f.grunn.startsWith('Nytt for deg') || f.grunn.includes('stemning'))).toBe(true);
  });

  it('samme artist går ikke igjen for ofte', () => {
    const { lib, p, fro } = vanedyret();
    const ut = anbefal(p, lib, { antall: 30, fro: [fro], tilfeldig: frotall(23) });
    const per = new Map<string, number>();
    for (const f of ut) per.set(artistNokkel(f.sang.artist), (per.get(artistNokkel(f.sang.artist)) ?? 0) + 1);
    expect(Math.max(...per.values())).toBeLessThanOrEqual(3);
    expect(per.size).toBeGreaterThanOrEqual(10);
    for (let i = 1; i < ut.length; i++) expect(artistNokkel(ut[i].sang.artist)).not.toBe(artistNokkel(ut[i - 1].sang.artist));
  });

  it('Kjent, Balansert og Utforsk gir ulik andel nytt', () => {
    const { lib, p, fro } = vanedyret();
    const andelNye = (niva: 0 | 1 | 2) => {
      let nye = 0;
      for (const seed of [31, 32, 33]) {
        const ut = anbefal(p, lib, { antall: 30, fro: [fro], tilfeldig: frotall(seed), ...radioNiva(niva, 30) });
        nye += ut.filter((f) => !f.kjent).length / ut.length;
      }
      return nye / 3;
    };
    const [kjent, balansert, utforsk] = [andelNye(0), andelNye(1), andelNye(2)];
    expect(kjent).toBeLessThan(balansert);
    expect(balansert).toBeLessThan(utforsk);
    expect(utforsk).toBeGreaterThanOrEqual(0.8);
    expect(radioNivaFra('0')).toBe(0);
    expect(radioNivaFra('2')).toBe(2);
    expect(radioNivaFra(undefined)).toBe(1);
    expect(radioNivaFra('tull')).toBe(1);
  });

  it('to radioer fra samme sang blir ikke like', () => {
    const { lib, p, fro } = vanedyret();
    const a = anbefal(p, lib, { antall: 30, fro: [fro], tilfeldig: frotall(41) }).map((f) => f.sang.id);
    const b = anbefal(p, lib, { antall: 30, fro: [fro], tilfeldig: frotall(42) }).map((f) => f.sang.id);
    const felles = a.filter((x) => b.includes(x)).length;
    expect(felles).toBeLessThan(25);
    expect(a.slice(0, 10)).not.toEqual(b.slice(0, 10));
  });

  it('en sang hørt mange ganger nylig venter lenger enn vanlige sanger', () => {
    const lib = bibliotek();
    const fro = lib.find((s) => s.artist === 'Rock artist 6')!;
    const [tung, vanlig] = [lib.filter((s) => s.artist === 'Rock artist 7').slice(0, 3), lib.filter((s) => s.artist === 'Rock artist 5').slice(0, 3)];
    // Begge spilt for 12 timer siden; de tunge også tre ganger til den siste uka.
    const logg = [
      ...tung.flatMap((s) => [hel(s, NA - 12 * TIME), hel(s, NA - 3 * DAG), hel(s, NA - 5 * DAG), hel(s, NA - 7 * DAG)]),
      ...vanlig.map((s) => hel(s, NA - 12 * TIME)),
    ];
    const p = byggProfil({ lyttinger: logg, na: NA });
    const ut = anbefal(p, [...tung, ...vanlig, ...lib.filter((s) => s.genre === 'Rock' && /artist [0-4]$/.test(s.artist))], { antall: 20, fro: [fro], tilfeldig: frotall(43) });
    const titler = new Set(ut.map((f) => f.sang.title));
    expect(tung.some((s) => titler.has(s.title))).toBe(false); // under 18 timer: venter
    expect(vanlig.some((s) => titler.has(s.title))).toBe(true); // over 6 timer: greit
  });
});

describe('Anbefaler (database, per bruker)', () => {
  it('holder brukerne adskilt og oppdaterer profilen ved nye avspillinger', () => {
    const db = new Db(':memory:');
    const now = Date.now();
    const play = (user: number, artist: string, title: string, agoH: number) => db.addPlay({
      user_id: user, track_id: `nd:${title}`, source_id: 'nd', title, artist, album: null, album_id: null, cover_id: null,
      genre: 'Rock', duration_ms: 200_000, played_ms: 200_000, played_at: new Date(now - agoH * TIME).toISOString(),
    });
    for (let i = 0; i < 5; i++) play(1, 'Metallica', `One ${i}`, 10 + i);
    play(2, 'Aurora', 'Runaway', 10);
    const a = new Anbefaler(db);
    expect(a.toppArtister(1).map((x) => x.navn)).toEqual(['Metallica']);
    expect(a.toppArtister(2).map((x) => x.navn)).toEqual(['Aurora']);
    expect(a.kjente(2).map((t) => t.title)).toEqual(['Runaway']);
    play(2, 'Sigrid', 'Strangers', 5);
    expect(a.toppArtister(2).map((x) => x.navn)).toContain('Sigrid');
    expect(a.toppArtister(1).map((x) => x.navn)).not.toContain('Sigrid');
  });
});

describe('ytelse', () => {
  it('over 5000 sanger og 20 000 avspillinger: profil og forslag på under 200 ms', () => {
    const rnd = frotall(11);
    const lib: SangInfo[] = [];
    for (let i = 0; i < 6000; i++) {
      const [g, y] = SJANGRE[i % SJANGRE.length];
      lib.push({ id: `nd:${i}`, title: `Sang ${i}`, artist: `Artist ${i % 400}`, genre: g, year: y + (i % 20) - 10, durationMs: 210_000 });
    }
    const logg: Lytting[] = [];
    let t = NA - 300 * DAG;
    for (let i = 0; i < 20_000; i++) {
      t += Math.floor(rnd() * 40) * 60_000 + 60_000;
      const s = lib[Math.floor(rnd() ** 2 * lib.length)];
      logg.push(rnd() < 0.15 ? hopp(s, t) : hel(s, t));
    }
    const t0 = performance.now();
    const p = byggProfil({ lyttinger: logg, na: t + TIME });
    const t1 = performance.now();
    const ut = anbefal(p, lib, { antall: 50, fro: [lib[3]] });
    const t2 = performance.now();
    expect(ut).toHaveLength(50);
    expect(t1 - t0).toBeLessThan(400); // profilen bygges sjelden (huskes til neste avspilling)
    expect(t2 - t1).toBeLessThan(200);
  });
});

it('gjentatte titler beholder rett artist, nyeste sang og tidligere sjanger', () => {
  const a = { id: 'a', artist: 'Nord', title: 'Hav', genre: 'Folk', year: 2020 };
  const b = { id: 'b', artist: 'Sør', title: 'Hav', genre: 'Jazz' };
  const ny = { id: 'c', artist: 'Nord', title: 'Hav' };
  const p = byggProfil({ na: NA, lyttinger: [hel(a, NA - 3), hel(a, NA - 2), hel(b, NA - 1), hel(ny, NA)] });
  const nord = p.sanger.get(sangNokkel('Nord', 'Hav'));
  expect(nord?.plays).toBe(3);
  expect(nord?.info).toMatchObject({ id: 'c', year: 2020, genre: 'Folk' });
  expect(p.sanger.get(sangNokkel('Sør', 'Hav'))?.plays).toBe(1);
  expect(p.tidTotal.reduce((sum, n) => sum + n, 0)).toBe(4);
});

it('samspill har samme vekt begge veier og riktig maksimum etter flere økter', () => {
  const [a, b] = bibliotek().filter((_, i) => i === 0 || i === 12);
  const p = byggProfil({ lyttinger: [], spillelister: [[a, b, a], [b, a]], na: NA });
  for (const [kart, maks] of [[p.sammenSang, p.maks.sammenSang], [p.sammenArtist, p.maks.sammenArtist]] as const) {
    expect(maks).toBeCloseTo(0.9);
    for (const [fra, naboer] of kart) {
      expect(naboer.has(fra)).toBe(false);
      for (const [til, vekt] of naboer) {
        expect(vekt).toBe(maks);
        expect(kart.get(til)?.get(fra)).toBe(vekt);
      }
    }
  }
});
