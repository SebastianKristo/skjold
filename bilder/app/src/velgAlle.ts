// Les et begrenset antall måneder samtidig. Ikke endre utvalget før hele listen er klar.
export async function hentUtvalg<T extends { id: string }>(
  grupper: { key: string; assets?: T[] }[], last: (key: string) => Promise<T[]>, gyldig: () => boolean,
): Promise<T[]> {
  const resultat: T[][] = [];
  let neste = 0;
  let stopp = false;
  async function les() {
    while (!stopp && neste < grupper.length && gyldig()) {
      const i = neste++;
      const gruppe = grupper[i];
      try {
        resultat[i] = gruppe.assets ?? await last(gruppe.key);
      } catch (feil) {
        stopp = true;
        throw feil;
      }
    }
  }
  await Promise.all([les(), les(), les()]);
  return gyldig() ? resultat.flat() : [];
}
