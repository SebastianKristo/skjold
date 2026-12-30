type Sang = { title: string; artist: string };
export const sangnøkkel = (t: Sang) => (t.title ?? '').toLowerCase() + '|' + (t.artist ?? '').toLowerCase();

export function fyllRuter<T extends Sang & { id: string }>(spor: T[], reserve: T[], skjult: ReadonlySet<string>) {
  const id = new Set<string>();
  const navn = new Set<string>();
  const ny = (t: T) => {
    const key = sangnøkkel(t);
    if (id.has(t.id) || navn.has(key)) return false;
    id.add(t.id);
    navn.add(key);
    return true;
  };
  const ruter = spor.filter(ny);
  if (!skjult.size) return ruter;
  const andre = reserve.filter(ny);
  // Spill av valgene i rekkefølge. Også en erstatning kan bli skjult senere.
  let neste = 0;
  const borte = new Set<string>();
  for (const key of skjult) {
    borte.add(key);
    const i = ruter.findIndex(t => sangnøkkel(t) === key);
    if (i < 0) continue;
    while (neste < andre.length && borte.has(sangnøkkel(andre[neste]))) neste++;
    if (neste < andre.length) ruter[i] = andre[neste++];
    else {
      const siste = ruter.pop()!;
      if (i < ruter.length) ruter[i] = siste;
    }
  }
  return ruter;
}
