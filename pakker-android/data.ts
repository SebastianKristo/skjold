export type Address = Partial<
  Record<"person" | "street" | "zip" | "town" | "country", string>
>;
export type Addresses = Partial<
  Record<"sender" | "recipient" | "delivery", Address>
>;
export type Parcel = {
  addresses?: Addresses;
  local?: boolean;
  privateLink?: string;
  posten?: import("./posten").Snapshot;
  id: string;
  name: string;
  carrier: string;
  stage: number;
  step?: number;
  demoDate?: string;
  nextScan?: number;
  pickup?: boolean;
  imported?: boolean;
  event?: keyof typeof titles;
  day: number;
  origin: string;
  brand?: string;
  seen?: boolean;
  archived?: boolean;
  deliveryPhoto?: "door";
  sharedWith?: string[];
};
export { allNames as carriers } from "./tracking";
const seed = (
  name: string,
  carrier: string,
  id: string,
  stage: number,
  day: number,
  origin: string,
  event: keyof typeof titles,
  seen = true,
): Parcel => ({
  event,
  name,
  brand: name,
  id,
  carrier,
  stage,
  day,
  origin,
  deliveryPhoto: event === "home" ? "door" : undefined,
  seen,
});
export const initial = [
  seed(
    "Nike",
    "UPS",
    "1Z84A6900391822671",
    2,
    0,
    "Portland, OR",
    "truck",
    false,
  ),
  seed("Apple", "FedEx", "782394156021", 1, 1, "Cupertino, CA", "plane", false),
  seed("Amazon", "USPS", "9400111899223856324105", 1, 2, "Seattle, WA", "hub"),
  seed(
    "adidas",
    "DHL Express",
    "5182903671",
    1,
    4,
    "Los Angeles, CA",
    "customs",
  ),
  seed("Zara", "UPS", "1Z29318E0397726356", 3, -1, "Miami, FL", "home"),
  seed("IKEA", "FedEx", "392546820133", 3, -3, "Elizabeth, NJ", "shop"),
];
export function date(day: number) {
  if (day === 0) return "I dag";
  if (day === 1) return "I morgen";
  if (day === -1) return "I går";
  const d = new Date();
  d.setDate(d.getDate() + day);
  return d.toLocaleDateString("nb-NO", { month: "short", day: "numeric" });
}
export const eta = (p: Parcel) =>
  p.local
    ? "Lokalt"
    : p.posten
      ? p.posten.scans[0].time.split(" kl.")[0].replace(/\s+\d{4}$/, "")
      : p.step != null
        ? p.stage === 3
          ? "Kl. 14.17"
          : "14.00–17.00"
        : p.stage === 2
          ? "14.00–17.00"
          : date(p.day);
export function history(p: Parcel) {
  if(p.origin==="Skjold OS" && !p.posten) return [];
  if (p.posten) return p.posten.scans.map((s) => [s.title, s.place, s.time]);
  if (p.step != null)
    return journey
      .slice(0, p.step + 1)
      .map(([event, title, place, time]) => [
        p.pickup && event === "home"
          ? "Hentet i butikk"
          : p.pickup && event === "truck"
            ? "På vei til butikk"
            : title,
        place,
        p.demoDate + " · " + time,
      ])
      .reverse();
  const type = kind(p);
  if (type === "plane" || type === "hub" || type === "customs") {
    const [title, place] =
      type === "plane"
        ? ["Sendt med fly", "San Francisco, CA"]
        : type === "customs"
          ? ["Ankom tollen", "Newark, NJ"]
          : ["Ankom pakkesentralen", "Chicago, IL"];
    return [
      [title, place, "I dag · 09.30"],
      ["Forlot terminalen", p.origin, "I går · 18.25"],
      ["Fraktetikett opprettet", p.origin, "I går · 08.12"],
    ];
  }
  const depot = p.stage === 3 ? p.day : 0;
  const events = [
    [
      "Fraktetikett opprettet",
      p.origin,
      date(depot - Math.max(0, p.stage - 1)) + " · 08.20",
    ],
    [
      "Forlot terminalen",
      p.origin,
      date(depot - (p.stage >= 2 ? 1 : 0)) + " · 09.15",
    ],
    [
      type === "shop" ? "På vei til butikk" : "Ute for levering",
      "Brooklyn, NY",
      date(depot) + " · 09.42",
    ],
    [status(p), "Brooklyn, NY", date(p.day) + " · 14.17"],
  ]
    .slice(0, p.stage + 1)
    .reverse();
  if (p.stage >= 2 && !p.origin.endsWith(", NJ")) {
    events.splice(p.stage - 1, 0, [
      "Ankom sorteringsterminalen",
      p.origin === "Miami, FL" ? "Charlotte, NC" : "Chicago, IL",
      date(depot - 1) + " · 20.36",
    ]);
  }
  return events;
}

export function kind(p: Parcel) {
  return p.event ?? "label";
}
export const titles = {
  truck: "Kommer\ni dag",
  plane: "På vei\nmed fly",
  hub: "På\nterminal",
  customs: "I tollen",
  home: "Levert\nhjem",
  shop: "Hentet\ni butikk",
  label: "Etikett\nopprettet",
};
export function status(p: Parcel) {
  if (p.posten) return p.posten.heading;
  if (p.pickup && p.stage === 2) return "På vei til butikk";
  return {
    truck: "Ute for levering",
    plane: "Flyfrakt",
    hub: "På pakkesentral",
    customs: "Til tollbehandling",
    home: "Levert ved døren",
    shop: "Hentet i butikk",
    label: "Fraktetikett opprettet",
  }[kind(p)];
}

// A fixed scenario clock keeps the same scans after restarting the app.
const journey = [
  ["label", "Fraktetikett opprettet", "Amsterdam", "08.12", 0],
  ["plane", "Sendt med fly", "Billund", "09.05", 1],
  ["customs", "Ankom tollen", "Gardermoen", "10.40", 1],
  ["hub", "Ankom pakkesentralen", "Bergen", "12.20", 1],
  ["truck", "Ute for levering", "Bergen", "13.15", 2],
  ["home", "Levert ved døren", "Bergen", "14.17", 3],
] as const;
export const finalStep = journey.length - 1;
export function demoShipment(p: Parcel, step = 0, play = false): Parcel {
  const [event, , , , stage] = journey[step];
  const pickup = p.pickup && step === finalStep;
  return {
    ...p,
    origin: journey[0][2],
    step,
    stage,
    day: 0,
    event: pickup ? "shop" : event,
    seen: !step,
    deliveryPhoto: event === "home" && !pickup ? "door" : undefined,
    demoDate:
      step && p.demoDate
        ? p.demoDate
        : new Date().toLocaleDateString("nb-NO", {
            day: "numeric",
            month: "short",
            year: "numeric",
          }),
    nextScan: play && step < finalStep ? Date.now() + 12000 : undefined,
  };
}
export function demoNumber() {
  return "DEMO" + Date.now().toString().slice(-9);
}
export const statusColors: Record<keyof typeof titles, [string, string]> = {
  truck: ["#de551d", "#932b19"],
  plane: ["#3183b8", "#143967"],
  hub: ["#287bd1", "#153f79"],
  customs: ["#92649d", "#332344"],
  home: ["#308269", "#10423f"],
  shop: ["#b44e50", "#422740"],
  label: ["#377cc0", "#153f79"],
};
