import places from "./assets/poststeder.json";
import { combine, shippingFields, labeledFields } from "./trackingAddresses";
import type { Parcel, Addresses } from "./data";
import { trackingURL, integrated, usesPage } from "./tracking";

type Scan = {
  title: string;
  place: string;
  time: string;
  point?: [number, number];
};
export type Snapshot = {
  addresses?: Addresses;
  heading: string;
  scans: Scan[];
  checked: number;
  size?: { cm?: number[]; kg?: number };
  version?: number;
  complete?: boolean;
  delivered?: boolean;
};
const postcodes: Record<string, [string, number, number]> =
  places as unknown as Record<string, [string, number, number]>;
const unique = new Map<string, [number, number] | null>();
for (const [name, x, y] of Object.values(postcodes)) {
  const key = name.toUpperCase(),
    previous = unique.get(key);
  unique.set(
    key,
    previous === null ||
      (previous && Math.hypot(previous[0] - x, previous[1] - y) > 0.35)
      ? null
      : [x, y],
  );
}

export function locationFor(raw: string): Pick<Scan, "place" | "point"> {
  const place = raw.replace(/^[\s,•·–-]+|[\s,•·–-]+$/g, "").trim();
  const match = place.match(/^(?:NO-)?(\d{4})\s+(.+?)(?:,?\s+NORGE)?$/i);
  if (match) {
    const row = postcodes[match[1]];
    if (row && row[0].toUpperCase() === match[2].toUpperCase())
      return { place: match[1] + " " + row[0], point: [row[1], row[2]] };
  }
  const point = unique.get(place.toUpperCase());
  return { place, point: point ?? undefined };
}

function plain(html: string) {
  return html
    .replace(/<button\b[^>]*>[\s\S]*?<\/button>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|#\d+|#x[\da-f]+);/gi, (entity) => {
      const named: Record<string, string> = {
        "&amp;": "&",
        "&lt;": "<",
        "&gt;": ">",
        "&quot;": '"',
        "&apos;": "'",
        "&nbsp;": " ",
      };
      const n = entity.startsWith("&#x")
        ? parseInt(entity.slice(3), 16)
        : parseInt(entity.slice(2), 10);
      return (
        named[entity] ??
        (n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "")
      );
    })
    .replace(/\s+/g, " ")
    .trim();
}
const unreadable =
  "Fant ingen lesbar historikk. Sjekk nummeret eller prøv igjen senere.";
const months =
  "januar februar mars april mai juni juli august september oktober november desember".split(
    " ",
  );
function scan(title: string, iso: string, place: string): Scan | undefined {
  const d = iso.match(/^(\d{4})-(\d\d)-(\d\d)[T ](\d\d:\d\d)/);
  if (!d || !title) return;
  return {
    title: plain(title),
    time:
      Number(d[3]) +
      ". " +
      months[Number(d[2]) - 1] +
      " " +
      d[1] +
      " kl. " +
      d[4],
    ...locationFor(place),
  };
}

// Posten renders a collapsed list. “Vis mer” uses the eventSet in the page's
// serialized React Router data. Resolve only the referenced event fields.
function expanded(html: string): { scans: Scan[]; addresses?: Addresses } {
  const chunks = html.split('streamController.enqueue("').slice(1);
  for (const chunk of chunks) {
    try {
      const text = chunk.split('");</script>')[0];
      if (!text.includes("eventSet")) continue;
      const table: unknown[] = JSON.parse(JSON.parse('"' + text + '"'));
      if (!Array.isArray(table)) continue;
      function field(obj: unknown, name: string) {
        if (!obj || typeof obj !== "object") return;
        if (table.indexOf(name) < 0) return;
        const index = (obj as Record<string, unknown>)[
          "_" + table.indexOf(name)
        ];
        if (typeof index === "number") return table[index];
      }
      const groups = table.filter((v) => Array.isArray(field(v, "eventSet")));
      if (groups.length !== 1) continue;
      const result: Scan[] = [];
      for (const i of field(groups[0], "eventSet") as number[]) {
        const get = (key: string) => {
          const value = field(table[i], key);
          return typeof value === "string" ? value : "";
        };
        const e = scan(
          get("description"),
          get("dateIso"),
          [get("postalCode"), get("city")].filter(Boolean).join(" "),
        );
        if (e) result.push(e);
      }
      const parent = table.find((v) => {
        const packages = field(v, "packageSet");
        return (
          Array.isArray(packages) &&
          packages.length === 1 &&
          table[packages[0]] === groups[0]
        );
      });
      return {
        scans: result,
        addresses: combine(
          shippingFields(parent, field),
          shippingFields(groups[0], field),
        ),
      };
    } catch {
      continue;
    }
  }
  return { scans: [] };
}

