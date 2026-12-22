import type { Entry } from "./ledger";
export type TopicItem = {
  id: string;
  name: string;
  merchant: string | null;
  date: string | null;
  source: string;
  amountOre?: number | null;
  currency?: string;
  products?: string[];
};
export type Topics = { names: string[]; items: TopicItem[] };
export type TopicView = {
  entries: Entry[];
  restricted: boolean;
  period: string;
  pick: () => void;
  glimt: (query: string) => void;
};
export const normalizeTopic = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ø/g, "o")
    .replace(/æ/g, "ae")
    .trim();
export function topicIndex(
  data: Topics,
  view: TopicView,
  query: string,
  active: string,
) {
  const linked = new Map<string, Entry>();
  for (const e of view.entries) {
    if (e.id.startsWith("server:")) {
      if (e.receiptId) linked.set(e.receiptId, e);
    } else linked.set("device:" + e.id, e);
  }
  const tokens = normalizeTopic(query).split(/\s+/);
  const matches = (text: string) => {
    const key = normalizeTopic(text);
    return tokens.every((token) => key.includes(token));
  };
  const rows = data.items
    .flatMap((item) => {
      const entry = linked.get(item.id);
      if (!entry && view.restricted) return [];
      const date = item.date || entry?.date || "";
      if (view.period && !date.startsWith(view.period)) return [];
      const name = item.name || "Usortert";
      const merchant = item.merchant || entry?.merchant || "Kvittering";
      const amount =
        item.amountOre ??
        (entry
          ? (entry.bankTotal ??
            entry.receiptTotal ??
            entry.items.reduce((s, i) => s + i.price, 0))
          : null);
      const haystack = [
        name,
        merchant,
        date,
        date.split("-").reverse().join("."),
        entry?.category,
        entry?.note,
        entry?.aiShort,
        entry?.aiLong,
        entry?.project,
        entry?.location,
        entry?.folder,
        ...(item.products ?? []),
        ...(entry?.items.map((i) => i.name) ?? []),
        ...(entry?.receiptLines?.map((i) => i.name) ?? []),
      ].join(" ");
      return [
        {
          ...item,
          entry,
          date,
          name,
          merchant,
          amount,
          match: matches(haystack),
        },
      ];
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  const hits = rows.filter((r) => r.match && (!active || r.name === active));
  const folders = [
    ...data.names,
    ...(rows.some((r) => r.name === "Usortert") ? ["Usortert"] : []),
  ]
    .map((name) => {
      const receipts = rows.filter((r) => r.name === name);
      const currencies = new Set(receipts.map((r) => r.currency || "NOK"));
      const amount =
        receipts.length &&
        currencies.size === 1 &&
        receipts.every((r) => Number.isSafeInteger(r.amount))
          ? receipts.reduce((s, r) => s + r.amount!, 0)
          : null;
      return {
        name,
        amount,
        currency: receipts[0]?.currency,
        count: receipts.length,
        match: matches(name) || receipts.some((r) => r.match),
      };
    })
    .filter((f) => f.match)
    .sort(
      (a, b) =>
        Number(a.name === "Usortert") - Number(b.name === "Usortert") ||
        b.count - a.count,
    );
  return { rows, folders, hits };
}
