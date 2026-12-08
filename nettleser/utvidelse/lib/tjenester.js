// Skjold-tjenestene i ny fane: samme liste og regler som appvelgeren i serverne (drive/server/src/appvelger.ts).
// Hold dem like. Adressene kommer fra Skjold Cloud (GET /api/nettleser/tjenester).

export const APPER = [
  { id: "musikk", navn: "Musikk", kind: "skjold-musikk" },
  { id: "media", navn: "Media", kind: "skjold-media" },
  { id: "bilder", navn: "Bilder", kind: "skjold-bilder" },
  { id: "drive", navn: "Drive", kind: "skjold-drive" },
  { id: "kontor", navn: "Kontor" },
  { id: "skriv", navn: "Skriv", kind: "skjold-skriv" },
  { id: "notat", navn: "Notat", kind: "skjold-notat" },
  { id: "glimt", navn: "Glimt", kind: "skjold-glimt" },
  { id: "stack", navn: "Stack", kind: "skjold-stack" },
  { id: "backup", navn: "Backup", kind: "skjold-backup" },
  { id: "lab", navn: "Lab", kind: "skjold-lab" },
  { id: "kalender", navn: "Kalender", kind: "skjold-kalender" },
  { id: "cloud", navn: "Cloud" },
  { id: "konto", navn: "Konto" },
];

const trim = (s) => (typeof s === "string" ? s.trim().replace(/\/+$/, "") : "");
const gyldig = (s) => /^https?:\/\/[^\s/?#]+/i.test(s);

/** Den offentlige adressen går foran den første lokale. */
export function adresseFor(servere, kind) {
  const like = servere.filter((s) => s.kind === kind);
  const medRemote = like.find((s) => gyldig(trim(s.urls && s.urls.remote)));
  for (const s of medRemote ? [medRemote, ...like] : like) {
    const r = trim(s.urls && s.urls.remote);
    if (gyldig(r)) return r;
    for (const l of (s.urls && s.urls.local) || []) if (gyldig(trim(l))) return trim(l);
  }
  return null;
}

/** Listen med adresse per tjeneste (null = ikke satt opp, vises nedtonet). */
export function byggTjenester(cloudUrl, servere = []) {
  const cloud = gyldig(trim(cloudUrl)) ? trim(cloudUrl) : null;
  return APPER.map((a) => {
    let url = null;
    if (a.id === "cloud") url = cloud ? cloud + "/konto/?side=cloud" : null;
    else if (a.id === "konto") url = cloud ? cloud + "/konto/" : null;
    else if (a.id === "kontor") { const d = adresseFor(servere, "skjold-drive"); url = d ? d + "/kontor/ny" : null; }
    else url = adresseFor(servere, a.kind);
    return { id: a.id, navn: a.navn, url };
  });
}
