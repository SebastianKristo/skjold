/** Hvordan en spilleliste kan sorteres. «Egen rekkefølge» er slik lista er lagret. */
export type SortKey = 'custom' | 'recent' | 'title' | 'artist' | 'album' | 'duration';
export const SORTS = [
  { key: 'custom', icon: 'list', text: 'Egen rekkefølge', short: 'Egen rekkefølge' },
  { key: 'recent', icon: 'history', text: 'Sist lagt til', short: 'Sist lagt til' },
  { key: 'title', icon: 'lyrics', text: 'Tittel (A–Å)', short: 'Tittel' },
  { key: 'artist', icon: 'person', text: 'Artist (A–Å)', short: 'Artist' },
  { key: 'album', icon: 'disc', text: 'Album (A–Å)', short: 'Album' },
  { key: 'duration', icon: 'waves', text: 'Lengde (lengst først)', short: 'Lengde' },
] as const;

export function sorteringsvalg(valgt: SortKey, ios: boolean) {
  return SORTS.map(x => ({
    key: x.key, text: x.text, active: x.key === valgt,
    icon: ios ? x.icon : x.key === valgt ? 'check' as const : undefined,
  }));
}
