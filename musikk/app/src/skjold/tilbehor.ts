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

// På eldre Touch kan en avslått effekt være lagret samtidig som bryteren er på.
export function lyser(lys: Pick<Stripe, 'on' | 'modus'>) {
  return lys.on && lys.modus !== 'av';
}

export function byttLys(modus: string, on: boolean): Partial<Stripe> {
  return on && modus === 'av' ? { on, modus: 'rolig' } : { on };
}

// Enheten tar imot de gamle plassnumrene og flytter selv kanalene og aktiv favoritt.
export function flyttFavoritt(liste: Favoritt[], n: number, retning: -1 | 1) {
  const order = liste.map(f => f.n);
  const i = order.indexOf(n), j = i + retning;
  if (i < 0 || j < 0 || j >= order.length || new Set(order).size !== order.length) return null;
  [order[i], order[j]] = [order[j], order[i]];
  return order;
}

export function sammeFavoritter(a: Favoritt[], b: Favoritt[]) {
  return a.length === b.length && a.every((f, i) => f.n === b[i].n && f.title === b[i].title);
}
