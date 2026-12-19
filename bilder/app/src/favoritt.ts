// Hold styr på siste trykk separat for hvert bilde. Bare én skriving om gangen per id.
export function favorittKo(lagre: (id: string, verdi: boolean) => Promise<void>,
  vis: (id: string, verdi: boolean) => void, feil: (e: unknown) => void) {
  const aktiv = new Map<string, { onsket: boolean }>();
  return async (id: string, bekreftet: boolean) => {
    const jobb = aktiv.get(id);
    if (jobb) {
      jobb.onsket = !jobb.onsket;
      vis(id, jobb.onsket);
      return;
    }
    const ny = { onsket: !bekreftet };
    aktiv.set(id, ny);
    vis(id, ny.onsket);
    try {
      while (ny.onsket !== bekreftet) {
        const verdi = ny.onsket;
        await lagre(id, verdi);
        bekreftet = verdi;
      }
    } catch (e) {
      vis(id, bekreftet);
      feil(e);
    } finally { aktiv.delete(id); }
  };
}
