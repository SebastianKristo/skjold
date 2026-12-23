const links = new Map([
  ["DHL", "https://www.dhl.com/no-no/home/tracking.html?submit=1&tracking-id="],
  ["Bring", "https://sporing.bring.no/sporing/"],
  ["Helthjem", "https://helthjem.no/sporing?sporingsnummer="],
  [
    "DHL Paket",
    "https://www.dhl.de/en/privatkunden/dhl-sendungsverfolgung.html?piececode=",
  ],
  [
    "PostNord Sweden",
    "https://www.postnord.se/vara-verktyg/spara-brev-paket-och-pall/?shipmentId=",
  ],
  ["Australia Post", "https://auspost.com.au/mypost/track/#/details/"],
  [
    "Canada Post",
    "https://www.canadapost-postescanada.ca/track-reperage/en#/details/",
  ],
  [
    "La Poste (Colissimo)",
    "https://www.laposte.fr/outils/suivre-vos-envois?code=",
  ],
  ["Swiss Post", "https://service.post.ch/ekp-web/ui/list/detail/"],
  ["InPost (PL)", "https://inpost.pl/sledzenie-przesylek?number="],
  ["Posti", "https://www.posti.fi/en/tracking#/item/"],
  ["Cainiao", "https://global.cainiao.com/detail.htm?mailNoList="],
  ["YunExpress", "https://www.yuntrack.com/parcelTracking?id="],
  ["Aramex", "https://www.aramex.com/us/en/track/results?ShipmentNumber="],
  ["EVRi", "https://www.evri.com/track/parcel/"],
  ["Posten", "https://sporing.posten.no/sporing/"],
  ["PostNord", "https://my.postnord.no/tracking/"],
  ["UPS", "https://www.ups.com/track?tracknum="],
  ["FedEx", "https://www.fedex.com/fedextrack/?trknbr="],
  [
    "DHL Express",
    "https://www.dhl.com/no-no/home/tracking.html?submit=1&tracking-id=",
  ],
  ["USPS", "https://tools.usps.com/go/TrackConfirmAction?tLabels="],
  [
    "Royal Mail",
    "https://www.royalmail.com/track-your-item#/tracking-results/",
  ],
]);
export function trackingURL(carrier: string, id: string) {
  const base = links.get(carrier);
  if (base) return base + encodeURIComponent(id);
  if (provider(carrier) === "17TRACK")
    return (
      "https://t.17track.net/en#nums=" +
      encodeURIComponent(id) +
      "&fc=" +
      registry[carrier]
    );
  return undefined;
}

import directory from "./assets/carriers.json";
export const registry: Record<string, number> = directory;
export const usesPage = (carrier: string) =>
  [
    "DHL Express",
    "DHL",
    "DHL Paket",
    "FedEx",
    "UPS",
    "Helthjem",
    "Porterbuddy",
  ].includes(carrier);
export const integrated = (carrier: string) =>
  ["PostNord", "Posten", "Bring"].includes(carrier) || usesPage(carrier);
export function provider(carrier: string) {
  if (links.has(carrier)) return carrier;
  return registry[carrier] ? "17TRACK" : undefined;
}
export const popular = [
  "Posten",
  "PostNord",
  "Bring",
  "Helthjem",
  "Porterbuddy",
  "DHL Express",
  "UPS",
  "FedEx",
  "Instabox",
  "Budbee",
  "DB Schenker",
  "DSV",
  "USPS",
  "Royal Mail",
];
export const allNames = [
  ...new Set([
    ...popular,
    ...Object.keys(directory).sort((a, b) => a.localeCompare(b)),
    "Annen",
  ]),
];

// Format hints only. Never probe multiple carriers with a user's tracking ID.
const postalCodes = new Map([
  ["NO", "Posten"],
  ["SE", "PostNord"],
  ["DK", "PostNord"],
  ["DE", "DHL Paket"],
  ["US", "USPS"],
  ["GB", "Royal Mail"],
  ["FI", "Posti"],
  ["CN", "China Post"],
  ["JP", "Japan Post"],
  ["CA", "Canada Post"],
  ["FR", "La Poste (Colissimo)"],
  ["CH", "Swiss Post"],
  ["AU", "Australia Post"],
]);
export function carrierHints(input: string): string[] {
  const n = input.replace(/[\s-]/g, "").toUpperCase();
  if (/^1Z[A-Z0-9]{16}$/.test(n)) return ["UPS"];
  if (/^[A-Z]{2}\d{9}[A-Z]{2}$/.test(n)) {
    const postal = postalCodes.get(n.slice(-2));
    return postal ? [postal] : [];
  }
  if (/^JJD\d{10,20}$/.test(n)) return ["DHL Express"];
  if (/^YT\d{16}$/.test(n)) return ["YunExpress"];
  if (/^707\d{14}$/.test(n)) return ["Posten", "Bring"];
  if (/^00\d{18}$/.test(n)) return ["PostNord", "Bring", "Posten"];
  if (/^9[23456]\d{20}$/.test(n)) return ["USPS"];
  if (/^\d{10}$/.test(n)) return ["DHL Express", "PostNord"];
  if (/^\d{12}$/.test(n)) return ["FedEx", "UPS"];
  if (/^\d{15}$/.test(n)) return ["FedEx", "PostNord"];
  return [];
}
