// Adapted from Skjold lab/server/logos/match.js. No filesystem or server dependency.
import registry from "./brands.json";
export function normalize(s: string) {
  return String(s ?? "")
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/[øö]/g, "o")
    .replace(/å/g, "a")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\+/g, " plus ")
    .replace(
      /\.(?:no|com|se|dk|fi|eu|io|ai|me|net|org|app|de|tv|so|co\.uk|uk|us)\b/g,
      " ",
    )
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/(\d)([a-z]{2,})/g, "$1 $2")
    .replace(/[^a-z0-9&]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Betalingsformidlere foran butikknavnet. Står det ingenting etter, er det formidleren selv (f.eks. «VIPPS*»).
const PREFIXES = [
  /^vipps\s*\*\s*/i,
  /^klarna\s*\*\s*/i,
  /^paypal\s*\*\s*/i,
  /^sq\s*\*\s*/i,
  /^iz\s*\*\s*/i,
  /^sumup\s*\*\s*/i,
  /^nets\s*\*\s*/i,
  /^zettle_?\s*\*?\s*/i,
  /^google\s*\*\s*/i,
  /^bambora\s*\*\s*/i,
  /^stripe\s*\*\s*/i,
  /^dnb\s*\*\s*/i,
  /^nyx\s*\*\s*/i,
  /^pp\s*\*\s*/i,
];
// Bankenes egne ord foran teksten (DNB, Nordea, SpareBank 1, Sbanken …).
const BANK_WORDS =
  /^(?:visa|varekjop|varekjøp|varer|kortkjop|kortkjøp|kjop|kjøp|reservert|reservasjon|debit|bankaxept|bax|kontaktlos|kontaktløs|betaling|giro|avtalegiro|efaktura|e-faktura|nettgiro|overforing til|til|fra)\b[\s:.-]*/i;
// Det som ikke er navnet: kortnummer, datoer, beløp, tid, butikk- og postnummer, selskapsform og vanlige steder.
const NOISE = [
  /\*+\s*\d{2,}/g,
  /\bx{2,}\d+/gi,
  /\b\d{4}\s?x{4,}\s?\d{0,4}/gi,
  /\b\d{4}-\d{2}-\d{2}\b/g,
  /\b\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?\b/g,
  /\b\d{1,2}:\d{2}(?::\d{2})?\b/g,
  /\b(?:nok|kr|eur|usd|sek|dkk)\s*-?\d[\d\s.,]*/gi,
  /\bkurs\s*[\d.,]+/gi,
  /\bvaluta\b.*/gi,
];
const CORP = new Set([
  "as",
  "asa",
  "ab",
  "aps",
  "sa",
  "da",
  "ans",
  "ltd",
  "limited",
  "inc",
  "llc",
  "gmbh",
  "bv",
  "oy",
  "plc",
  "norge",
  "norway",
  "nor",
  "no",
  "avd",
  "avdeling",
  "filial",
  "nuf",
]);
const PLACES = new Set(
  (
    "oslo bergen trondheim stavanger tromso bodo kristiansand drammen fredrikstad sandnes sarpsborg skien alesund tonsberg moss haugesund sandefjord arendal hamar larvik halden lillehammer molde harstad gjovik kongsberg porsgrunn " +
    "grunerlokka majorstuen bislett storo alnabru sentrum city oslo s jernbanetorget torggata grorud furuset romsas stovner lambertseter nydalen ullevaal ulleval sinsen torshov sagene frogner skoyen bryn helsfyr " +
    "tøyen toyen gronland bjorvika aker brygge vika homansbyen fornebu lysaker sandvika asker baerum lillestrom ski kolbotn jessheim gardermoen sola flesland vaernes " +
    "senter storsenter kjopesenter amfi cc steen strom glasmagasinet byporten paleet sandvika lagunen sartor jekta"
  ).split(" "),
);

function clean(text: string) {
  let s = String(text ?? "");
  for (const re of NOISE) s = s.replace(re, " ");
  const words = normalize(s).split(" ").filter(Boolean);
  // Butikknummer og postnummer (tall alene), selskapsform og steder til slutt i teksten.
  const out = words.filter((w) => !/^\d+$/.test(w) && !CORP.has(w));
  while (out.length > 1 && PLACES.has(out[out.length - 1])) out.pop();
  return out.join(" ");
}

// «IZ *RUTER» → «RUTER», «APPLE.COM/BILL» → «apple». Returnerer kandidattekstene (full og renset).
export function candidates(text: string) {
  let s = String(text ?? "").trim();
  if (/\b(?:apple\.com\/bill|itunes\.com\/bill|apple\.com\/no)\b/i.test(s))
    s = s.replace(/(?:apple|itunes)\.com\/(?:bill|no)/i, "apple");
  for (let i = 0; i < 3; i++) {
    const before = s;
    s = s.replace(BANK_WORDS, "").trim();
    for (const re of PREFIXES) {
      const m = s.match(re);
      if (m) {
        const rest = s.slice(m[0].length).trim();
        s = rest.replace(/^[*\s]+/, "") || m[0].replace(/[\s*_]+$/, "");
      }
    }
    // Kortnummer/dato først i teksten («*1234 18.10 REMA 1000 …»).
    s = s
      .replace(/^(?:\*?\d{4}\s+)?(?:\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?\s+)/, "")
      .trim();
    if (s === before) break;
  }
  const full = normalize(s.replace(/\*+\s*\d{2,}/g, " "));
  const cleaned = clean(s);
  return [...new Set([full, cleaned].filter(Boolean))];
}

function lev(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
// Prompt 69: korte eller generiske navn («Max», «Normal», «Extra», «Power», «Obs») gir falske treff når registeret vokser
// (NSI-kjedene). De matches bare som hele ord først i teksten (eksakt eller prefiks, etter at betalingsformidler og bankord
// er fjernet i candidates()), aldri med Levenshtein og aldri midt i teksten. Brukes også av grow-nsi.mjs.
// Oppføringer lagt til automatisk fra NSI (fra: 'nsi') behandles likt for alle enkeltord-alias («Volt», «Glitter»).
export const GENERIC = new Set(
  (
    "max maxi normal extra power mega prix obs spar joker meny marked plus super best good one city smart fresh life basic express " +
    "shop store market house home sport apotek kiosk bakeri pizza burger sushi cafe kafe kaffe taxi parkering bensin service senter " +
    "mat bar pub hotell hotel bygg auto bil data mobil tele energi strom bank finans post pakke frakt gull optikk blomster " +
    "helse lege tannlege klinikk frisor salong hage dyr zoo bok leker sko klaer interior mote design"
  ).split(" "),
);
export const isGeneric = (alias: string) => {
  const n = normalize(alias);
  return n.replace(/[^a-z0-9]/g, "").length <= 3 || GENERIC.has(n);
};

// Tillatt avstand etter aliasets lengde: 2 fra 8 tegn, 1 fra 5 tegn, ellers ingen (korte navn gir for mange falske treff).
const index = registry
  .flatMap((item) =>
    [...new Set([...item.alias, item.navn].map(normalize))]
      .filter(Boolean)
      .map((alias) => ({
        item,
        alias,
        count: alias.split(" ").length,
        generic: isGeneric(alias) || (item.nsi && !alias.includes(" ")),
      })),
  )
  .sort((a, b) => b.alias.length - a.alias.length);
type Brand = (typeof registry)[number];
const cache = new Map<string, Brand | undefined>();
export function identify(raw: string) {
  const key = raw.trim().slice(0, 200);
  if (!key) return undefined;
  if (cache.has(key)) return cache.get(key);
  const result = match(key);
  if (cache.size >= 512) cache.clear();
  cache.set(key, result);
  return result;
}
function match(text: string) {
  const name = text
    .replace(
      /^(?:velkommen til|abonnement (?:hos|på)|butikk|selger)[:\s]+/i,
      "",
    )
    .replace(/\brema[\s.-]*[1il][0o]{3}\b/i, "rema 1000");
  const forms = candidates(name);
  for (const form of forms) {
    const hit = index.find(
      (x) => form === x.alias || form.startsWith(x.alias + " "),
    );
    if (hit) return hit.item;
  }
  for (const form of forms) {
    const hit = index.find(
      (x) =>
        !x.generic &&
        x.alias.length >= 5 &&
        (" " + form + " ").includes(" " + x.alias + " "),
    );
    if (hit) return hit.item;
  }
  // Require a unique close match for OCR errors. Short names are exact only.
  const words = forms[0]?.split(" ") || [];
  let best: Brand | undefined;
  for (const x of index) {
    if (x.generic || x.alias.length < 6 || x.count > words.length) continue;
    const prefix = words.slice(0, x.count).join(" ");
    if (prefix.length < 6 || lev(prefix, x.alias, 1) > 1) continue;
    if (best && best.id !== x.item.id) return undefined;
    best = x.item;
  }
  return best;
}
