import { it, expect, vi } from 'vitest';
import sharp from 'sharp';
import { join } from 'node:path';
import { stat } from 'node:fs/promises';
import { makeApp, setupAdmin } from './helpers.js';

// Isolert måling av kø, fargelesing og pgvector uten vekter eller nettverk.
it.runIf(process.env.BILDER_MAAL === '1')(
  '1000 syntetiske bilder med simulerte modeller',
  async () => {
    const t = await makeApp({ mlUrl: 'http://127.0.0.1:1' });
    const { ml, jobs, sql } = t.ctx;
    try {
      const id = (await setupAdmin(t)).user.id;
      vi.spyOn(ml, 'faces').mockResolvedValue([]);
      vi.spyOn(ml, 'clipImage').mockResolvedValue(Array(512).fill(0.1));
      vi.spyOn(ml, 'objects').mockResolvedValue([{ box: [0, 0, 1, 1], label: 'bil', label_en: 'car', score: 0.9 }]);
      let bytes = 0;
      for (let i = 0; i < 1000; i++) {
        const path = join(t.dir, i + '.webp');
        await sharp({ create: { width: 320, height: 240, channels: 3, background: { r: i % 256, g: i % 127, b: 120 } } })
          .webp()
          .toFile(path);
        bytes += (await stat(path)).size;
        const [a] = await sql.query(
          `INSERT INTO assets(owner_id,type,original_path,original_name,checksum)
        VALUES($1,'image',$2,'test.webp',$3) RETURNING id`,
          [id, path, String(i)],
        );
        await sql.query("INSERT INTO asset_files(asset_id,kind,path) VALUES($1,'preview',$2)", [a!.id, path]);
      }
      const disk = async () =>
        Number((await sql.query('SELECT sum(pg_total_relation_size(relid)) AS n FROM pg_stat_user_tables'))[0]!.n);
      const foer = await disk();
      const start = performance.now();
      await t.api('POST', '/api/analyse', { handling: 'igjen' });
      await jobs.drain();
      expect((await sql.query('SELECT count(*)::int n FROM clip_embeddings'))[0]!.n).toBe(1000);
      console.log({
        ms: performance.now() - start,
        bytes,
        dbBytes: (await disk()) - foer,
        maxRSS: process.resourceUsage().maxRSS,
      });
    } finally {
      await t.stop();
    }
  },
  600000,
);
