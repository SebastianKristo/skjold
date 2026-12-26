import { it, expect, vi } from 'vitest';
import { migrate, openDatabase, splitSql } from '../src/db.js';
import { MIGRATIONS } from '../src/migrations.js';
import { makeApp, setupAdmin } from './helpers.js';
import { join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { Vent } from '../src/videoanalyse.js';

it('oppgraderer fra 21 og beholder personer og album', async () => {
  const db = await openDatabase('');
  try {
    await db.query('CREATE TABLE schema_migrations(version int PRIMARY KEY)');
    for (const m of MIGRATIONS.filter((m) => m.version <= 21)) {
      for (const s of splitSql(m.sql)) await db.query(s);
      await db.query('INSERT INTO schema_migrations(version) VALUES($1)', [m.version]);
    }
    const [u] = await db.query("INSERT INTO users(email) VALUES('test@eksempel.no') RETURNING id");
    for (const t of ['people', 'albums']) await db.query('INSERT INTO ' + t + '(owner_id,name) VALUES($1,$2)', [u!.id, t]);
    await migrate(db);
    expect(await migrate(db)).toBe(0);
    for (const t of ['people', 'albums']) expect(await db.query('SELECT name FROM ' + t)).toEqual([{ name: t }]);
  } finally {
    await db.close();
  }
}, 90000);

it('gjenopptar etter avbrudd, venter uten ML, pauser og sletter analysen', async () => {
  const t = await makeApp({ mlUrl: 'http://127.0.0.1:1' });
  const { sql, jobs, ml } = t.ctx;
  try {
    const id = (await setupAdmin(t)).user.id;
    const path = join(t.dir, 'test.webp');
    await writeFile(path, 'test');
    const [a] = await sql.query(
      `INSERT INTO assets(owner_id,type,original_path,original_name,checksum)
      VALUES($1,'image',$2,'test.webp','test') RETURNING id`,
      [id, path],
    );
    await sql.query("INSERT INTO asset_files(asset_id,kind,path) VALUES($1,'preview',$2)", [a!.id, path]);
    await jobs.enqueue('clip', a!.id);
    expect(await jobs.claim()).toBeDefined();
    const spy = vi.spyOn(ml, 'clipImage').mockRejectedValue(new Vent());
    jobs.start();
    await vi.waitFor(
      async () =>
        expect(
          (await sql.query("SELECT status,attempts FROM jobs WHERE type='clip' AND error='Venter på lokal analyse'"))[0],
        ).toMatchObject({ status: 'pending', attempts: 1 }),
      { timeout: 10000 },
    );
    await jobs.stop();
    expect(spy).toHaveBeenCalled();
    await t.api('POST', '/api/analyse', { pause: true });
    await sql.query('UPDATE jobs SET run_after=now()');
    expect(await jobs.claim()).toBeUndefined();
    await t.api('POST', '/api/analyse', { pause: false });
    spy.mockResolvedValue([1, 0, 0]);
    await jobs.drain();
    expect(await sql.query('SELECT asset_id FROM clip_embeddings')).toHaveLength(1);
    expect((await t.api('POST', '/api/analyse', { handling: 'slett' })).status).toBe(200);
    expect(await sql.query('SELECT asset_id FROM clip_embeddings')).toHaveLength(0);
    expect(await sql.query('SELECT id FROM assets')).toHaveLength(1);
  } finally {
    await t.stop();
  }
}, 90000);

it('leser også det som lå i biblioteket fra før når en type slås på', async () => {
  const t = await makeApp({ mlUrl: 'http://127.0.0.1:1' });
  const { sql } = t.ctx;
  try {
    const id = (await setupAdmin(t)).user.id;
    for (const [type, navn] of [['video', 'gammel.mp4'], ['image', 'gammel.jpg'], ['video', 'lest.mp4']])
      await sql.query(
        `INSERT INTO assets(owner_id,type,original_path,original_name,checksum) VALUES($1,$2,$3,$3,$3)`,
        [id, type, navn],
      );
    await sql.query(`INSERT INTO asset_job_status(asset_id,tale_at) SELECT id,now() FROM assets WHERE original_name='lest.mp4'
      ON CONFLICT(asset_id) DO UPDATE SET tale_at=now()`);
    const kø = () =>
      sql.query(`SELECT j.type,a.original_name navn FROM jobs j JOIN assets a ON a.id=j.asset_id ORDER BY 1,2`);
    await t.api('POST', '/api/analyse', { tale: true });
    expect(await kø()).toEqual([{ type: 'tale', navn: 'gammel.mp4' }]);
    await sql.query('DELETE FROM jobs');
    await t.api('POST', '/api/analyse', { tale: true });
    expect(await kø()).toEqual([]);
    await t.api('POST', '/api/analyse', { tekst: false });
    await t.api('POST', '/api/analyse', { tekst: true });
    expect((await kø()).map((k) => k.type + ' ' + k.navn)).toEqual(['ocr gammel.jpg', 'scener gammel.mp4', 'scener lest.mp4']);
  } finally {
    await t.stop();
  }
}, 60000);
