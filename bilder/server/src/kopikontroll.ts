import { realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { sha1File } from './assets.js';
import type { Sql } from './db.js';

interface Rad { id: string; original_path: string; checksum: string; file_size: string }
function innenfor(rot: string, fil: string) {
  const sti = relative(rot, fil);
  return sti && sti !== '..' && !sti.startsWith('../') && !isAbsolute(sti);
}

/** Les bare fra den separate kopien. En ukjent montering må aldri gi treff på originalen. */
export async function kontrollerKopi(sql: Pick<Sql, 'query'>, mappe: string, opplasting = '/data/upload') {
  const rot = await realpath(mappe);
  const kilder = [
    [resolve(opplasting), 'bilder'], ['/immich', 'immich'], ['/bibliotek', 'eksternt'], ['/external', 'external'],
  ].sort(([a], [b]) => b.length - a.length);
  const resultat = { kontrollert: 0, bekreftet: 0, mangler: 0, avvik: 0, ukjentSti: 0 };
  let etter: string | null = null;
  for (;;) {
    const rader: Rad[] = await sql.query<Rad>(
      `SELECT id, original_path, checksum, file_size FROM assets
       ${etter ? 'WHERE id > $1::uuid' : ''} ORDER BY id LIMIT 500`, etter ? [etter] : []);
    if (!rader.length) break;
    for (const rad of rader) {
      resultat.kontrollert++;
      const fil = rad.original_path;
      const kilde = kilder.find(([fra]) => isAbsolute(fil) && innenfor(fra, fil));
      if (!kilde) { resultat.ukjentSti++; continue; }
      const [fra, navn] = kilde;
      const kopi = join(rot, navn, relative(fra, fil));
      try {
        // Avvis også lenker i overordnede mapper.
        if (await realpath(kopi) !== kopi) { resultat.avvik++; continue; }
        const info = await stat(kopi);
        if (!info.isFile() || info.size !== Number(rad.file_size) || await sha1File(kopi) !== rad.checksum) {
          resultat.avvik++;
        } else resultat.bekreftet++;
      } catch {
        resultat.mangler++;
      }
    }
    etter = rader[rader.length - 1].id;
  }
  return resultat;
}
