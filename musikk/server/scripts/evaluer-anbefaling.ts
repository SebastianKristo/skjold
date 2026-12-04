// Evaluering av anbefalingsmotoren mot den gamle måten å lage miks på, med syntetiske brukere.
//
//   cd server && npx tsx scripts/evaluer-anbefaling.ts
//
// Slik virker det:
// 1. Et syntetisk bibliotek på 5 040 sanger (12 sjangre × 28 artister × 15 sanger) med år og tempo.
// 2. 24 brukere med skjult smak: favorittsjangre, favorittartister, tiår, sjanger etter tid på døgnet,
//    og sanger de ikke liker (hopper over). De lytter i økter i 120 dager.
// 3. Historikken deles i tid: de første 100 dagene er trening, de siste 20 er test.
// 4. For hver testøkt lages en radio fra den første sangen (og en «Til deg»-liste uten frø), med
//    den gamle og den nye motoren, ut fra samme kandidater. Vi måler hvor mange av sangene brukeren
//    faktisk hørte ferdig i økta som var med (treff), hvor mange forslag brukeren ville hoppet over,
//    og variasjonen.
import { anbefal, byggProfil, frotall, type Lytting, type SangInfo } from '../src/anbefal/index.js';

const rnd = frotall(2026);
const DAG = 86400_000;
const START = new Date(2026, 6, 1, 0, 0).getTime();

// ---------- biblioteket ----------
const SJANGRE = ['Rock', 'Pop', 'Jazz', 'Elektronisk', 'Hip Hop', 'Folk', 'Metal', 'Klassisk', 'Country', 'Soul', 'Indie', 'Reggae'];
const ERA = [1978, 2014, 1962, 2006, 1999, 1971, 1990, 1950, 1985, 1968, 2010, 1976];
const TEMPO = [125, 118, 100, 128, 92, 96, 150, 80, 110, 98, 122, 76];
interface Sang extends SangInfo { g: number; a: number; energi: number }
const lib: Sang[] = [];
const artister: { g: number; navn: string; ar: number; lik: number[] }[] = [];
SJANGRE.forEach((g, gi) => {
  for (let a = 0; a < 28; a++) {
    const ai = artister.length;
    const ar = Math.round(ERA[gi] + (rnd() - 0.5) * 24);
    artister.push({ g: gi, navn: `${g} ${a + 1}`, ar, lik: [] });
    for (let t = 0; t < 15; t++) {
      const bpm = Math.round(TEMPO[gi] + (rnd() - 0.5) * 30);
      lib.push({
        id: `nd:${ai}-${t}`, sourceId: 'nd', title: `${g} ${a + 1} – låt ${t + 1}`, artist: `${g} ${a + 1}`, g: gi, a: ai,
        genre: g, year: ar + Math.floor(rnd() * 8), durationMs: 180_000 + Math.floor(rnd() * 120_000),
        bpm: rnd() < 0.5 ? bpm : undefined, energi: (bpm - 70) / 90,
      });
    }
  }
});
// «Lignende artister»: fire i samme sjanger og én i en nabosjanger.
for (const [i, a] of artister.entries()) {
  const samme = artister.map((_, j) => j).filter((j) => j !== i && artister[j].g === a.g).sort(() => rnd() - 0.5).slice(0, 4);
  const nabo = artister.map((_, j) => j).filter((j) => artister[j].g === (a.g + 1) % SJANGRE.length)[Math.floor(rnd() * 28)];
  a.lik = [...samme, nabo];
}
const avArtist = (ai: number) => lib.filter((s) => s.a === ai);

// Kildens «lignende sanger» (som Navidrome/Last.fm): sanger fra lignende artister, litt støy.
function lignende(seed: Sang, n = 60): Sang[] {
  const ut: Sang[] = [];
  for (const ai of [seed.a, ...artister[seed.a].lik]) ut.push(...avArtist(ai).sort(() => rnd() - 0.5).slice(0, 10));
  while (ut.length < n) ut.push(lib[Math.floor(rnd() * lib.length)]);
  return ut.filter((s) => s.id !== seed.id).sort(() => rnd() - 0.5).slice(0, n);
}

// ---------- brukerne ----------
interface Bruker {
  sjangre: Map<number, number>;
  morgen: number; kveld: number;
  artister: Set<number>;
  ar: number;
  misliker: Set<string>;
}
function lagBruker(): Bruker {
  const gs = [...SJANGRE.keys()].sort(() => rnd() - 0.5).slice(0, 4);
  const sjangre = new Map(gs.map((g, i) => [g, [1, 0.7, 0.45, 0.25][i]]));
  const artister = new Set<number>();
  for (const g of gs.slice(0, 3)) for (const ai of [...Array(28).keys()].sort(() => rnd() - 0.5).slice(0, 5)) artister.add(g * 28 + ai);
  const misliker = new Set(lib.filter(() => rnd() < 0.12).map((s) => s.id));
  return { sjangre, morgen: gs[2], kveld: gs[0], artister, ar: ERA[gs[0]] + Math.round((rnd() - 0.5) * 20), misliker };
}

