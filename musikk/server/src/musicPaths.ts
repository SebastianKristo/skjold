import type { DatabaseSync } from 'node:sqlite';
import { HttpError, type AlbumWithTracks } from './types.js';

export function slug(name: string): string {
  const clean = name.normalize('NFC').toLowerCase().replaceAll('å', 'aa').replaceAll('æ', 'ae').replaceAll('ø', 'o')
    .normalize('NFKD').replace(/\p{M}/gu, '').replace(/['’]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  return Array.from(clean).slice(0, 80).join('').replace(/-$/, '') || 'uten-navn';
}

// Adresser er stabile også etter omstart og navneendringer. Tilgang sjekkes fortsatt av lib(req).
export function musicPaths(sql: DatabaseSync) {
  sql.exec(`CREATE TABLE IF NOT EXISTS music_paths (
    path TEXT PRIMARY KEY, parent TEXT NOT NULL, media_id TEXT NOT NULL, UNIQUE(parent, media_id)
  )`);
  const read = sql.prepare('SELECT media_id FROM music_paths WHERE path=?');
  const existing = sql.prepare('SELECT path FROM music_paths WHERE parent=? AND media_id=?');
  const insert = sql.prepare('INSERT OR IGNORE INTO music_paths(path,parent,media_id) VALUES(?,?,?)');
  function reserve(parent: string, name: string, id: string) {
    const saved = existing.get(parent, id);
    if (saved) return String(saved.path);
    const base = parent + '/' + slug(name);
    for (let i = 1; ; i++) {
      const path = i === 1 ? base : base + '-' + i;
      if (insert.run(path, parent, id).changes) return path;
      const concurrent = existing.get(parent, id);
      if (concurrent) return String(concurrent.path);
    }
  }
  function artist(name: string, id: string) {
    return reserve('/artist', name, id);
  }
  function album(a: AlbumWithTracks) {
    const artistId = a.artistId ?? a.tracks.find(t => t.artistId && t.artist === a.artist)?.artistId;
    // Én transaksjon per album, også når et nytt album har mange spor.
    sql.exec('SAVEPOINT album_paths');
    try {
      const owner = artistId ? artist(a.artist, artistId) : '/artist/' + slug(a.artist);
      const webPath = reserve(owner + '/album', a.title, a.id);
      const tracks = a.tracks.map(t => ({ ...t, webPath: reserve(webPath + '/sang', t.title, t.id) }));
      sql.exec('RELEASE album_paths');
      return { webPath, tracks };
    } catch (error) {
      sql.exec('ROLLBACK TO album_paths; RELEASE album_paths');
      throw error;
    }
  }
  function resolve(artist: string, album?: string) {
    if (![artist, album].every(s => s === undefined || /^[\p{L}\p{N}-]+$/u.test(s))) throw new HttpError(404, 'Ukjent musikkadresse');
    const row = read.get('/artist/' + artist + (album ? '/album/' + album : ''));
    if (!row) throw new HttpError(404, 'Fant ikke musikken i biblioteket');
    return String(row.media_id);
  }
  return { artist, album, resolve };
}
