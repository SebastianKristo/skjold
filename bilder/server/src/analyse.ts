import { lokal } from './analyseLokal.js';
import { getSetting, setSetting, type Ctx } from './context.js';
import { VISIBLE } from './assets.js';
import { ocrAktiv } from './ocr.js';
import type { Sql } from './db.js';
import { HttpError } from './http.js';

export const grupper = ['motiv', 'ansikter', 'tekst', 'tale'] as const;
export type Valg = Record<(typeof grupper)[number] | 'pause', boolean>;
export const analysejobber = ['clip', 'objects', 'faces', 'ocr', 'scener', 'tale'];
export async function valg(ctx: Ctx, id: string) {
  const [server, egne] = await Promise.all([
    getSetting<boolean>(ctx.sql, 'analyse.server'),
    getSetting<Valg>(ctx.sql, 'analyse.' + id),
  ]);
  let taleKlar = false;
  if (process.env.BILDER_TALE_URL) {
    try {
      lokal(process.env.BILDER_TALE_URL);
      taleKlar = true;
    } catch {
      /* Ingen ekstern reserve. */
    }
  }
  const pa = server ?? ctx.ml.enabled;
  const egneValg: Valg = egne ?? { motiv: true, ansikter: true, tekst: true, tale: false, pause: false };
  const enabled = pa && ctx.ml.enabled;
  return {
    ...egneValg,
    server: pa,
    enabled,
    egneValg,
    motiv: enabled && egneValg.motiv,
    ansikter: enabled && egneValg.ansikter,
    tekst: (server ?? true) && ocrAktiv && egneValg.tekst,
    tale: enabled && egneValg.tale && taleKlar,
  };
}

export const eget = `a.owner_id=$1 AND ${VISIBLE} AND NOT a.is_archived AND NOT EXISTS (
  SELECT 1 FROM faces skjult JOIN people p ON p.id=skjult.person_id
  WHERE skjult.asset_id=a.id AND (p.is_hidden OR p.folder_id IS NOT NULL OR p.owner_id<>a.owner_id))`;

export async function status(ctx: Ctx, id: string) {
  const v = await valg(ctx, id);
  const krav =
    [
      v.motiv && 's.objects_at IS NOT NULL AND s.clip_at IS NOT NULL',
      v.ansikter && 's.faces_at IS NOT NULL',
      v.tekst && "(a.type='video' OR s.ocr_at IS NOT NULL)",
      (v.motiv || v.ansikter || v.tekst) && "(a.type='image' OR s.scener_at IS NOT NULL)",
      v.tale && "(a.type='image' OR s.tale_at IS NOT NULL)",
    ]
      .filter(Boolean)
      .join(' AND ') || 'false';
  const [r] = await ctx.sql.query(
    `SELECT count(*)::int total, count(*) FILTER (WHERE ${krav})::int indexed
    FROM assets a LEFT JOIN asset_job_status s ON s.asset_id=a.id WHERE ${eget}`,
    [id],
  );
  return { enabled: v.enabled, indexed: r!.indexed, total: r!.total, missing: grupper.filter((k) => !v[k]) };
}

