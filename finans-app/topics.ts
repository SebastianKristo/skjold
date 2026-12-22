import type { Entry } from "./ledger";
export type TopicState = {
  names: string[];
  choices: Record<string, string>;
  seen?: Record<string, number>;
  learnedAt?: Record<string, number>;
};
const rules = [
  ["Basseng", /basseng|poolfilter|poolpumpe|poolduk/],
  ["Bad", /\bbad\b|baderom|dusj|badekar|servant|våtrom/],
  ["Planter", /planter|blomster|plantejord|orkidé|gjødsel|stauder/],
  ["Hage", /hage|gressklipper|plenklipper|hekkesaks|gressfrø/],
  ["Møbler", /møbel|møbler|sofa|lenestol|spisebord|bokhylle|garderobeskap/],
  [
    "Teknologi",
    /mobiltelefon|laptop|iphone|macbook|skjermkort|nettbrett|datamaskin|hodetelefon|usb-c/,
  ],
  [
    "Mat",
    /\b(ica|kiwi|rema|meny|joker|coop|spar|oda|dagligvarer|yoghurt|melk|brød|tomat|eple)\b/,
  ],
] as const;
export const defaultNames = [
  "Mat",
  "Hage",
  "Planter",
  "Møbler",
  "Teknologi",
  "Bad",
  "Basseng",
];
export function localTopic(row: Entry, names: string[]) {
  const text = [
    row.project,
    row.aiShort,
    row.aiLong,
    ...row.items.map((i) => i.name),
    row.merchant,
    row.category,
  ]
    .join(" ")
    .toLowerCase();
  const tokens = new Set(text.match(/[\p{L}\d]+/gu));
  return (
    names.find(
      (n) =>
        !defaultNames.includes(n) &&
        (n.includes(" ")
          ? text.includes(n.toLowerCase())
          : tokens.has(n.toLowerCase())),
    ) ??
    (names.includes("Bygg og verktøy") &&
    /^(jem & fix|bauhaus|byggmax|montér)\b/i.test(row.merchant) &&
    !rules.some(([name, re]) => name !== "Mat" && re.test(text))
      ? "Bygg og verktøy"
      : undefined) ??
    rules.find(([, re]) => re.test(text))?.[0] ??
    ""
  );
}

// Device-only bills have no import timestamp. Compare their first observed
// revision to the last manual move, without retaining any copy of the items.
export function learnedTopic(
  row: Entry,
  rows: Entry[],
  state: TopicState,
  names: string[],
) {
  const seen = state.seen?.["device:" + row.id];
  if (!seen) return;
  const fold = (v: string) =>
    v
      .toLowerCase()
      .replace(/[^\p{L}0-9]+/gu, " ")
      .trim();
  const shop = fold(row.merchant);
  if (!shop) return;
  const products = (e: Entry) =>
    new Set(
      e.items
        .map((i) => fold(i.name))
        .filter(
          (w) =>
            w.length >= 5 &&
            /\p{L}/u.test(w) &&
            w !== shop &&
            !/^(annet|diverse|varer|rabatt|betaling|kvittering|faktura)$/.test(
              w,
            ),
        ),
    );
  const target = products(row);
  if (!target.size) return;
  const matches = new Set<string>();
  for (const sample of rows) {
    const id = "device:" + sample.id;
    const since = state.learnedAt?.[id];
    const name = state.choices[id];
    if (
      !since ||
      since >= seen ||
      !name ||
      !names.includes(name) ||
      fold(sample.merchant) !== shop
    )
      continue;
    const other = products(sample);
    const overlap = [...target].filter((w) => other.has(w)).length;
    if ((2 * overlap) / (other.size + target.size) >= 0.6) matches.add(name);
  }
  return matches.size === 1 ? [...matches][0] : undefined;
}
