import { receiptLines } from "./receiptLines";
import { identify } from "./merchant";
export function parseReceipt(text: string) {
  const rows = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const dt = text.match(/\b(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4}|\d{2})\b/);
  const iso = text.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);
  const date = dt
    ? [
        dt[1].padStart(2, "0"),
        dt[2].padStart(2, "0"),
        dt[3].length === 2 ? "20" + dt[3] : dt[3],
      ].join(".")
    : iso
      ? [iso[3], iso[2], iso[1]].join(".")
      : undefined;
  const header = rows
    .slice(0, 5)
    .find((r) => !/[.,]\d{2}\b/.test(r) && !!identify(r));
  const merchant =
    header ||
    rows
      .find(
        (r) =>
          /[a-zæøå]{2}/i.test(r) &&
          !/^(velkommen|kvittering|salgsbilag|org\b|dato|tlf|telefon|kasse|kopi|www\.)/i.test(
            r,
          ),
      )
      ?.replace(/^(butikk|selger)\s*:\s*/i, "");
  const location = rows
    .find((r) => /^(sted|adresse)[: ]|^\d{4} [a-zæøå]{2}/i.test(r))
    ?.replace(/^(sted|adresse)[: ]+/i, "");
  const { items, total } = receiptLines(rows);
  return { merchant, location, date, total, items };
}