export async function styr(ctx: Ctx, id: string, body: Partial<Valg> & { handling?: string }) {
  const v = await valg(ctx, id);
  const egne = { ...v.egneValg };
  for (const key of [...grupper, 'pause'] as const) if (typeof body[key] === 'boolean') egne[key] = body[key];
  await ctx.sql.tx(async (sql) => {
    if (body.handling === 'slett' || body.handling === 'igjen') {
      const akt = await sql.query(
        `SELECT j.id,j.status FROM jobs j JOIN assets a ON j.asset_id=a.id
        WHERE a.owner_id=$1 AND j.type=ANY($2::text[]) FOR UPDATE OF j`,
        [id, analysejobber],
      );
      if (akt.some((j) => j.status === 'running'))
        throw new HttpError(409, 'Sett på pause og vent til aktiv analyse er ferdig.');
      await sql.query('DELETE FROM jobs WHERE id=ANY($1::bigint[])', [akt.map((j) => j.id)]);
      if (body.handling === 'slett') {
        for (const k of grupper) egne[k] = false;
        await slett(sql, id);
      } else {
        egne.pause = false;
        await sql.query(
          `UPDATE asset_job_status SET
          clip_at=CASE WHEN $2 THEN NULL ELSE clip_at END, objects_at=CASE WHEN $2 THEN NULL ELSE objects_at END,
          faces_at=CASE WHEN $3 THEN NULL ELSE faces_at END, ocr_at=CASE WHEN $4 THEN NULL ELSE ocr_at END,
          scener_at=NULL, tale_at=CASE WHEN $5 THEN NULL ELSE tale_at END
          WHERE asset_id IN (SELECT a.id FROM assets a WHERE a.owner_id=$1 AND ${VISIBLE} AND NOT a.is_archived)`,
          [id, egne.motiv, egne.ansikter, egne.tekst, egne.tale],
        );
        for (const type of analysejobber) {
          const video = type === 'scener' || type === 'tale';
          if (
            type === 'tale'
              ? !egne.tale
              : type === 'ocr'
                ? !egne.tekst
                : type === 'faces'
                  ? !egne.ansikter
                  : !video && !egne.motiv
          )
            continue;
          await sql.query(
            `INSERT INTO jobs(type,asset_id,priority) SELECT $2,a.id,-10 FROM assets a
            WHERE a.owner_id=$1 AND ${VISIBLE} AND NOT a.is_archived
            ${video ? "AND a.type='video'" : type === 'ocr' ? "AND a.type='image'" : ''} ON CONFLICT DO NOTHING`,
            [id, type],
          );
        }
      }
    }
    // Slås en type på i etterkant, leses også det som lå i biblioteket fra før. Bare det som mangler, legges i køen.
    const nye = grupper.filter((k) => egne[k] && !v.egneValg[k]);
    if (nye.length && body.handling !== 'igjen')
      for (const [type, mangler] of [
        ['objects', nye.includes('motiv') && 's.objects_at IS NULL'],
        ['clip', nye.includes('motiv') && 's.clip_at IS NULL'],
        ['faces', nye.includes('ansikter') && 's.faces_at IS NULL'],
        ['ocr', nye.includes('tekst') && "a.type='image' AND s.ocr_at IS NULL"],
        // Videobildene leses én gang for motiv, ansikter og tekst, så de må leses på nytt.
        ['scener', nye.some((k) => k !== 'tale') && "a.type='video'"],
        ['tale', nye.includes('tale') && "a.type='video' AND s.tale_at IS NULL"],
      ] as const)
        if (mangler)
          await sql.query(
            `INSERT INTO jobs(type,asset_id,priority) SELECT $2,a.id,-10 FROM assets a
            LEFT JOIN asset_job_status s ON s.asset_id=a.id
            WHERE a.owner_id=$1 AND ${VISIBLE} AND ${mangler} ON CONFLICT DO NOTHING`,
            [id, type],
          );
    await setSetting(sql, 'analyse.' + id, egne);
  });
}

async function slett(sql: Sql, id: string) {
  const egne = 'asset_id IN (SELECT id FROM assets WHERE owner_id=$1)';
  for (const tabell of ['objects', 'clip_motiv', 'clip_embeddings', 'asset_ocr', 'video_tekst'])
    await sql.query(`DELETE FROM ${tabell} WHERE ${egne}`, [id]);
  await sql.query(`DELETE FROM asset_tags WHERE source='clip' AND ${egne}`, [id]);
  await sql.query(`DELETE FROM faces WHERE source='ml' AND ${egne}`, [id]);
  await sql.query(`UPDATE faces SET embedding=NULL WHERE ${egne}`, [id]);
  await sql.query(
    `UPDATE asset_job_status SET clip_at=NULL,objects_at=NULL,faces_at=NULL,ocr_at=NULL,scener_at=NULL,tale_at=NULL WHERE ${egne}`,
    [id],
  );
}
