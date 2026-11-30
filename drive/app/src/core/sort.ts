import type { Entry, SortKey, SortOrder } from './types';

const collator = typeof Intl !== 'undefined' ? new Intl.Collator('nb', { numeric: true, sensitivity: 'base' }) : null;
const cmpName = (a: string, b: string) => (collator ? collator.compare(a, b) : a.localeCompare(b));

/** Sorterer som i Filer-appen: mapper først, så etter valgt nøkkel. Endrer ikke lista du gir inn. */
export function sortEntries(list: Entry[], key: SortKey, order: SortOrder, foldersFirst = true): Entry[] {
  const dir = order === 'desc' ? -1 : 1;
  return [...list].sort((a, b) => {
    if (foldersFirst && a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    let c = 0;
    if (key === 'mtime') c = a.mtime - b.mtime;
    else if (key === 'size') c = a.size - b.size;
    if (c === 0) c = cmpName(a.name, b.name);
    return c * dir;
  });
}

export const SORT_LABEL: Record<SortKey, string> = { name: 'Navn', mtime: 'Sist endret', size: 'Størrelse' };