/** Skjult nytte: hvor godt brukeren liker sangen akkurat nå. */
function nytte(b: Bruker, s: Sang, time: number): number {
  let u = (b.sjangre.get(s.g) ?? -0.6) + (b.artister.has(s.a) ? 0.8 : 0) - Math.abs((s.year ?? b.ar) - b.ar) / 30;
  if (time < 11 && s.g === b.morgen) u += 0.6;
  if (time >= 18 && s.g === b.kveld) u += 0.5;
  if (b.misliker.has(s.id)) u -= 2.5;
  return u;
}
const hoppSannsynlighet = (u: number) => 1 / (1 + Math.exp(3 * (u - 0.5)));

/** Neste sang i økta: brukeren velger selv (smak), fortsetter med lignende, eller samme artist. */
function neste(b: Bruker, forrige: Sang | null, time: number): Sang {
  const r = rnd();
  if (forrige && r < 0.35) return lignende(forrige, 20)[Math.floor(rnd() * 20)];
  if (forrige && r < 0.5) { const x = avArtist(forrige.a); return x[Math.floor(rnd() * x.length)]; }
  // Velg blant 40 tilfeldige: den med høyest nytte (med litt støy).
  let best = lib[0], bu = -Infinity;
  for (let i = 0; i < 40; i++) {
    const s = lib[Math.floor(rnd() * lib.length)];
    const u = nytte(b, s, time) + rnd() * 0.6;
    if (u > bu) { bu = u; best = s; }
  }
  return best;
}

interface Okt { start: number; time: number; spor: { s: Sang; hoppet: boolean; at: number }[] }
function lyttelogg(b: Bruker): Okt[] {
  const okter: Okt[] = [];
  for (let d = 0; d < 120; d++) {
    for (const time of [7, 12, 20].filter(() => rnd() < 0.6)) {
      let t = START + d * DAG + time * 3600_000 + Math.floor(rnd() * 3600_000);
      const okt: Okt = { start: t, time, spor: [] };
      let forrige: Sang | null = null;
      const lengde = 6 + Math.floor(rnd() * 14);
      for (let i = 0; i < lengde; i++) {
        const s = neste(b, forrige, time);
        const hoppet = rnd() < hoppSannsynlighet(nytte(b, s, time));
        t += hoppet ? 12_000 : s.durationMs!;
        okt.spor.push({ s, hoppet, at: t });
        if (!hoppet) forrige = s;
      }
      okter.push(okt);
    }
  }
  return okter;
}

// ---------- motorene ----------
/** Den gamle /api/mix: lignende + artist + sjanger, stokket tilfeldig, de 50 første. */
function gammelMiks(seed: Sang): Sang[] {
  const kand = [...lignende(seed, 60), ...avArtist(seed.a), ...lib.filter((s) => s.g === seed.g).sort(() => rnd() - 0.5).slice(0, 40)];
  const sett = new Map(kand.filter((s) => s.id !== seed.id).map((s) => [s.id, s]));
  return [...sett.values()].sort(() => rnd() - 0.5).slice(0, 50);
}
/** Den gamle «Til deg»-snarveien: det du har spilt mest (90 dager), uansett tid og hopp. */
function gammelTilDeg(trening: Lytting[], n: number): Sang[] {
  const tell = new Map<string, { s: Sang; n: number }>();
  for (const l of trening) {
    const e = tell.get(l.sang.id) ?? { s: l.sang as Sang, n: 0 };
    e.n++;
    tell.set(l.sang.id, e);
  }
  return [...tell.values()].sort((a, b) => b.n - a.n).slice(0, n).map((x) => x.s);
}

// ---------- målingen ----------
interface Mal { treff: number; dekning: number; hopp: number; artistRad: number; artister: number; n: number }
const nyMal = (): Mal => ({ treff: 0, dekning: 0, hopp: 0, artistRad: 0, artister: 0, n: 0 });
function mal(m: Mal, liste: Sang[], fasit: Set<string>, b: Bruker, time: number, topp: number) {
  const l = liste.slice(0, topp);
  const hit = l.filter((s) => fasit.has(s.id)).length;
  m.treff += hit > 0 ? 1 : 0;
  m.dekning += fasit.size ? hit / fasit.size : 0;
  m.hopp += l.reduce((a, s) => a + hoppSannsynlighet(nytte(b, s, time)), 0) / Math.max(1, l.length);
  let rad = 1, maks = 1;
  for (let i = 1; i < l.length; i++) { rad = l[i].a === l[i - 1].a ? rad + 1 : 1; maks = Math.max(maks, rad); }
  m.artistRad += maks;
  m.artister += new Set(l.map((s) => s.a)).size / Math.max(1, l.length);
  m.n++;
}