function measurements(values: unknown[]) {
  const numeric = values.map((v) => Number(String(v ?? "").replace(",", ".")));
  const dims = numeric.slice(0, 3);
  const cm = dims.every((x) => x > 0 && Number.isFinite(x)) ? dims : undefined;
  const kg =
    numeric[3] > 0 && Number.isFinite(numeric[3]) ? numeric[3] : undefined;
  return cm || kg ? { cm, kg } : undefined;
}
export function parseNord(html: string, id: string): Snapshot {
  const missing =
    "PostNord finner ikke sendingen. Sjekk kollinummeret eller prøv senere.";
  const raw =
    html.match(
      /<script[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/,
    )?.[1] ??
    html
      .match(/data-page="([^"]+)"/)?.[1]
      ?.replaceAll("&quot;", '"')
      .replaceAll("&amp;", "&");
  if (!raw) throw new Error(unreadable);
  let page;
  try {
    page = JSON.parse(raw);
  } catch {
    throw new Error(unreadable);
  }
  if (page.component === "Errors/ShipmentNotFound") throw new Error(missing);
  const shipment = page.props?.shipment;
  if (!shipment || shipment.is_fake || !Array.isArray(shipment.parcels))
    throw new Error(unreadable);
  const parcel =
    shipment.parcels.length === 1
      ? shipment.parcels[0]
      : shipment.parcels.find((p: { id: string }) => String(p.id) === id);
  if (!parcel) throw new Error("Bruk kollinummeret for én pakke.");
  const scans: Scan[] = [];
  for (const e of parcel.events ?? []) {
    const s = scan(e.text ?? "", e.created_at ?? "", e.location_name ?? "");
    if (s) scans.push(s);
  }
  if (!scans.length) throw new Error(unreadable);
  const delivered = parcel.events[0].status === "delivered_light";
  return {
    addresses: combine(
      shipment.parcels.length === 1 ? shippingFields(shipment) : undefined,
      shippingFields(parcel),
    ),
    heading: shipment.status?.title || (delivered ? "Levert" : "Underveis"),
    scans,
    checked: Date.now(),
    complete: true,
    delivered,
    version: 2,
    size:
      shipment.parcels.length === 1
        ? measurements([
            shipment.length,
            shipment.width,
            shipment.height,
            shipment.weight,
          ])
        : undefined,
  };
}

export function parsePosten(html: string): Snapshot {
  const main = html.split(/<main\b/i)[1]?.split("</main>")[0] ?? "";
  if (main.includes('data-testid="multiple-consignments-in-result"'))
    throw new Error("Flere treff. Bruk kollinummeret på den enkelte pakken.");
  const heading = plain(
    main.match(
      /<h[12][^>]*data-testid="parcel-status-heading"[^>]*>([\s\S]*?)<\/h[12]>/,
    )?.[1] ?? "",
  );
  const history =
    main.split('data-testid="parcel-history"')[1]?.split("data-testid=")[0] ??
    "";
  // Responsive layouts can render the same history twice.
  const scans: Scan[] = [];
  for (const [, row] of history.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
    const content = plain(row);
    const date = content.match(
      /(?:\d{1,2}\.\s*[a-zæøå]+\.?\s+\d{4}|\d{2}\.\d{2}\.\d{4})\s*(?:kl\.?)?\s*\d{1,2}[:.]\d{2}/i,
    );
    if (!date) continue;
    const title =
      plain(
        row.match(
          /<div[^>]*class="[^"]*hds-styled-html[^"]*"[^>]*>([\s\S]*?)<\/div>/,
        )?.[1] ?? "",
      ) || content.slice(0, date.index).trim();
    if (!title) continue;
    const time = date[0],
      extra = content.replace(title, "").replace(time, "").trim();
    const location = locationFor(
      extra.replace(/^(?:[Ss]ted|[Pp]oststed):\s*/, ""),
    );
    if (
      !scans.some(
        (s) =>
          s.title === title && s.time === time && s.place === location.place,
      )
    )
      scans.push({ title, time, ...location });
  }
  if (!heading || !scans.length) throw new Error(unreadable);
  const block = plain(
    main
      .split('data-testid="parcel-details-dimensions-list"')[1]
      ?.split("</dl>")[0] ?? "",
  );
  const size = measurements(
    ["Lengde", "Bredde", "Høyde", "Vekt"].map(
      (name, i) =>
        block.match(
          new RegExp(
            name + "\\s*([0-9.,]+)\\s*" + (i === 3 ? "kg" : "cm"),
            "i",
          ),
        )?.[1],
    ),
  );
  const { scans: all, addresses: structured } = expanded(html);
  const fallback = labeledFields([
    [
      "Avsender",
      plain(
        main.match(
          /data-testid="trackingnumber-sender-summary"[^>]*>\s*(?:<span[^>]*>)?([^<]+)/i,
        )?.[1] ?? "",
      ),
    ],
    [
      "Leveringsadresse",
      plain(
        main.match(
          /data-testid="parcel-details-delivery-address"[^>]*>([\s\S]*?)<\/p>/i,
        )?.[1] ?? "",
      ),
    ],
  ]);
  const addresses = combine(fallback, structured);
  if (all.length > scans.length)
    return {
      heading,
      addresses,
      scans: all,
      checked: Date.now(),
      complete: true,
      size,
      version: 2,
    };
  if (
    main.includes('data-testid="parcel-history-show-more-button"') &&
    scans.length === 1
  )
    throw new Error("Posten viser bare siste hendelse. Prøv igjen senere.");
  return {
    heading,
    addresses,
    scans,
    checked: Date.now(),
    complete: true,
    size,
    version: 2,
  };
}

