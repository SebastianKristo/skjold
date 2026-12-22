import type { Entry } from "./ledger";
export type TopicState = { names: string[]; choices: Record<string, string> };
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
    rules.find(([, re]) => re.test(text))?.[0] ??
    ""
  );
}
