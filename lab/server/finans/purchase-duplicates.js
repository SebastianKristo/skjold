// The same amount alone is never sufficient to merge two real purchases.
// Group for display only, retain both receipt links and disclose the assumption.
function sameShop(a, b) {
  const parts = (s) =>
    s
      .toLowerCase()
      .match(/[\p{L}\d]+/gu)
      ?.join(' ') || '';
  const x = parts(a.merchant),
    y = parts(b.merchant);
  return x && y && x !== 'ukjent butikk' && (x === y || x.startsWith(y + ' ') || y.startsWith(x + ' '));
}
function signature(row) {
  return new Set(
    row.lines
      .filter((l) => l.amount > 0)
      .map(
        (l) =>
          Math.round(l.amount * 100) +
          '/' +
          l.text
            .toLowerCase()
            .replace(/[^\p{L}\d]/gu, '')
            .slice(0, 7),
      ),
  );
}
export function groupedPurchases(rows) {
  const buckets = new Map(),
    display = [];
  let possible = false,
    grouped = false;
  for (const row of rows) {
    const key = row.date + '/' + row.cents;
    const peers = buckets.get(key) ?? [];
    const matches = peers.filter((p) => sameShop(p, row));
    if (matches.length) possible = true;
    const lines = signature(row);
    const duplicate = matches.find((p) => {
      if (!row.receiptId || !p.receiptId || lines.size < 3 || p.currency !== row.currency) return false;
      const original = signature(p);
      const overlap = [...lines].filter((l) => original.has(l)).length;
      return overlap >= 3 && overlap >= Math.max(lines.size, original.size) * 0.7;
    });
    if (duplicate && duplicate.value === row.value) {
      grouped = true;
      continue;
    }
    peers.push(row);
    buckets.set(key, peers);
    display.push(row);
  }
  return { display, possible, grouped };
}
