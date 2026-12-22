import type { Entry, MyShare } from './types';

export type Deling = Entry | MyShare;

export function delingsdato(d: Deling) {
  if (!('file_id' in d)) return d.shared_at ?? d.mtime;
  const t = d.created_at;
  if (!t) return 0;
  return Number(t) || Date.parse(String(t)) || 0;
}

export function deltMed(d: Deling) {
  if ('file_id' in d) return d.kind === 'link' ? 'Lenke' : d.user_name || 'En annen';
  return d.owner?.name || d.owner?.username || 'Ukjent avsender';
}

export function finnDelinger(data: Deling[], søk: string, nyeste: boolean) {
  const tekst = søk.trim().toLocaleLowerCase('nb');
  return data.filter(d => [d.name, deltMed(d)].some(s => s.toLocaleLowerCase('nb').includes(tekst)))
    .sort((a, b) => (nyeste ? -1 : 1) * (delingsdato(a) - delingsdato(b)));
}
