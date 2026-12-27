/**
 * Deler et norsk bildesøk i det serveren kan svare sikkert på (tid, medietype, personer, steder, farge på en ting)
 * og resten, som er motivet. Ren logikk uten database. Brukes av innhold.ts, både for Glimt-søket og mode=innhold.
 */
import { motivsok } from './motivsok.js';
import { periode } from './skjoldSok.js';

type Person = Parameters<typeof motivsok>[1][number];
export type Periode = { fra: string; til: string };
/** `strengt`: må stå i sted, navn, tekst eller tale. Resten kan også avgjøres av hva bildet ligner på (CLIP). */
export type Sokeord = { ord: string; former: string[]; strengt: boolean; farge?: { navn: string; ord: string[] } };
export type Sokeplan = {
  dato: Periode | null;
  type?: 'video';
  skjermbilde: boolean;
  tale: boolean;
  personer: { id: string[]; navn: string }[];
  ord: Sokeord[];
  motiv: string;
};

const MANED = 'januar|februar|mars|april|mai|juni|juli|august|september|oktober|november|desember';
const AARSTID = 'vår|sommer|høst|vinter';
const iso = (d: Date) => d.toISOString().slice(0, 10);
const dag = (y: number, m: number, d = 1) => iso(new Date(Date.UTC(y, m - 1, d)));
const ord = (inni: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${inni})(?![\\p{L}\\p{N}])`, 'iu');

function aarstid(navn: string, y: number): Periode {
  switch (navn.toLowerCase()) {
    case 'vår': return { fra: dag(y, 3), til: dag(y, 6) };
    case 'sommer': return { fra: dag(y, 6), til: dag(y, 9) };
    case 'høst': return { fra: dag(y, 9), til: dag(y, 12) };
    // «Vinteren 2025» er desember 2024 til og med februar 2025.
    default: return { fra: dag(y - 1, 12), til: dag(y, 3) };
  }
}

/** Finner tidspunktet i søket, og gir resten av teksten tilbake. */
export function finnTid(q: string, naa = new Date()): { dato: Periode | null; rest: string } {
  const hel = periode(q);
  if (hel) return { dato: hel, rest: '' };
  const y = naa.getFullYear(), m = naa.getMonth() + 1, d = naa.getDate();
  const idag = dag(y, m, d);
  /** Siste periode som passer: påbegynt («i sommer») eller avsluttet («sist sommer»). */
  const siste = (lag: (aar: number) => Periode, avsluttet: boolean) => {
    for (let aar = y + 1; aar > y - 3; aar--) {
      const p = lag(aar);
      if (avsluttet ? p.til <= idag : p.fra <= idag) return p;
    }
    return lag(y);
  };
  const uke = d - ((naa.getDay() + 6) % 7);
  const regler: [string, (t: RegExpExecArray) => Periode | null][] = [
    [String.raw`\d{4}-\d{2}(?:-\d{2})?|\d{1,2}\.\d{1,2}\.\d{4}|(?:\d{1,2}\.? )?(?:${MANED}) \d{4}`, (t) => periode(t[0])],
    [`(?:i )?fjor (${AARSTID})(?:en)?|(${AARSTID})(?:en)? i fjor`, (t) => {
      const navn = (t[1] ?? t[2])!;
      return navn.toLowerCase() === 'vinter' ? siste((a) => aarstid(navn, a), true) : aarstid(navn, y - 1);
    }],
    [String.raw`(${AARSTID})(?:en)? (\d{4})`, (t) => aarstid(t[1]!, +t[2]!)],
    [`(?:sist|siste|forrige) (${AARSTID})(?:en)?`, (t) => siste((a) => aarstid(t[1]!, a), true)],
    [`(?:i|denne) (${AARSTID})(?:en)?|(${AARSTID})(?:en)? i år`, (t) => siste((a) => aarstid((t[1] ?? t[2])!, a), false)],
    [`(${MANED}) i fjor`, (t) => periode(`${t[1]} ${y - 1}`)],
    [`i (${MANED})(?: i år)?`, (t) => siste((a) => periode(`${t[1]} ${a}`)!, false)],
    ['i fjor', () => periode(String(y - 1))],
    ['i år', () => periode(String(y))],
    ['i forgårs', () => ({ fra: dag(y, m, d - 2), til: dag(y, m, d - 1) })],
    ['i går', () => ({ fra: dag(y, m, d - 1), til: idag })],
    ['i dag', () => ({ fra: idag, til: dag(y, m, d + 1) })],
    ['(?:sist|siste|forrige) uke', () => ({ fra: dag(y, m, uke - 7), til: dag(y, m, uke) })],
    ['denne uk(?:en|a)', () => ({ fra: dag(y, m, uke), til: dag(y, m, uke + 7) })],
    ['(?:sist|siste|forrige) måned', () => ({ fra: dag(y, m - 1), til: dag(y, m) })],
    ['denne måneden', () => ({ fra: dag(y, m), til: dag(y, m + 1) })],
    // Et løst firesifret tall er bare et årstall når det kan være det. «IMG 2041» er et filnavn.
    [String.raw`(?<!_)(?:19|20)\d{2}(?![_.-])`, (t) => (+t[0] <= y ? periode(t[0]) : null)],
  ];
  for (const [monster, lag] of regler) {
    const t = ord(monster).exec(q);
    const dato = t && lag(t);
    if (dato) return { dato, rest: (q.slice(0, t.index) + ' ' + q.slice(t.index + t[0].length)).trim() };
  }
  return { dato: null, rest: q };
}

const VIDEO = ord('video(?:en|er|ene|klipp|klippet|klippene)?|film(?:en|er|ene)?|filmklipp(?:et)?');
const SKJERM = ord('skjermbilde(?:t|r|ne)?|skjermdump(?:en|er|ene)?|screenshots?');
const TALE = ord('snakker|snakket|snakke|prater|pratet|prate|sier|sa|forteller|fortalte|nevner|nevnte');
const FYLL = new Set(
  ('person og med i en ei et på av foran ved bak som til fra hos om for der hvor når hvem hva da den det de denne dette disse ' +
    'vi oss jeg meg min mitt mine du deg vår våre er var har hadde ble blir noen noe alle litt mens under over mot ut inn ' +
    'bilde bildet bilder bildene foto fotoet fotoer fotoene finn finne vis vise søk etter sammen kan kunne')
    .split(' '),
);
const PREP = new Set(['og', 'med', 'i', 'på', 'av', 'ved', 'som', 'til', 'fra', 'om', 'for', 'en', 'ei', 'et', 'der', 'hvor', 'bak', 'foran']);
const LIKT: Record<string, string> = { valp: 'hund', valpen: 'hund', bikkje: 'hund', kattunge: 'katt', kattungen: 'katt', auto: 'bil', juletre: 'jul', juletreet: 'jul', blomst: 'blomster', blomsten: 'blomster' };

/** Ordet og grunnformene det kan være bøyd av: «stranden» → strand, «fjellet» → fjell. */
export function former(w: string): string[] {
  const ut = new Set([w]);
  if (Object.hasOwn(LIKT, w)) ut.add(LIKT[w]!);
  for (const [ende, bytt] of [['ene', ''], ['en', ''], ['et', ''], ['er', ''], ['ne', ''], ['a', ''], ['en', 'e'], ['er', 'e'], ['n', ''], ['r', ''], ['t', '']] as const) {
    if (!w.endsWith(ende)) continue;
    const stamme = w.slice(0, -ende.length) + bytt;
    if (stamme.length < 3 || (ende.length === 1 && !stamme.endsWith('e'))) continue;
    ut.add(stamme);
    // «himmelen» → himmel, «vennene» → venn, men også «hyttene» → hytte.
    if (ende === 'ene') ut.add(stamme + 'e');
  }
  return [...ut];
}

export function lagPlan(q: string, personer: Person[], steder: Set<string>, naa = new Date()): Sokeplan {
  q = q.normalize('NFC').trim();
  const { dato, rest: utenTid } = finnTid(q, naa);
  const type = VIDEO.test(utenTid) ? 'video' as const : undefined;
  const skjermbilde = SKJERM.test(utenTid);
  const tale = TALE.test(utenTid);
  const rest = utenTid.replace(VIDEO, ' ').replace(SKJERM, ' ').replace(TALE, ' ').trim();
  const m = motivsok(rest, personer);

  // Norske egennavn har stor bokstav. Midt i søket er det derfor et sted eller et navn, ikke et motiv.
  const egennavn = new Set<string>();
  if (/\p{Ll}/u.test(q))
    for (const t of q.matchAll(/(?<=[^\s.?!] +)\p{Lu}[\p{L}’-]+/gu)) egennavn.add(t[0].toLowerCase());
  const strengt = (w: string) => /\p{N}/u.test(w) || egennavn.has(w) || steder.has(w);

  const ordene: Sokeord[] = [];
  const brukt = new Set<string>();
  const { scene } = m;
  for (let i = 0; i < scene.length; i++) {
    const w = scene[i]!;
    if (FYLL.has(w)) continue;
    const neste = scene[i + 1];
    const farge = neste && !FYLL.has(neste) && !strengt(neste) ? m.fargeAv(w) : undefined;
    if (farge) {
      ordene.push({ ord: neste, former: former(neste), strengt: false, farge });
      brukt.add(neste);
      i++;
    } else if (!brukt.has(w)) {
      brukt.add(w);
      ordene.push({ ord: w, former: strengt(w) ? [w] : former(w), strengt: strengt(w) });
    }
  }
  const plan: Sokeplan = {
    dato, type, skjermbilde, tale: tale && (ordene.length > 0 || m.navn.length > 0),
    personer: m.grupper.map((id, i) => ({ id, navn: m.navn[i]! })), ord: ordene, motiv: '',
  };
  if (ordene.some((o) => !o.strengt) && !plan.tale) {
    const syn = scene.filter((w) => !strengt(w) && !['bilde', 'bildet', 'bilder', 'bildene', 'finn', 'vis', 'søk'].includes(w));
    while (syn.length && PREP.has(syn[0]!)) syn.shift();
    while (syn.length && PREP.has(syn.at(-1)!)) syn.pop();
    plan.motiv = syn.join(' ');
  }
  // Bare fyllord («bilder»): søk etter ordet slik det står, som før.
  if (!dato && !type && !skjermbilde && !plan.personer.length && !ordene.length && q)
    plan.ord = [{ ord: q.toLowerCase(), former: [q.toLowerCase()], strengt: true }];
  return plan;
}

/**
 * Slår tolkningen fra språkmodellen sammen med det brukeren selv skrev. Små modeller mister gjerne en farge eller
 * «snakker om», og kan kopiere eksempler fra instruksen. Det presise i søket (navn, sted, tid, farge, tale, type)
 * kommer derfor alltid fra brukeren. Modellen kan bare bytte et vanlig ord mot et annet.
 *
 * `brukt`: planen følger tolkningen. `mangler`: den mistet noe. `fremmed`: den la til noe brukeren ikke skrev.
 */
export function slaSammen(egen: Sokeplan, tolket: Sokeplan): { plan: Sokeplan; svar: 'brukt' | 'mangler' | 'fremmed' } {
  const lik = (a: Sokeord, b: Sokeord) => a.former.some((f) => b.former.includes(f));
  const nye = tolket.ord.filter((t) => !egen.ord.some((e) => lik(e, t)));
  const borte = egen.ord.filter((e) => !tolket.ord.some((t) => lik(e, t)));
  const ider = new Set(egen.personer.flatMap((p) => p.id));
  const farge = (p: Sokeplan, o: Sokeord) => p.ord.find((x) => lik(x, o))?.farge?.navn;

  const fremmed =
    tolket.personer.some((p) => !p.id.some((i) => ider.has(i))) ||
    (tolket.dato && (tolket.dato.fra !== egen.dato?.fra || tolket.dato.til !== egen.dato?.til)) ||
    (tolket.type && !egen.type) || (tolket.skjermbilde && !egen.skjermbilde) || (tolket.tale && !egen.tale) ||
    nye.some((o) => /\p{N}/u.test(o.ord) || o.farge) || nye.length > borte.length ||
    tolket.ord.some((o) => o.farge && !nye.includes(o) && farge(egen, o) !== o.farge.navn);
  if (fremmed) return { plan: egen, svar: 'fremmed' };

  const tolketIder = new Set(tolket.personer.flatMap((p) => p.id));
  // «Bryggen» → «Bergen»: et nytt sted er en gjetning. Den brukes bare når brukerens egne ord ikke gir treff.
  const nyttSted = nye.some((o) => o.strengt);
  const mangler = nyttSted ||
    egen.personer.some((p) => !p.id.some((i) => tolketIder.has(i))) || borte.some((o) => o.strengt || o.farge) ||
    borte.length > nye.length || egen.ord.some((o) => o.farge && !borte.includes(o) && farge(tolket, o) !== o.farge.navn);
  if (!mangler && !nye.length) return { plan: egen, svar: 'brukt' };

  // Ord som står i begge, beholder brukerens tolkning (sted, farge, bøyning). Det presise som ble borte, legges tilbake.
  const strenge = new Set(egen.ord.filter((o) => o.strengt).map((o) => o.ord));
  const ord = tolket.ord.map((t) => egen.ord.find((e) => lik(e, t)) ?? t);
  for (const o of borte) if ((o.strengt && !nyttSted) || o.farge) ord.push(o);
  const motiv = egen.tale ? '' : tolket.motiv.split(' ').filter((w) => !strenge.has(w)).join(' ').replace(/ (?:på|i|fra|ved)$/, '');
  return {
    plan: { ...egen, ord, motiv: borte.some((o) => o.farge) ? egen.motiv : motiv || egen.motiv },
    svar: mangler ? 'mangler' : 'brukt',
  };
}
