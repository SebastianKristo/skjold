// Sangtekster telefonen har hentet selv, lagret så hver sang bare slås opp én gang. Ligger i appens mellomlager.
import { Platform } from 'react-native';
import type { Lyrics } from './types';
import { ferskTekst, type TekstPost } from './ordtekst';

type FS = typeof import('expo-file-system');
const fs: FS | null = Platform.OS === 'ios' || Platform.OS === 'android' ? (require('expo-file-system') as FS) : null;
const MAKS = 800;
const mappe = () => new fs!.Directory(fs!.Paths.cache, 'sangtekst');
const fil = (id: string) => new fs!.File(mappe(), id.replace(/[^\w-]/g, '_').slice(0, 120) + '.json');

export function lesTekst(id: string): Lyrics | null {
  if (!fs) return null;
  try {
    const f = fil(id);
    if (!f.exists) return null;
    const post = JSON.parse(f.textSync()) as TekstPost;
    return post.id === id && ferskTekst(post, Date.now()) ? post.lyrics : null;
  } catch { return null; }
}

export function skrivTekst(id: string, lyrics: Lyrics) {
  if (!fs) return;
  try {
    const m = mappe();
    if (!m.exists) m.create({ intermediates: true });
    // Enkel grense: blir det for mange, begynner lageret på nytt.
    else if (Math.random() < 0.02 && m.list().length > MAKS) { m.delete(); m.create({ intermediates: true }); }
    fil(id).write(JSON.stringify({ id, at: Date.now(), lyrics } satisfies TekstPost));
  } catch { /* full disk: teksten hentes på nytt neste gang */ }
}
