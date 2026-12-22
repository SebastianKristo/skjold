type Row = {
  brand?: string;
  id: string;
  name: string;
  date: string;
  price: number;
};
const short = (name: string) => Array.from(name.trim()).slice(0, 36).join("");
const amount = (n: number) =>
  (n / 100)
    .toFixed(2)
    .replace(".", ",")
    .replace(/\B(?=(\d{3})+,)/g, " ")
    .replace(/,00$/, "") + " kr";
export function widgetRoute(url: string) {
  const match =
    /^com\.skjold\.finans:\/\/widget\/(scan|review|glimt|week|overview|plans|login|buy|plan)(?:\/([^/?#]{1,256}))?$/.exec(
      url,
    );
  if (!match) return null;
  try {
    return { target: match[1], id: decodeURIComponent(match[2] || "") };
  } catch {
    return null;
  }
}
// Only the first few visible rows cross the native bridge. No account, address, photo or token.
export function widgetData(
  days: string[],
  rows: Row[],
  plans: Row[],
  checks: number,
  hidden: boolean,
  offline: boolean,
  stamp: string,
) {
  const day = days[6];
  const visible = !hidden && !offline;
  const entries = visible ? rows.filter((r) => r.date <= day) : [];
  const bars = days.map((d) =>
    entries.reduce((s, r) => s + (d === r.date ? r.price : 0), 0),
  );
  const labels = (r: Row) => ({
    brand: r.brand,
    id: encodeURIComponent(r.id),
    name: short(r.name),
    amount: amount(r.price),
    date:
      r.date === day
        ? "I dag"
        : r.date === days[5]
          ? "I går"
          : r.date.slice(8) + "." + r.date.slice(5, 7) + ".",
  });
  return JSON.stringify({
    day,
    hidden,
    offline,
    stamp,
    bars,
    checks: visible ? checks : 0,
    empty: !entries.length,
    month: amount(
      entries.reduce(
        (s, r) => s + (r.date.startsWith(day.slice(0, 7)) ? r.price : 0),
        0,
      ),
    ),
    week: amount(bars.reduce((a, b) => a + b, 0)),
    buys: entries.slice(0, 3).map(labels),
    plans: visible
      ? plans
          .filter((p) => p.date >= day)
          .sort((a, b) => a.date.localeCompare(b.date))
          .slice(0, 3)
          .map(labels)
      : [],
  });
}
