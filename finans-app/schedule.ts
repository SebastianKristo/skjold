import { day, months } from "./ledger";
import type { Plan } from "./Subscriptions";
import { identify } from "./merchant";

export const units = ["dager", "uker", "måneder", "år"];
export function period(p: Plan) {
  if (p.every && p.every > 0 && units.includes(p.unit || ""))
    return { every: p.every, unit: p.unit! };
  return p.interval === "Årlig"
    ? { every: 1, unit: "år" }
    : { every: p.interval === "Kvartalsvis" ? 3 : 1, unit: "måneder" };
}
export function frequency(every: number, unit: string) {
  if (every === 1)
    return ["Daglig", "Ukentlig", "Månedlig", "Årlig"][units.indexOf(unit)];
  if (unit === "måneder" && every === 3) return "Kvartalsvis";
  if (unit === "år" && every === 2) return "Annethvert år";
  return (
    "Hver " + every + ". " + ["dag", "uke", "måned", "år"][units.indexOf(unit)]
  );
}
export function annual(p: Plan) {
  const { every, unit } = period(p);
  return Math.round((p.price * [365, 52, 12, 1][units.indexOf(unit)]) / every);
}
// Compute from the original date each time so a short February never moves a March 31 renewal.
export function next(p: Plan, today = day()) {
  if (p.date >= today) return p.date;
  const { every, unit } = period(p);
  const [y, m, d] = p.date.split("-").map(Number);
  if (unit === "dager" || unit === "uker") {
    const step = 86400000 * every * (unit === "uker" ? 7 : 1),
      start = Date.parse(p.date);
    return new Date(
      start + Math.ceil((Date.parse(today) - start) / step) * step,
    )
      .toISOString()
      .slice(0, 10);
  }
  const step = every * (unit === "år" ? 12 : 1);
  const [year, month] = today.split("-").map(Number);
  const offset = Math.max(0, Math.ceil(((year - y) * 12 + month - m) / step));
  function occurrence(n: number) {
    const index = m - 1 + n * step;
    return new Date(
      Date.UTC(
        y,
        index,
        Math.min(d, new Date(Date.UTC(y, index + 1, 0)).getUTCDate()),
      ),
    )
      .toISOString()
      .slice(0, 10);
  }
  const candidate = occurrence(offset);
  return candidate < today ? occurrence(offset + 1) : candidate;
}

const ordinals =
  "første andre tredje fjerde femte sjette sjuende åttende niende tiende ellevte tolvte trettende fjortende femtende sekstende syttende attende nittende tjuende tjueførste tjueandre tjuetredje tjuefjerde tjuefemte tjuesjette tjuesjuende tjueåttende tjueniende trettiende trettiførste".split(
    " ",
  );
