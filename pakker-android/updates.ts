import { combine, labels } from "./trackingAddresses";
import type { Parcel } from "./data";
import { applyPosten, lookup, type Snapshot } from "./posten";
import { integrated, usesPage } from "./tracking";
import { pageURL, trusted, readRows } from "./dynamicTracking";

export const trackable = (p: Parcel) =>
  !!p.posten &&
  !p.archived &&
  !p.local &&
  p.stage !== 3 &&
  integrated(p.carrier);
export const signature = (s: Snapshot) =>
  JSON.stringify([s.heading, s.scans[0]?.time, s.scans[0]?.title]);
export function mergeScan(p: Parcel, s: Snapshot): Parcel {
  const old = p.posten;
  if (!old || old.checked > s.checked) return p;
  s = { ...s, addresses: combine(old.addresses, s.addresses) };
  if (usesPage(p.carrier) && !p.local && old.heading !== "Venter på sporing") {
    const past = old.scans.filter(
      (a) =>
        a.time !== "Tid ikke oppgitt" &&
        !s.scans.some((b) => a.time === b.time && a.title === b.title),
    );
    s = { ...s, scans: [...s.scans, ...past].slice(0, 200) };
  }
  return {
    ...applyPosten(p, s),
    local: false,
    seen: signature(old) === signature(s) ? p.seen : false,
  };
}

// Only use dated, visible history rows. JS-only sites wait for the foreground WebView.
export function staticHistory(html: string) {
  const rows = Array.from(
    html
      .replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
      .matchAll(/<(li|tr|article)\b[^>]*>([\s\S]*?)<\/\1>/gi),
    (m) =>
      m[2]
        .replace(/<[^>]*>/g, "\n")
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .trim(),
  );
  const contacts: string[][] = [];
  const body = html
    .replace(
      /<([a-z][a-z0-9]*)\b[^>]*(?:\shidden\b|aria-hidden=["']true["']|display\s*:\s*none|visibility\s*:\s*hidden)[^>]*>[\s\S]*?<\/\1>/gi,
      "",
    )
    .replace(
      /<(script|style|template|noscript|footer|header|form|nav)\b[^>]*>[\s\S]*?<\/\1>/gi,
      "",
    );
  const strip = (s: string) =>
    s
      .replace(/<br\s*\/?>|<\/p>/gi, "\n")
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .trim();
  for (const m of body.matchAll(
    /<(dt|th|td|h[2-5])\b[^>]*>([\s\S]{1,140}?)<\/\1>\s*<(dd|td|address|p)\b[^>]*>([\s\S]{1,600}?)<\/\3>/gi,
  )) {
    if (/\bhidden\b|display\s*:\s*none|visibility\s*:\s*hidden/i.test(m[0]))
      continue;
    const key = strip(m[2]);
    if (labels.test(key)) contacts.push([key, strip(m[4])]);
  }
  return readRows(
    rows.filter((r) => /\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}|\b20\d\d\b/.test(r)),
    contacts,
  );
}
export async function inBackground(p: Parcel) {
  if (!usesPage(p.carrier)) return lookup(p.id, p.carrier);
  const url = pageURL(p.carrier, p.id, p.privateLink);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);
  try {
    const res = await fetch(url, {
      credentials: "omit",
      signal: controller.signal,
      headers: { "Cache-Control": "no-cache", "Accept-Language": "nb-NO" },
    });
    if (!res.ok || !trusted(p.carrier, res.url)) return;
    const html = await res.text();
    if (!html.toUpperCase().includes(p.id.toUpperCase())) return;
    const data = staticHistory(html);
    if (!data) return;
    const old = p.posten!.scans[0];
    if (
      old &&
      old.time !== "Tid ikke oppgitt" &&
      p.posten!.heading !== "Venter på sporing" &&
      !data.scans.some((s) => s.time === old.time && s.title === old.title)
    )
      return;
    return data;
  } finally {
    clearTimeout(timer);
  }
}
