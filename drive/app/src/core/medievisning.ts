import { kindOf } from './filetype';
import { parentPath } from './paths';
import type { Entry } from './types';

export function erMedium(fil: Entry) {
  const type = kindOf(fil);
  return type === 'image' || type === 'video';
}

// Enkeltfiler delt med deg gir ikke i seg selv tilgang til resten av mappen.
export function egenMappe(fil: Entry) {
  return !fil.owner && !fil.encrypted && !fil.locked && !fil.id.startsWith('disk:')
    && !fil.trashed_at && (!fil.role || fil.role === 'owner');
}

export function filmstripe(fil: Entry, liste: Entry[]) {
  if (!egenMappe(fil)) return [fil];
  const mappe = parentPath(fil.path);
  const treff = liste.filter((e) => erMedium(e) && egenMappe(e) && parentPath(e.path) === mappe);
  return treff.some((e) => e.id === fil.id) ? treff : [fil];
}

export function bildedato(tatt: string | null | undefined, endret: number) {
  const dato = tatt ? Date.parse(tatt) : NaN;
  return new Date(Number.isFinite(dato) ? dato : endret);
}
