import type { Address, Addresses } from "./data";

type Role = keyof Addresses;
type Getter = (obj: unknown, key: string) => unknown;

function clean(value: unknown) {
  if (typeof value !== "string") return;
  const s = value.replace(/\s+/g, " ").trim();
  if (
    !s ||
    s.length > 120 ||
    /[*•…@<>]|xxx|\.{3}|https?:|\d{8}|logg inn|sign in|log in|ikke oppgitt|not available|^unknown$|^null$|^n\/a$|^[-–—]+$/i.test(
      s,
    )
  )
    return;
  return s;
}
function put(out: Addresses, role: Role, fields: Address) {
  const a: Address = {};
  for (const key of Object.keys(fields) as (keyof Address)[]) {
    const s = clean(fields[key]);
    if (s) a[key] = s;
  }
  if (Object.keys(a).length) out[role] = a;
}
export function shippingFields(
  source: unknown,
  get: Getter = (obj, key) => {
    const o = obj as Record<string, unknown> | undefined;
    return o?.[key] ?? o?.[key.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase())];
  },
) {
  const out: Addresses = {};
  function read(role: Role, prefix: string) {
    const party = get(source, prefix);
    const addr =
      get(source, prefix + "Address") ?? get(party, "address") ?? party;
    const field = (...keys: string[]) =>
      keys
        .map((k) => clean(get(addr, k)) ?? clean(get(party, k)))
        .find(Boolean);
    const name =
      clean(get(source, prefix + "Name")) ??
      field("name", "companyName", "fullName") ??
      (role !== "delivery" ? clean(party) : undefined);
    const line = field(
      "addressLine1",
      "streetAddress",
      "street",
      "streetName",
      "address1",
    );
    const street = line
      ? [line, field("houseNumber"), field("addressLine2")]
          .filter(Boolean)
          .join(" ")
      : addr !== party
        ? clean(addr)
        : undefined;
    put(out, role, {
      person: name,
      street,
      zip: field("postalCode", "zipCode", "zip", "postcode"),
      town: field("city", "town", "postalCity", "postOffice"),
      country: field("country", "countryName", "countryCode"),
    });
  }
  for (const role of ["sender", "recipient", "delivery"] as const) {
    const keys = {
      sender: ["sender", "shipper", "consignor"],
      recipient: ["recipient", "receiver", "consignee"],
      delivery: [
        "delivery",
        "pickupPoint",
        "servicePoint",
        "recipientHandling",
      ],
    };
    for (const k of keys[role]) {
      read(role, k);
      if (out[role]) break;
    }
  }
  const pickup = clean(get(source, "expectedPickupUnitName"));
  if (pickup) out.delivery = { ...out.delivery, person: pickup };
  return out;
}

export const labels =
  /^(avsender|sender|shipper|absender|mottaker|recipient|receiver|consignee|empfänger|leveringsadresse|delivery address|ship to|zustelladresse|lieferadresse|hentested|pickup point)\s*:?$/i;

export function labeledFields(input: unknown) {
  const out: Addresses = {};
  if (!Array.isArray(input)) return out;
  for (const pair of input.slice(0, 24)) {
    if (
      !Array.isArray(pair) ||
      typeof pair[0] !== "string" ||
      pair[0].length > 40 ||
      !labels.test(pair[0]) ||
      typeof pair[1] !== "string" ||
      pair[1].length > 400
    )
      continue;
    const role = /^(avsender|sender|shipper|absender)/i.test(pair[0])
      ? "sender"
      : /^(mottaker|recipient|receiver|consignee|empfänger)/i.test(pair[0])
        ? "recipient"
        : "delivery";
    const parts = pair[1]
      .split(/[\n,]+/)
      .map((x: string) => x.trim())
      .filter(Boolean);
    if (parts.length > 5) continue;
    const a: Address = {};
    for (const [i, line] of parts.entries()) {
      const text = clean(line);
      if (
        !text ||
        labels.test(text) ||
        /[:?!]|\b(tracking|sporingsnummer|delivered|levert|underveis|vis mer|show more|logg|verify|bekreft|telefon|phone)\b/i.test(
          text,
        )
      )
        continue;
      const postal = text.match(
        /^(?:[A-Z]{2}-)?(\d{3} ?\d{1,3})\s+([A-Za-zÀ-ž .'-]+)$/,
      );
      if (postal) {
        a.zip = postal[1];
        a.town = postal[2];
      } else if (
        /^(norge|norway|sverige|sweden|danmark|denmark|tyskland|deutschland|germany|USA|NO|SE|DK|DE|Finland|Nederland|Netherlands)$/i.test(
          text,
        )
      )
        a.country = text;
      else if (
        /^[A-Za-zÀ-ž .'-]+\s+\d{1,4}\s?[a-z]?$|^\d{1,4} [A-Za-zÀ-ž .'-]+$/i.test(
          text,
        )
      )
        a.street = text;
      else if (
        i === 0 &&
        (role !== "delivery" || parts.length > 1) &&
        /^[A-Za-zÀ-ž][A-Za-zÀ-ž0-9 .&'’-]{1,69}$/.test(text)
      )
        a.person = text;
    }
    if (!out[role]) put(out, role, a);
  }
  return out;
}

// Keep a missing role on refresh, replace a changed destination as a unit.
export function combine(base?: Addresses, next?: Addresses) {
  const out = { ...base };
  for (const role of Object.keys(next ?? {}) as Role[]) {
    const prior = base?.[role],
      fresh = next?.[role];
    if (!fresh) continue;
    const changed = (Object.keys(fresh) as (keyof Address)[]).some(
      (key) =>
        prior?.[key] && fresh[key]?.toLowerCase() !== prior[key].toLowerCase(),
    );
    out[role] = changed ? fresh : { ...prior, ...fresh };
  }
  return Object.keys(out).length ? out : undefined;
}
export function resolveAddresses(auto?: Addresses, manual?: Addresses) {
  const out = { ...auto };
  for (const role of Object.keys(manual ?? {}) as Role[]) {
    const user = manual?.[role];
    if (!user) continue;
    const prior = auto?.[role];
    const moved = (["zip", "town", "street", "country"] as const).some(
      (k) =>
        user[k] &&
        prior?.[k] &&
        user[k].toLowerCase() !== prior[k].toLowerCase(),
    );
    out[role] = { ...(moved ? { person: prior?.person } : prior), ...user };
  }
  return out;
}