export function parsePlan(input: string, today = day()) {
  const source = input
    .trim()
    .replace(/^(?:legg til|nytt abonnement|jeg betaler for)\s*:?\s*/i, "");
  const text = source.toLowerCase();
  const price =
    text.match(
      /(\d+(?:[ \u00a0]\d{3})*(?:[.,]\d{1,2})?)\s*(?:kr(?:oner)?\b|nok\b|\/-)/i,
    )?.[1] ||
    text.match(/(?:koster|betaler|nok|kr)\s*(\d+(?:[.,]\d{1,2})?)/)?.[1];
  const amount = Math.round(
    Number(price?.replace(/\s/g, "").replace(",", ".")) * 100,
  );
  const service = source
    .split(
      /[,;\n]|\.\s|\s+(?=den\b|trekkes|koster|betaler|hver|annet|årlig|månedlig|ukentlig|på\s+\d|for\s+\d|\d+\s*(?:kr|nok))/i,
    )[0]
    .trim();
  const name = /youtube\s*premium/i.test(source)
    ? "YouTube Premium"
    : service || identify(source)?.navn || "";
  const repeat = text.match(
    /hver(?:t)?\s+(\d+|annen|annet|andre|tredje|fjerde|sjette)\.?\s*(dag|uke|måned|år)/,
  );
  const every = /annet\s*hvert\s*år|annethvert\s*år/.test(text)
    ? 2
    : /kvartal/.test(text)
      ? 3
      : repeat
        ? Number(repeat[1]) ||
          ({ tredje: 3, fjerde: 4, sjette: 6 } as Record<string, number>)[
            repeat[1]
          ] ||
          2
        : 1;
  const token = repeat?.[2] || text.match(/måned|kvartal|år|uke|daglig/)?.[0];
  const unit =
    token === "år"
      ? "år"
      : token === "uke"
        ? "uker"
        : token?.startsWith("dag")
          ? "dager"
          : "måneder";
  const number = Array.from(
    text.matchAll(/\bden\s+(\d{1,2}|[a-zæøå]+)/g),
    (m) => m[1],
  ).find((v) => Number(v) > 0 || ordinals.includes(v));
  const dom = Number(number) || ordinals.indexOf(number || "") + 1;
  const explicit = text.match(/\b(\d{1,2})[./](\d{1,2})[./](20\d\d)\b/);
  const named = Array.from(
    text.matchAll(/\b(\d{1,2})\.?\s+([a-zæøå]+)(?:\s+(20\d\d))?/g),
  ).find((r) => months.some((x) => x.toLowerCase() === r[2]));
  const m = months.findIndex((x) => x.toLowerCase() === named?.[2]) + 1;
  const [year, month] = today.split("-").map(Number);
  let date = "";
  if (explicit || m) {
    const y = Number(explicit?.[3] || named?.[3] || year),
      mm = Number(explicit?.[2] || m),
      dd = Number(explicit?.[1] || named?.[1]);
    if (
      mm >= 1 &&
      mm <= 12 &&
      dd >= 1 &&
      dd <= new Date(Date.UTC(y, mm, 0)).getUTCDate()
    ) {
      date = new Date(Date.UTC(y, mm - 1, dd)).toISOString().slice(0, 10);
      if (!explicit && !named?.[3] && date < today)
        date = new Date(Date.UTC(y + 1, mm - 1, dd)).toISOString().slice(0, 10);
    }
  } else if (dom > 0 && dom <= 31) {
    // Use the previous full month as the anchor for e.g. the 31st in February.
    let i = month - 1;
    while (new Date(Date.UTC(year, i + 1, 0)).getUTCDate() < dom) i--;
    date = new Date(Date.UTC(year, i, dom)).toISOString().slice(0, 10);
  }
  const plan: Plan = {
    id: "",
    paused: false,
    name,
    price: amount || 0,
    date: date || today,
    every,
    unit,
    interval: frequency(every, unit),
  };
  return {
    plan,
    missing: [
      !name && "tjeneste",
      !amount && "pris",
      (!token || every > 999) && "intervall",
      !date && "dato",
    ].filter(Boolean),
  };
}

export function trialDate(text: string, today = day()) {
  const duration = text.match(
    /(\d{1,3})\s*(dager|uker|måneder|måned|days|weeks|months)\b/i,
  );
  if (!duration) return "";
  const n = Number(duration[1]),
    unit = duration[2].toLowerCase();
  const d = new Date(today + "T12:00:00Z");
  if (unit.startsWith("m")) {
    const original = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + n);
    d.setUTCDate(
      Math.min(
        original,
        new Date(
          Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
        ).getUTCDate(),
      ),
    );
  } else
    d.setUTCDate(d.getUTCDate() + n * (/^(uker|weeks)/.test(unit) ? 7 : 1));
  return d.toISOString().slice(0, 10);
}
export function parseDocument(raw: string, today = day()) {
  const lines = raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const line =
    lines.find((s) =>
      /forny|neste trekk|neste betal|renews|next billing|next payment/i.test(s),
    ) || "";
  const price =
    lines.find(
      (s) =>
        /total|sum å betale|beløp|per (måned|år)/i.test(s) && /kr|nok/i.test(s),
    ) || "";
  const text = [line, price, ...lines]
    .join("\n")
    .replace(/(20\d\d)-(\d\d)-(\d\d)/g, "$3.$2.$1")
    .replace(/monthly|\/mo\b|\/mnd\b/gi, "månedlig")
    .replace(/annual(?:ly)?|yearly|\/yr\b/gi, "årlig")
    .replace(/weekly/gi, "ukentlig");
  const { plan, missing } = parsePlan(text, today);
  const known = lines
    .filter(
      (line) => !/app store|google play store|apple.com\/bill/i.test(line),
    )
    .map((s) => identify(s))
    .find(Boolean);
  plan.name =
    known?.navn ||
    lines.find(
      (s) =>
        !/(kvittering|receipt|invoice|faktura|abonnement|subscription|app store|@|\d+[.,]\d+|https:)/i.test(
          s,
        ) &&
        s.length > 2 &&
        s.length < 45,
    ) ||
    "";
  if (missing.includes("dato")) plan.date = "";
  else plan.date = next(plan, today);
  return plan;
}