const SPLITT = START + 100 * DAG;
const radio = { gammel: nyMal(), ny: nyMal() };
const tilDeg = { gammel: nyMal(), ny: nyMal(), nyKjent: nyMal(), utenRegler: nyMal() };
let tid = 0, kall = 0;
for (let u = 0; u < 24; u++) {
  const b = lagBruker();
  const okter = lyttelogg(b);
  const trening: Lytting[] = okter.filter((o) => o.start < SPLITT).flatMap((o) => o.spor.map((x) => ({ sang: x.s, playedMs: x.hoppet ? 12_000 : x.s.durationMs!, playedAt: x.at })));
  const profil = byggProfil({ lyttinger: trening, na: SPLITT });
  const kjente = [...new Map(trening.map((l) => [l.sang.id, l.sang as Sang])).values()];
  for (const o of okter.filter((x) => x.start >= SPLITT)) {
    const seed = o.spor[0].s;
    const fasit = new Set(o.spor.slice(1).filter((x) => !x.hoppet).map((x) => x.s.id));
    if (!fasit.size) continue;
    // Radio fra første sang: samme kandidater til begge (+ historikken til den nye).
    const gammel = gammelMiks(seed);
    const kand = [...lignende(seed, 60), ...avArtist(seed.a), ...lib.filter((s) => s.g === seed.g).sort(() => rnd() - 0.5).slice(0, 40), ...kjente];
    const t0 = performance.now();
    const ny = anbefal(profil, kand, { antall: 50, fro: [seed], na: o.start, tilfeldig: rnd }).map((f) => f.sang as Sang);
    tid += performance.now() - t0;
    kall++;
    mal(radio.gammel, gammel, fasit, b, o.time, 20);
    mal(radio.ny, ny, fasit, b, o.time, 20);
    // «Til deg» uten frø: snarveiene på Hjem (30 sanger) når økta starter.
    const alle = new Set(o.spor.filter((x) => !x.hoppet).map((x) => x.s.id));
    const utvalg = [...kjente, ...lib.filter(() => rnd() < 0.08)];
    mal(tilDeg.gammel, gammelTilDeg(trening, 30), alle, b, o.time, 30);
    mal(tilDeg.ny, anbefal(profil, utvalg, { antall: 30, modus: 'til-deg', tilfeldig: rnd, na: o.start, ikkeIgjenTimer: 0, andelKjent: 0.7 }).map((f) => f.sang as Sang), alle, b, o.time, 30);
    // Som snarveiene på Hjem: bare kjente sanger, ordnet etter det du liker nå.
    mal(tilDeg.nyKjent, anbefal(profil, kjente, { antall: 30, modus: 'til-deg', tilfeldig: rnd, na: o.start, ikkeIgjenTimer: 0, andelKjent: 1, maksPerArtist: 4 }).map((f) => f.sang as Sang), alle, b, o.time, 30);
    // Bare poengene, uten variasjonsreglene (for å se hva variasjonen koster).
    mal(tilDeg.utenRegler, anbefal(profil, kjente, { antall: 30, modus: 'til-deg', tilfeldig: rnd, na: o.start, ikkeIgjenTimer: 0, andelKjent: 1, maksPerArtist: 30, maksPaRad: 30, utforsk: 0 }).map((f) => f.sang as Sang), alle, b, o.time, 30);
  }
}

const pct = (x: number) => `${(x * 100).toFixed(1)} %`;
const rad = (navn: string, m: Mal) =>
  `| ${navn.padEnd(18)} | ${pct(m.treff / m.n).padStart(8)} | ${pct(m.dekning / m.n).padStart(8)} | ${pct(m.hopp / m.n).padStart(12)} | ${(m.artistRad / m.n).toFixed(2).padStart(13)} | ${pct(m.artister / m.n).padStart(15)} |`;
console.log(`Syntetisk bibliotek: ${lib.length} sanger, ${artister.length} artister. 24 brukere, 100 dager trening og 20 dager test.\n`);
console.log('| Motor              | Treff    | Dekning  | Ville hoppet | Lengst på rad | Ulike artister  |');
console.log('|--------------------|----------|----------|--------------|---------------|-----------------|');
console.log(rad('Radio, gammel', radio.gammel));
console.log(rad('Radio, ny', radio.ny));
console.log(rad('Til deg, gammel', tilDeg.gammel));
console.log(rad('Til deg, ny 70/30', tilDeg.ny));
console.log(rad('Til deg, ny kjent', tilDeg.nyKjent));
console.log(rad('(uten variasjon)', tilDeg.utenRegler));
console.log(`\n${radio.ny.n} testøkter. Radio: topp 20, Til deg: topp 30.`);
console.log('Treff = økter der minst én av sangene brukeren hørte ferdig, var med. Dekning = andel av dem som var med.');
console.log('Ville hoppet = forventet andel forslag brukeren hopper over (fra den skjulte smaken).');
console.log(`Ny motor, radio: ${(tid / kall).toFixed(1)} ms i snitt per liste (${kall} lister).`);
