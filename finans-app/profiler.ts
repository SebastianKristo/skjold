// Eksempelprofilene i den lokale delen av appen. Den første er brukerens egen.
export const people = ["Ola", "Nora", "Emil"];

type Lagret = {
  user: string;
  shared?: { name: string; members: string[] }[];
  entries?: { unassignedUser?: string }[];
  queue?: { unassignedUser?: string }[];
  [felt: string]: unknown;
};
// Feltene som er lagret per profil.
const perProfil = ["defaults", "personal", "hiddenHomes", "receiptTopics", "themes"];

// Den første profilen har hatt et annet navn. Et ukjent navn i lagrede data er derfor den,
// og flyttes til navnet den har nå. Uten dette mister brukeren innstillingene sine.
export function oppdaterProfiler<T extends Lagret>(data: T): T {
  const navn = (n: string) => (people.includes(n) ? n : people[0]);
  const rad = <R extends { unassignedUser?: string }>(r: R): R =>
    r.unassignedUser ? { ...r, unassignedUser: navn(r.unassignedUser) } : r;
  const ny: Record<string, unknown> = { ...data, user: navn(data.user) };
  for (const felt of perProfil) {
    const kart = data[felt] as Record<string, unknown> | undefined;
    if (!kart) continue;
    // Verdier som alt ligger under et kjent navn, går foran.
    ny[felt] = {
      ...Object.fromEntries(Object.entries(kart).map(([n, v]) => [navn(n), v])),
      ...Object.fromEntries(Object.entries(kart).filter(([n]) => people.includes(n))),
    };
  }
  if (data.shared) ny.shared = data.shared.map((h) => ({ ...h, members: [...new Set(h.members.map(navn))] }));
  if (data.entries) ny.entries = data.entries.map(rad);
  if (data.queue) ny.queue = data.queue.map(rad);
  return ny as T;
}
