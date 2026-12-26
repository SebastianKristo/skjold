import { expect, it, vi } from 'vitest';
import { makeApp, setupAdmin } from './helpers.js';
it.runIf(process.env.BILDER_MAAL_STOR)('innholdssøk i stort bibliotek (ekte PostgreSQL)', async () => {
  const t = await makeApp({ mlUrl: 'http://127.0.0.1:1' });
  const n = Number(process.env.BILDER_MAAL_STOR);
  try {
    const { sql, ml, jobs } = t.ctx;
    const id = (await setupAdmin(t)).user.id;
    await sql.query(`INSERT INTO assets(owner_id,type,original_path,original_name,city,country,lat,lon,checksum,taken_at,local_taken_at)
      SELECT $1,CASE WHEN g%12=0 THEN 'video' ELSE 'image' END,'/test','IMG_'||g||'.jpg',(ARRAY['Oslo','Bergen','Molde','Bodø'])[1+g%4],'Norge',60+g%9,10+g%7,'m'||g,
        '2015-01-01'::timestamp+g*interval '50 minutes','2015-01-01'::timestamp+g*interval '50 minutes' FROM generate_series(1,$2::int) g`, [id, n]);
    const [p] = await sql.query("INSERT INTO people(owner_id,name) VALUES($1,'Kari') RETURNING id", [id]);
    await sql.query(`INSERT INTO faces(owner_id,asset_id,person_id,x1,y1,x2,y2) SELECT $1,id,$2,0,0,1,1 FROM assets WHERE random()<.2`, [id, p!.id]);
    await sql.query(`INSERT INTO objects(asset_id,label,label_en,score,x1,y1,x2,y2,color) SELECT id,(ARRAY['bil','hund','person','stol'])[1+(random()*3)::int],'x',.9,0,0,1,1,(ARRAY['svart','rød',NULL])[1+(random()*2)::int] FROM assets, generate_series(1,2)`);
    await sql.query(`INSERT INTO clip_motiv(asset_id,label) SELECT id,(ARRAY['strand','fjell','snø','by'])[1+(random()*3)::int] FROM assets`);
    await sql.query(`INSERT INTO asset_ocr SELECT id,repeat('noen ord fra et bilde ',10),'[]' FROM assets WHERE random()<.3`);
    await sql.query(`INSERT INTO clip_embeddings(asset_id,embedding) SELECT a.id,(SELECT array_agg((random()-.5)*sign(g)) FROM generate_series(1,512) g WHERE a.id IS NOT NULL)::vector FROM assets a`);
    await sql.query(`INSERT INTO jobs(type,asset_id,priority) SELECT 'clip',id,-10 FROM assets`);
    await sql.query('ANALYZE');
    vi.spyOn(ml, 'clipText').mockResolvedValue(Array.from({ length: 512 }, () => Math.random() - .5));
    const ut: Record<string, number> = {};
    for (const q of ['Kari ved en sort bil', 'solnedgang', 'hunden på stranden i fjor sommer', 'Bilder fra Oslo sommeren 2019', 'IMG_4711']) {
      const s = performance.now(); const r = await t.api('POST', '/api/glimt/sok', { q }); ut[q] = Math.round(performance.now() - s); expect(r.status).toBe(200);
    }
    let s = performance.now(); await t.api('GET', '/api/search?q=solnedgang'); ut['vanlig søk'] = Math.round(performance.now() - s);
    s = performance.now(); await t.api('GET', '/api/map/markers'); ut.kart = Math.round(performance.now() - s);
    s = performance.now(); expect(await jobs.claim()).toBeDefined(); ut['hent jobb'] = Math.round(performance.now() - s);
    await sql.query("UPDATE jobs SET status='pending'"); await t.api('POST', '/api/analyse', { pause: true });
    s = performance.now(); expect(await jobs.claim()).toBeUndefined(); ut['hent jobb, alt på pause'] = Math.round(performance.now() - s);
    process.stderr.write(JSON.stringify([n, ut], null, 1) + '\n');
  } finally { await t.stop(); }
}, 300000);
