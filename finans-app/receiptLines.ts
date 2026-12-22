export function receiptLines(rows: string[]) {
  let total: number | undefined;
  const items: { name: string; price: number }[] = [];
  let previous = "";
  for (const row of rows) {
    const match = row.match(
      /(?:^|\s|:)(-?\d{1,7}(?:[ .]\d{3})*)\s*[,.]\s*(\d\d)(?:\s*(?:kr|nok|[a-f*]|\d{1,2}\s*%))*$/i,
    );
    if (!match) {
      previous = row;
      continue;
    }
    const prefix = row.slice(0, match.index).trim();
    const quantity = /^\d+(?:[.,]\d+)?\s*(?:stk|kg|x|×|à|@)/i;
    const name = (
      !prefix || (quantity.test(prefix) && previous) ? previous : prefix
    )
      .replace(/\s+\d+(?:[.,]\d+)?\s*(?:stk|kg|x|×|à|@)\s*.*$/i, "")
      .replace(/(?:\s+(?:kr|nok)|:)$/i, "")
      .trim();
    previous = "";
    const price = Math.round(
      Number(match[1].replace(/[ .]/g, "") + "." + match[2]) * 100,
    );
    if (
      /^(?:total|totalt|sum|til sammen|å betale|til betaling|beløp|betale|å betala)\b/i.test(
        name,
      )
    ) {
      total = price;
      break;
    }
    if (
      !/[a-zæøå]/i.test(name) ||
      quantity.test(name) ||
      /^(?:mva|moms|bankaxept|vipps|mastercard|varelinjer|antall|avgift|retur|betalt|delsum|kort|visa|bank|kontant|betaling|rabatt|tlf|pris|subtotal|dato|kl\.)/i.test(
        name,
      ) ||
      price <= 0
    )
      continue;
    items.push({ name, price });
  }
  return { total, items };
}

const categories: [string, RegExp][] = [
  [
    "Dagligvarer",
    /kiwi|rema\s*1000|coop|meny|spar\b|extra\b|bunnpris|joker|obs mat|melk|brød|kylling|yoghurt|banan|\bost\b/,
  ],
  ["Hage", /plantasjen|hageland|blomster|plantejord|gjødsel/],
  ["Møbler", /ikea|skeidar|bohus|jysk|sofa|lenestol/],
  [
    "Transport",
    /circle k|shell|esso|uno.x|ruter|flytoget|bensin|diesel|parkering/,
  ],
  [
    "Servering",
    /restaurant|kafé|cafe|burger king|mcdonald|pizzeria|espresso house/,
  ],
  ["Strøm", /tibber|fjordkraft|strømforbruk/],
  [
    "Vedlikehold",
    /biltema|jula|byggmax|maxbo|obs bygg|monter|skruer|bolter|maling/,
  ],
  ["Klær", /h&m|cubus|dressmann|lindex|kappahl|bukse|genser/],
  ["Skole", /akademika|pensum/],
  ["Abonnementer", /netflix|spotify|viaplay|disney\+|apple tv/],
  ["Hjem", /clas ohlson|kid interiør|tilbords|jernia/],
];
export function receiptCategory(merchant: string, items: { name: string }[]) {
  for (const value of [merchant, ...items.map((i) => i.name)]) {
    const hit = categories.find(([, pattern]) =>
      pattern.test(value.toLowerCase()),
    );
    if (hit) return hit[0];
  }
  return "Annet";
}

// Only compare the seam. Identical purchases elsewhere must stay separate.
export function mergeReceiptPages(pages: string[]) {
  const rows: string[] = [];
  const key = (s: string) =>
    s.toLowerCase().replace(/\s+/g, "").replace(/,/g, ".");
  for (const text of pages) {
    const next = text
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    let count = Math.min(rows.length, next.length);
    for (; count > 0; count--) {
      const head = next.slice(0, count);
      if (
        head.some((s) => /\d[.,]\s*\d\d/.test(s)) &&
        head.every((s, i) => key(s) === key(rows[rows.length - count + i]))
      )
        break;
    }
    rows.push(...next.slice(count));
  }
  return rows.join("\n");
}
