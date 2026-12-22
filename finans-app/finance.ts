import type { Entry } from "./ledger";

export type FinanceRequest = (
  action: string,
  fields: Record<string, string>,
) => Promise<string>;
export class SessionExpired extends Error {}

function label(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}
export function purchase(t: Record<string, unknown>): Entry | null {
  const amount =
    t.amountOre ??
    (typeof t.amount === "number" ? Math.round(t.amount * 100) : NaN);
  const date = label(t.date);
  if (
    typeof amount !== "number" ||
    !Number.isSafeInteger(amount) ||
    !/^\d{4}-\d\d-\d\d$/.test(date)
  )
    throw Error();
  if (amount >= 0 || t.kind === "transfer") return null;
  const merchant = label(t.merchant) || label(t.description) || "Ukjent butikk";
  const lines = Array.isArray(t.lines)
    ? t.lines.map((l) => ({
        name: label(l?.description),
        price: typeof l?.amount === "number" ? Math.round(l.amount * 100) : NaN,
      }))
    : [];
  // Preserve readable products even when discounts or missing lines leave a difference.
  const products = lines.filter(
    (l) => l.name && Number.isSafeInteger(l.price) && l.price > 0,
  );
  const balanced = products.reduce((n, l) => n + l.price, 0) === -amount;
  return {
    id: "server:" + t.id,
    date,
    merchant,
    note: label(t.note),
    categoryId: typeof t.categoryId === "number" ? t.categoryId : null,
    accountId: typeof t.accountId === "number" ? t.accountId : null,
    location: "",
    project: "",
    account: label(t.account) || "Ukjent konto",
    folder: label(t.folder) || "Uten eiendom",
    category: label(t.category) || "Ukategorisert",
    bankTotal: products.length && !balanced ? -amount : undefined,
    aiShort: label(t.aiShort),
    aiLong: label(t.aiLong),
    receiptLines: lines.map((l) => ({
      name: l.name || "Uten varenavn",
      price: Number.isSafeInteger(l.price) ? l.price : null,
    })),
    hasItemLines: products.length > 0,
    receiptId: t.receiptId == null ? undefined : String(t.receiptId),
    items: products.length
      ? products
      : [{ name: label(t.description) || merchant, price: -amount }],
    receipt: t.receiptId != null || !!t.receipt,
    source: "Skjold Finans",
  };
}

export async function readFinance(request: FinanceRequest, action: "transactions"|"bootstrap"|"overview"|"folders", fields: Record<string,string>) {
  const raw = await request(action, fields);
  if (raw !== "offline") return raw;
  await new Promise(resolve => setTimeout(resolve, 500));
  return request(action, fields);
}

// Publish only a complete snapshot. A failed page must not remove previous purchases.
export async function purchases(
  request: FinanceRequest,
  folders: { id: number; name: string }[] = [],
) {
  const seen = new Set<number>(),
    cursors = new Set<string>();
  const entries: Entry[] = [];
  let cursor: string | null = null;
  let count: number | undefined;
  do {
    const raw = await readFinance(request,"transactions", cursor ? { cursor } : {});
    if (raw === "expired" || raw === "none") throw new SessionExpired();
    if (raw === "forbidden") throw Error("forbidden");
    const page = JSON.parse(raw);
    if (!Array.isArray(page.items) || !Number.isSafeInteger(page.count))
      throw Error();
    count ??= page.count;
    if (page.count !== count) throw Error();
    for (const t of page.items) {
      if (!Number.isSafeInteger(t.id) || seen.has(t.id)) throw Error();
      seen.add(t.id);
      const entry = purchase(t);
      if (entry) {
        if (typeof t.folderId === "number") {
          entry.folderId = t.folderId;
          entry.folder =
            folders.find((f) => f.id === t.folderId)?.name ?? "Uten eiendom";
        }
        entries.push(entry);
      }
    }
    cursor = page.nextCursor ?? null;
    if (cursor !== null) {
      if (
        typeof cursor !== "string" ||
        !cursor ||
        cursors.has(cursor) ||
        !page.items.length
      )
        throw Error();
      cursors.add(cursor);
    }
  } while (cursor);
  if (seen.size !== count) throw Error();
  return entries;
}

export type FinanceHome = {
  background?:string; photo?:string;
  id: number;
  name: string;
  role: "owner" | "editor" | "viewer";
  members: { id: number; you: boolean; role: string }[];
};

export async function removeFinanceHome(
  request: FinanceRequest,
  home: FinanceHome,
) {
  const me = home.members.find((member) => member.you);
  if (
    !me ||
    me.role !== home.role ||
    !Number.isSafeInteger(me.id) ||
    !Number.isSafeInteger(home.id)
  )
    throw Error("invalid");
  const result = await request(
    home.role === "owner" ? "deleteHome" : "leaveHome",
    {
      folderId: String(home.id),
      memberId: String(me.id),
    },
  );
  if (result === "expired" || result === "none") throw new SessionExpired();
  if (result === "forbidden") throw Error(result);
  if (JSON.parse(result)?.ok !== true) throw Error("failed");
}
