// Behold rekkefølgen i kilden og hopp over gjentakelser i begge listene.
export function mangler<T extends { id: string }>(fra: T[], til: T[]) {
  const sett = new Set(til.map(t => t.id));
  return fra.filter(t => {
    if (sett.has(t.id)) return false;
    sett.add(t.id);
    return true;
  });
}

export function flyttListe(ids: string[], id: string, plass: number) {
  const ny = ids.filter(x => x !== id);
  ny.splice(Math.max(0, plass), 0, id);
  return ny;
}
