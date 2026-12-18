export const effekter = {
  rolig: 'Pust', fast: 'Fast farge', regnbue: 'Regnbue', fargeskift: 'Fargeskift',
  bolge: 'Bølge', komet: 'Komet', gnister: 'Gnister', av: 'Av',
};
export type Stripe = { aktiv: boolean; on: boolean; modus: string; fart: number; lysstyrke: number; farge: string; snu: boolean; hjul_snu: boolean };
export type Favoritt = { n: number; title: string };

export function favoritter(data: unknown): Favoritt[] {
  const liste = (data as { items?: unknown })?.items;
  if (!Array.isArray(liste)) return [];
  return liste.filter(x => Number.isInteger(x?.n) && x.n > 0 && x.n <= 50 && typeof x.title === 'string')
    .map(({ n, title }) => ({ n, title: title.trim() || 'Kanal ' + n }));
}

export function stripeFarge(tekst: string) {
  const verdi = tekst.trim().replace(/^#/, '');
  return /^[0-9a-f]{6}$/i.test(verdi) ? '#' + verdi.toUpperCase() : null;
}
