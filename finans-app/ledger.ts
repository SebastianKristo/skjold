export const categories = [
  "Dagligvarer",
  "Hage",
  "Møbler",
  "Transport",
  "Servering",
  "Strøm",
  "Vedlikehold",
  "Klær",
  "Hjem",
  "Skole",
  "Abonnementer",
  "Annet",
];
export const all = "Alle eiendommer",
  folders = ["Hjemme", "Sjøhuset", "Hytta"],
  accounts = ["Brukskonto", "Felleskonto", "Kredittkort"];
export const months =
  "Januar Februar Mars April Mai Juni Juli August September Oktober November Desember".split(
    " ",
  );
export const money = (n: number) =>
  Math.abs(n / 100)
    .toFixed(2)
    .replace(".", ",")
    .replace(/\B(?=(\d{3})+,)/g, " ") + " kr";
export const signed = (n: number) => (n < 0 ? "−" : "") + money(n);
export function day(ago = 0) {
  const d = new Date();
  d.setDate(d.getDate() - ago);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export const local = (date: string) => date.split("-").reverse().join(".");
export const month = (d: string) => months[Number(d.slice(5, 7)) - 1];
export type Entry = {
  id: string;
  merchant: string;
  location: string;
  date: string;
  category: string;
  folder: string;
  unassignedUser?: string;
  note?: string;
  categoryId?:number|null;
  accountId?:number|null;
  folderId?: number;
  items: { name: string; price: number }[];
  account: string;
  project: string;
  receipt: boolean;
  imageId?: string;
  pageIds?: string[];
  receiptTotal?: number;
  bankTotal?: number;
  hasItemLines?: boolean;
  receiptId?: string;
  aiShort?: string;
  aiLong?: string;
  receiptLines?: { name: string; price: number | null }[];
  missingDate?: boolean;
  confidence?: number;
  source?: string;
};
export const total = (e: Entry) =>
  e.bankTotal ?? e.items.reduce((s, i) => s + i.price, 0);
export const sum = (l: Entry[]) => l.reduce((s, e) => s + total(e), 0);
export function stats(l: Entry[]) {
  return { spent: sum(l) };
}
function entry(
  merchant: string,
  location: string,
  ago: number,
  c: number,
  f: number,
  ...lines: [string, number][]
): Entry {
  return {
    id: merchant + ago,
    merchant,
    location,
    date: day(ago),
    category: categories[c],
    folder: folders[f],
    account: accounts[f],
    project: c === 1 ? "Bakgården" : "",
    receipt: ![7, 10, 5].includes(c),
    items: lines.map(([name, price]) => ({ name, price })),
  };
}
export const seed = [
  entry(
    "KIWI",
    "Oslo",
    0,
    0,
    0,
    ["Brød", 4290],
    ["Kyllingfilet", 22990],
    ["Grønnsaker", 11470],
  ),
  entry(
    "Plantasjen",
    "Sandvika",
    0,
    1,
    1,
    ["Hortensia", 49900],
    ["Plantejord", 15000],
  ),
  entry(
    "IKEA",
    "Slependen",
    1,
    2,
    0,
    ["Gulvlampe", 79900],
    ["Gardiner", 45000],
  ),
  entry("Circle K", "Geilo", 2, 3, 2, ["Bensin", 85240]),
  entry("REMA 1000", "Oslo", 3, 0, 0, ["Kyllingfilet", 14990], ["Ris", 3990]),
  entry("Tibber", "Geilo", 5, 5, 2, ["Strøm", 141250]),
  entry("Biltema", "Sandvika", 7, 8, 1, ["Maling", 15447], ["M2-bolter", 3990]),
  entry("Akademika", "Oslo", 8, 9, 0, ["Lærebok", 13500]),
  entry("Proton AG", "Nett", 9, 10, 0, ["E-post", 1100]),
  entry("Hageland", "Geilo", 32, 1, 2, ["Roser", 34900], ["Spade", 19900]),
  entry(
    "ICA Kvantum",
    "Strömstad",
    38,
    0,
    1,
    ["Citrus Fruits Zero", 2630],
    ["Pant", 200],
    ["Gresk yoghurt 10 %", 3620],
    ["Gresk yoghurt", 2735],
    ["ICA papirpose 30 l", 390],
    ["Nachochips", 1220],
    ["Salatbar", 7233],
    ["Pink Lady-eple", 2771],
  ),
  entry("Plantasjen", "Geilo", 62, 1, 2, ["Blomster", 45000]),
  entry("Jernia", "Oslo", 71, 6, 0, ["Verktøy", 72900]),
];
export const sample = (folder: string) => ({
  ...entry(
    "Hageland",
    "Bygdøy, Oslo",
    0,
    1,
    0,
    ["Rosebusk", 24900],
    ["Lavendel", 12990],
    ["Hagejord", 8990],
  ),
  folder,
  id: String(Date.now()),
  receipt: false,
  confidence: 95,
  source: "Eksempel",
});
export const pending = [
  "Jem & Fix",
  "ICA Kvantum",
  "Biltema",
  "Hageland",
  "Bauhaus",
  "Clas Ohlson",
  "Jernia",
  "REMA 1000",
  "KIWI",
].map((n, i) => ({
  ...entry(
    n,
    ["Svinesund", "Strömstad", "Sandvika"][i % 3],
    i + 1,
    [6, 0, 8, 1, 6, 8, 8, 0, 0][i],
    i % 3,
    [
      "Varekjøp",
      [88760, 20799, 19437, 45500, 62500, 21500, 8900, 12590, 76200][i],
    ],
  ),
  id: "k" + i,
  receipt: false,
  confidence: [75, 95, 95, 82, 35, 90, 87, 92, 74][i],
  source: i % 2 ? "Lokal OCR" : "Ollama",
}));
