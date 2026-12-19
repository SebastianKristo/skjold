import { copyFile, mkdir, readFile, symlink, unlink, writeFile } from 'node:fs/promises';
import { join, relative, dirname } from 'node:path';
import { expect, it } from 'vitest';
import { makeApp, makeImage, setupAdmin } from './helpers.js';
import { sha1File } from '../src/assets.js';
import { kontrollerKopi } from '../src/kopikontroll.js';
import { readMetadata } from '../src/media/exif.js';
import { sjekkKopier } from '../src/varsler.js';

it('avviser avkortet fil og kontrollerer gjenopprettet kopi med EXIF og lenket video', async () => {
  const t = await makeApp();
  try {
    await setupAdmin(t);
    const sql = t.ctx.sql;
    const fil = await makeImage(t.dir, 'test.jpg', {
      date: '2022:03:04 12:00:00', gps: { lat: 60, lon: 10 }, model: 'Testkamera',
    });
    const data = await readFile(fil);
    const checksum = await sha1File(fil);
    expect((await t.upload(data.subarray(0, -20), 'test.jpg', { checksum })).status).toBe(422);
    expect(await sql.query('SELECT id FROM assets')).toHaveLength(0);
    const bilde = await t.upload(data, 'test.jpg', { checksum });
    expect(bilde.status).toBe(200);
    expect((await t.upload(data, 'test.jpg', { checksum })).json.id).toBe(bilde.json.id);
    const [rad] = await sql.query('SELECT original_path FROM assets WHERE id=$1', [bilde.json.id]);
    const rot = join(t.dir, 'kopi');
    const kopi = join(rot, 'bilder', relative(t.ctx.storage.root, rad.original_path));
    await mkdir(dirname(kopi), { recursive: true });
    await copyFile(rad.original_path, kopi);
    const video = Buffer.from('syntetisk videoinnhold');
    const v = await t.upload(video, 'test.mov');
    expect(v.status).toBe(200);
    await sql.query("UPDATE assets SET source='immich', original_path='/immich/mappe/test.mov' WHERE id=$1", [v.json.id]);
    const sjekk = () => kontrollerKopi(sql, rot, t.ctx.storage.root);
    expect(await sjekk()).toMatchObject({ kontrollert: 2, bekreftet: 1, mangler: 1 });
    const mov = join(rot, 'immich/mappe/test.mov');
    await mkdir(dirname(mov), { recursive: true });
    await writeFile(mov, video);
    expect((await sjekk()).bekreftet).toBe(2);
    const tilbake = join(t.dir, 'gjenopprettet.jpg');
    await copyFile(kopi, tilbake);
    expect(await sha1File(tilbake)).toBe(checksum);
    expect(await readMetadata(tilbake)).toMatchObject({
      local_taken_at: '2022-03-04 12:00:00', lat: 60, lon: 10, camera_model: 'Testkamera',
    });
    await writeFile(mov, Buffer.alloc(video.length));
    expect((await sjekk()).avvik).toBe(1);
    await unlink(kopi);
    await symlink(rad.original_path, kopi);
    expect((await sjekk()).avvik).toBe(2);
    await sql.query("UPDATE assets SET is_offline=true, original_path='/annen/test.mov' WHERE id=$1", [v.json.id]);
    expect((await sjekk()).ukjentSti).toBe(1);
    const varsler: string[] = [];
    const send = async (v: { nokkel?: string }) => { varsler.push(v.nokkel!); return true; };
    await sjekkKopier(t.ctx, send, 0);
    expect(varsler).toEqual(['originaler-utilgjengelige', 'databasekopi-gammel']);
    await sql.query('UPDATE assets SET is_trashed=true WHERE id=$1', [v.json.id]);
    await sjekkKopier(t.ctx, send, Date.now());
    await sjekkKopier(t.ctx, send, null);
    expect(varsler).toHaveLength(2);
  } finally { await t.stop(); }
});
