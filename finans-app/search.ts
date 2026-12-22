import { Entry, sum, total, money, local, month, day, all } from "./ledger";
import { identify, normalize } from "./merchant";

const groups = [
  ["skrue", "bolt", "treskrue", "maskinskrue"],
  ["kylling", "kyllingfilet"],
  ["yoghurt", "jogurt"],
  ["blomst", "rose", "hortensia", "lavendel"],
  ["brus", "cola", "pepsi"],
  ["frukt", "eple", "banan", "appelsin"],
  ["ost", "norvegia", "jarlsberg"],
];
const stop = new Set(
  normalize(
    "hva hvor når var er har jeg vi kjøpt kjøpte kjøp på i hos for en og den det sist siste gang fra til betalte bruker brukte mye kostet noen noe av kan du finne med som meg gjerne vis hvilken dato der innom handlet handla besøkte gangen hvilke varer varene",
  ).split(" "),
);
function matches(term: string, text: string, deep: boolean) {
  if (text.includes(term)) return true;
  return (
    deep &&
    groups.some(
      (g) =>
        g.some((w) => term.startsWith(w)) &&
        g.some((w) => text.split(" ").some((part) => part.startsWith(w))),
    )
  );
}
export function lookup(
  q: string,
  entries: Entry[],
  queue: Entry[],
  deep: boolean,
) {
  const query = q.trim().toLowerCase();
  const latest = /\bsist(e)?\b/.test(query);
  const largest = query.includes("størst");
  const review = /gjennomgang|til kontroll/.test(query);
  const monthOnly = query.includes("denne måned");
  const yearOnly = query.includes("i år");
  const limit = Number(query.match(/over\s*(\d+)/)?.[1] || 0);
  const terms = normalize(
    query.replace(
      /denne måned\w*|i år|over\s*\d+\s*(kr)?|til kontroll|til gjennomgang|største?|utgifter?|forbruk|brukt/g,
      "",
    ),
  )
    .split(" ")
    .filter((w) => w && !stop.has(w));
  const rows = (review ? queue : entries).filter(
    (e) =>
      (!monthOnly || e.date.startsWith(day().slice(0, 7))) &&
      (!yearOnly || e.date.startsWith(day().slice(0, 4))) &&
      (!limit || total(e) > limit * 100),
  );
  // Match a whole shop name before looking for products or locations.
  const shopTerms = terms.flatMap((t) => t.split("&")).filter(Boolean);
  const visit =
    deep && latest && !review && !largest && shopTerms.length
      ? rows
          .filter((e) => {
            const words = normalize(
              [e.merchant, identify(e.merchant)?.navn].join(" "),
            ).split(/[ &]+/);
            return shopTerms.every((t) => words.includes(t));
          })
          .sort((a, b) => b.date.localeCompare(a.date))[0]
      : undefined;
  if (visit) {
    const items =
      visit.hasItemLines === false
        ? []
        : visit.items
            .map((i) => i.name.trim())
            .filter(
              (name) => name && normalize(name) !== normalize(visit.merchant),
            );
    return {
      visit,
      hits: [visit],
      title: "Siste kjøp",
      value: total(visit),
      explanation:
        `Siste registrerte kjøp hos ${visit.merchant} var ${local(visit.date)} på ${money(total(visit))}. ` +
        (items.length
          ? "Registrerte varer: " + items.join(", ") + "."
          : "Jeg finner ingen varelinjer for dette kjøpet."),
    };
  }
  let hits = rows
    .flatMap((e) => {
      const meta = normalize(
        [
          e.merchant,
          identify(e.merchant)?.navn,
          e.location,
          e.project,
          e.folder,
          e.category,
          month(e.date),
          e.date,
          e.account,
        ].join(" "),
      );
      const remaining = terms.filter((t) => !meta.includes(t));
      if (!remaining.length) return [e];
      const items = e.items.filter((i) =>
        remaining.every((t) => matches(t, normalize(i.name), deep)),
      );
      return items.length ? [{ ...e, bankTotal: undefined, items }] : [];
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  if (largest) hits.sort((a, b) => total(b) - total(a));
  if (largest || latest) hits = hits.slice(0, 1);
  const hit = hits[0];
  const related =
    hit &&
    terms.some(
      (t) =>
        !normalize(
          [
            hit.merchant,
            hit.location,
            hit.category,
            hit.folder,
            ...hit.items.map((i) => i.name),
          ].join(" "),
        ).includes(t) &&
        hit.items.some((i) => matches(t, normalize(i.name), true)),
    );
  const explanation =
    deep && hit
      ? (latest
          ? "Siste treff var " + local(hit.date) + " hos " + hit.merchant + ". "
          : "") +
        (related
          ? "Jeg tok med " +
            hit.items.map((i) => i.name).join(", ") +
            " som beslektet vare."
          : "")
      : "";
  return {
    hits,
    title: latest
      ? "Siste kjøp"
      : largest
        ? "Største kjøp"
        : review
          ? "Til gjennomgang"
          : hits.some((h) => !rows.includes(h))
            ? "Sum for varene"
            : "Sum for kjøpene",
    value: sum(hits),
    explanation,
  };
}

// The Skjold server uses the authenticated user's own records. No demo receipts are uploaded.
const configured = process.env.EXPO_PUBLIC_SKJOLD_ORIGIN?.replace(/\/$/, "");
const endpoint =
  typeof location !== "undefined" &&
  configured === location.origin &&
  location.protocol === "https:"
    ? configured
    : undefined;
export const connected = !!endpoint;
export async function askServer(
  q: string,
  folder: string,
  account: string,
  signal: AbortSignal,
) {
  if (!endpoint || !endpoint.startsWith("https://"))
    throw Error("Mangler server");
  const ids = JSON.parse(process.env.EXPO_PUBLIC_SKJOLD_HOME_IDS || "{}");
  if (account !== "Alle kontoer" || (folder !== all && !ids[folder]))
    throw Error("Ukjent avgrensning");
  const response = await fetch(
    endpoint.replace(/\/$/, "") + "/finans/api/search/ask",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      redirect: "error",
      body: JSON.stringify({
        q,
        scope:
          folder === all ? null : { module: "boliger", home_id: ids[folder] },
      }),
      signal,
    },
  );
  if (!response.ok) throw Error("Søk feilet");
  const data = await response.json();
  if (typeof data.text !== "string" || !data.text.trim())
    throw Error("Ugyldig svar");
  return data.text as string;
}
