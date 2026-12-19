import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite/vector';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { sha1File } from '../src/assets.js';
import { kontrollerKopi } from '../src/kopikontroll.js';
import { MIGRATIONS } from '../src/migrations.js';

it('leser album, eier, favoritt og originaler etter gjenoppretting i en ny database', async () => {
  const rot = await mkdtemp(join(tmpdir(), 'bilder-kopi-'));
  try {
    await mkdir(join(rot, 'eksternt'));
    const fil = join(rot, 'eksternt', 'original.jpg');
    await writeFile(fil, 'test');
    const sum = await sha1File(fil);
    const db = await PGlite.create({ extensions: { vector } });
    let kopi: Blob;
    try {
      for (const m of MIGRATIONS) await db.exec(m.sql);
      await db.exec(`
        INSERT INTO users (email) VALUES ('test@eksempel.no');
        INSERT INTO albums (owner_id, name) SELECT id, 'Tur' FROM users;
        INSERT INTO assets (owner_id, type, original_path, original_name, checksum, file_size, is_favorite)
          SELECT id, 'image', '/bibliotek/original.jpg', 'original.jpg', '${sum}', 4, true FROM users;
        INSERT INTO album_assets (album_id, asset_id) SELECT albums.id, assets.id FROM albums CROSS JOIN assets;
      `);
      kopi = await db.dumpDataDir();
    } finally { await db.close(); }
    const ny = await PGlite.create({ extensions: { vector }, loadDataDir: kopi });
    try {
      const r = await ny.query(`SELECT a.name, b.is_favorite FROM albums a JOIN album_assets l ON l.album_id=a.id
        JOIN assets b ON b.id=l.asset_id AND b.owner_id=a.owner_id`);
      expect(r.rows).toEqual([{ name: 'Tur', is_favorite: true }]);
      const resultat = await kontrollerKopi({
        query: async <T>(tekst: string, verdier?: unknown[]) => (await ny.query<T>(tekst, verdier)).rows,
      }, rot);
      expect(resultat).toMatchObject({ kontrollert: 1, bekreftet: 1 });
    } finally { await ny.close(); }
  } finally { await rm(rot, { recursive: true, force: true }); }
});
