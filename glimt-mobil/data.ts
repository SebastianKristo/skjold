export const packages = [
  {
    name: "Fjellsport",
    carrier: "Posten",
    id: "70702235182",
    eta: "I dag, 16–18",
    detail:
      "Pakken er på vei hjem til deg i Oslo. Budet dro fra Alnabru kl. 12.40.",
    events: [
      "12.40   Lastet på bil, Alnabru",
      "08.15   Sortert i Oslo",
      "I går   Sendt fra Sandefjord",
    ],
  },
  {
    name: "ARK Bokhandel",
    carrier: "Helthjem",
    id: "38810394217",
    eta: "I morgen, 05–07",
    detail: "Bøkene leveres på dørmatten i morgen tidlig.",
    events: ["10.12   På vei til Oslo", "I går   Hentet på lageret i Vestby"],
  },
  {
    name: "Kaffebrenneriet",
    carrier: "PostNord",
    id: "60221467295",
    eta: "Klar til henting",
    detail:
      "Hent pakken hos Joker Grünerløkka innen fredag. Hentekoden er 42 17.",
    events: [
      "09.10   Klar til henting",
      "07.30   Ankom terminalen i Oslo",
      "I går   Registrert i Drammen",
    ],
  },
];
export const totals = [3, 5, 2, 6, 4, 7];
export const prompts = [
  "Hvor er pakkene mine?",
  "Hva kommer i dag?",
  "Hvor kan jeg hente pakken?",
  "Hvor mange pakker har jeg fått i år?",
];
export function answer(q: string) {
  const s = q.toLowerCase();
  if (/statistikk|graf|mange|oversikt|historikk|år|måned/.test(s))
    return {
      title: "27 pakker på seks måneder",
      body: "Juni var den travleste måneden med sju leveringer. Det er tre flere enn i mai.",
      chart: true,
      rows: [],
    };
  let rows = packages.filter((p) =>
    [p.name, p.id, p.carrier].some((k) => s.includes(k.toLowerCase())),
  );
  if (!rows.length)
    rows = /hent|kode/.test(s)
      ? [packages[2]]
      : /morgen/.test(s)
        ? [packages[1]]
        : /i dag|neste/.test(s)
          ? [packages[0]]
          : packages;
  return rows.length === 1
    ? { title: rows[0].eta, body: rows[0].detail, rows, chart: false }
    : {
        title: "To på vei, én klar til henting",
        body: "Fjellsport leveres i ettermiddag. Kaffepakken kan du hente allerede nå.",
        rows,
        chart: false,
      };
}