export function applyPosten(p: Parcel, posten: Snapshot): Parcel {
  const h = posten.heading
    .toLowerCase()
    .replace(/^(pakken|sendingen) er /, "")
    .replace(/[.]$/, "");
  const done =
    posten.delivered ||
    /^(levert|utlevert|hentet)(?:$| til mottaker| i postkass| ved | på hentested| av mottaker)/.test(
      h,
    );
  const ready = /klar (for|til) henting|kan hentes|ankommet hentested/.test(h);
  const out = /utkjøring|ute for levering|på vei til deg/.test(h);
  const registered =
    /lagret lokalt|forhåndsmeldt|venter på|registrert hos avsender/.test(h);
  const event = done
    ? h.startsWith("hentet")
      ? "shop"
      : "home"
    : ready
      ? "shop"
      : out
        ? "truck"
        : registered
          ? "label"
          : /toll/.test(h)
            ? "customs"
            : /terminal|sortering/.test(h)
              ? "hub"
              : /flyfrakt/.test(h)
                ? "plane"
                : "truck";
  return {
    ...p,
    posten,
    origin: "",
    day: 0,
    step: undefined,
    nextScan: undefined,
    deliveryPhoto: undefined,
    stage: done ? 3 : ready || out ? 2 : registered ? 0 : 1,
    event,
    pickup: ready || event === "shop",
    seen:
      p.posten &&
      (p.posten.heading !== posten.heading ||
        JSON.stringify(p.posten.scans) !== JSON.stringify(posten.scans))
        ? false
        : p.seen,
  };
}

export async function lookup(
  id: string,
  carrier = "Posten",
): Promise<Snapshot> {
  if (!integrated(carrier) || usesPage(carrier))
    throw new Error("Bruk transportørens sporingsside.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let html: string;
  try {
    const preview =
      typeof document !== "undefined" &&
      location.origin === "http://localhost:8198";
    const res = await fetch(
      preview
        ? carrier === "PostNord"
          ? "/postnord"
          : carrier === "Bring"
            ? "/bring"
            : "/posten"
        : trackingURL(carrier, id)!,
      {
        ...(preview ? { method: "POST", body: id } : {}),
        credentials: "omit",
        headers: {
          Accept: "text/html",
          "Accept-Language": "nb-NO",
          "Cache-Control": "no-cache",
        },
        signal: controller.signal,
      },
    );
    if (!res.ok && !(carrier === "PostNord" && res.status === 404))
      throw new Error();
    html = await res.text();
  } catch {
    throw new Error(
      typeof document === "undefined"
        ? "Fikk ikke kontakt med " + carrier + ". Prøv igjen senere."
        : "Nettleseren kan blokkere oppslag. Prøv i mobilappen.",
    );
  } finally {
    clearTimeout(timer);
  }
  return carrier === "PostNord" ? parseNord(html, id) : parsePosten(html);
}
