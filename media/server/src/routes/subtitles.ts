import {seriesRoutes} from '../subtitles/series.js';
import type { FastifyInstance } from 'fastify';
import {subtitleAutomation} from '../subtitles/automation.js';
import {transcriptionRoutes} from '../subtitles/transcribe.js';
import {nightRoutes} from '../subtitles/night.js';
import { get, run } from '../db.js';
import { requireAdmin } from '../auth.js';
import { getItem, subtitleTrack, type MediaSourceRow } from '../items.js';
import { getSubtitle, loadCues, saveEditedCues, revertEdits, addSubtitleFile, deleteSubtitle } from '../subtitles/manager.js';
import { toVtt, toSrt, sanitizeCues } from '../subtitles/format.js';
import { searchLanguages, searchOpenSubtitles, downloadOpenSubtitles } from '../subtitles/opensubtitles.js';
import { getSettings } from '../settings.js';
import { notFound, badRequest } from '../util/misc.js';
import { normalizeLang } from '../util/lang.js';

const parseId = (file: string) => file.replace(/\.(vtt|srt)$/i, '');

export default async function subtitleRoutes(app: FastifyInstance) {
  seriesRoutes(app);
  nightRoutes(app);
  app.post<{Params:{id:string};Body:{clean?:boolean;sync?:boolean}}>('/api/subtitles/:id/analyze',async req=>{
    requireAdmin(req)
    const {engineActive}=await import('../engine/state.js')
    const {analyze,audioOffset}=await import('../subtitles/analysis.js')
    const id=req.params.id
    const source=engineActive()?await (await import('../engine/jellyfin/subtitles.js')).analysisSource(id):await localAnalysis(id)
    const report=analyze(source.cues,source.language)
    let offsetMs:number|null=null
    if(req.body?.sync){
      if(!source.file)throw badRequest('Mangler lokal lydfil')
      offsetMs=await audioOffset(source.file,source.cues)
    }
    let removed=0
    if(req.body?.clean&&report.ads.length){
      const ads=new Set(report.ads)
      const keep=source.cues.filter((_,i)=>!ads.has(i))
      if(!keep.length)throw badRequest('Ingen replikker igjen')
      source.save(keep)
      removed=ads.size
    }
    return {...report,offsetMs,removed}
  });
  transcriptionRoutes(app);
  subtitleAutomation(app);
  app.get<{ Params: { file: string }; Querystring: { offsetMs?: string; original?: string } }>('/api/subtitles/:file', async (req, reply) => {
    const sub = getSubtitle(parseId(req.params.file));
    if (!sub) throw notFound();
    const cues = await loadCues(sub, req.query.original === '1');
    const offset = req.query.offsetMs !== undefined ? Number(req.query.offsetMs) || 0 : sub.offset_ms;
    reply.header('Cache-Control', 'no-cache');
    if (req.params.file.toLowerCase().endsWith('.srt')) {
      reply.header('Content-Disposition', `attachment; filename="${sub.id}.${sub.language ?? 'und'}.srt"`);
      return reply.type('application/x-subrip; charset=utf-8').send(toSrt(cues, offset));
    }
    return reply.type('text/vtt; charset=utf-8').send(toVtt(cues, offset));
  });

  app.get<{ Params: { id: string }; Querystring: { original?: string } }>('/api/subtitles/:id/cues', async (req) => {
    const sub = getSubtitle(req.params.id);
    if (!sub) throw notFound();
    return { cues: await loadCues(sub, req.query.original === '1'), offsetMs: sub.offset_ms, edited: !!sub.edited_path };
  });

  app.put<{ Params: { id: string }; Body: { cues: unknown } }>('/api/subtitles/:id/cues', async (req) => {
    requireAdmin(req);
    const sub = getSubtitle(req.params.id);
    if (!sub) throw notFound();
    const cues = sanitizeCues(req.body?.cues);
    if (!cues.length) throw badRequest('Ingen gyldige linjer');
    saveEditedCues(sub, cues);
    return subtitleTrack(getSubtitle(sub.id)!);
  });

  app.patch<{ Params: { file: string }; Body: { offsetMs?: number; language?: string; title?: string; forced?: boolean } }>('/api/subtitles/:file', async (req) => {
    const sub = getSubtitle(parseId(req.params.file));
    if (!sub) throw notFound();
    const b = req.body ?? {};
    // Offset is a per-library correction everyone benefits from; other fields need admin.
    if (b.offsetMs !== undefined) run('UPDATE subtitles SET offset_ms = ? WHERE id = ?', Math.round(Number(b.offsetMs) || 0), sub.id);
    if (b.language !== undefined || b.title !== undefined || b.forced !== undefined) {
      requireAdmin(req);
      if (b.language !== undefined) run('UPDATE subtitles SET language = ? WHERE id = ?', normalizeLang(b.language), sub.id);
      if (b.title !== undefined) run('UPDATE subtitles SET title = ? WHERE id = ?', b.title || null, sub.id);
      if (b.forced !== undefined) run('UPDATE subtitles SET forced = ? WHERE id = ?', b.forced ? 1 : 0, sub.id);
    }
    return subtitleTrack(getSubtitle(sub.id)!);
  });

  app.delete<{ Params: { file: string }; Querystring: { revert?: string } }>('/api/subtitles/:file', async (req) => {
    requireAdmin(req);
    const sub = getSubtitle(parseId(req.params.file));
    if (!sub) throw notFound();
    if (req.query.revert === '1') {
      revertEdits(sub);
      return subtitleTrack(getSubtitle(sub.id)!);
    }
    deleteSubtitle(sub);
    return { ok: true };
  });

  app.get<{ Params: { id: string }; Querystring: { language?: string } }>('/api/items/:id/subtitles/search', async (req) => {
    return findLocal(req.params.id, req.query.language);
  });

  app.post<{ Params: { id: string }; Body: { provider: string; id: string; language?: string; hearingImpaired?: boolean; forced?: boolean; release?: string } }>(
    '/api/items/:id/subtitles/download',
    async (req) => {
      requireAdmin(req);
      return saveLocal(req.params.id, req.body);
    },
  );

  app.post<{ Params: { id: string }; Body: { fileName: string; language?: string; content: string; title?: string; forced?: boolean } }>(
    '/api/items/:id/subtitles',
    { bodyLimit: 10 * 1024 * 1024 },
    async (req) => {
      requireAdmin(req);
      const item = getItem(req.params.id);
      if (!item) throw notFound();
      const b = req.body ?? ({} as any);
      if (!b.content) throw badRequest('Innhold mangler');
      const src = get<{ id: string }>('SELECT id FROM media_sources WHERE item_id = ? ORDER BY size DESC LIMIT 1', item.id);
      const row = addSubtitleFile({
        itemId: item.id, mediaSourceId: src?.id ?? null, source: 'uploaded', content: b.content, fileName: b.fileName || 'upload.srt',
        language: b.language ?? null, title: b.title ?? b.fileName ?? null, forced: b.forced,
      });
      return subtitleTrack(row);
    },
  );
}

export async function findLocal(itemId: string, language: unknown) {
    const item = getItem(itemId);
    if (!item) throw notFound();
    const languages = searchLanguages(language);
    const src = get<MediaSourceRow>('SELECT * FROM media_sources WHERE item_id = ? ORDER BY size DESC LIMIT 1', item.id);
    const show = item.show_id ? getItem(item.show_id) : undefined;
    if (item.type === 'episode') {
      return searchOpenSubtitles({
        languages,
        parentTmdbId: show?.tmdb_id,
        season: item.season_number,
        episode: item.episode_number,
        query: show ? `${show.title} S${String(item.season_number).padStart(2, '0')}E${String(item.episode_number).padStart(2, '0')}` : item.title,
        file: src?.path,
      });
    }
    return searchOpenSubtitles({ languages, tmdbId: item.tmdb_id, imdbId: item.imdb_id, query: `${item.title} ${item.year ?? ''}`.trim(), file: src?.path });
}

export async function saveLocal(itemId: string, b: { provider: string; id: string; language?: string | null; hearingImpaired?: boolean; forced?: boolean; release?: string }) {
  if (!b?.id) throw badRequest("Mangler tekst-ID");
      const item = getItem(itemId);
      if (!item) throw notFound();
      if (b.provider !== 'opensubtitles') throw badRequest('Ukjent leverandør');
      const { content, fileName } = await downloadOpenSubtitles(b.id);
      const src = get<{ id: string }>('SELECT id FROM media_sources WHERE item_id = ? ORDER BY size DESC LIMIT 1', item.id);
      const row = addSubtitleFile({
        itemId: item.id, mediaSourceId: src?.id ?? null, source: 'downloaded', content, fileName, language: b.language ?? null,
        title: b.release ? `OpenSubtitles – ${b.release}`.slice(0, 120) : 'OpenSubtitles', forced: b.forced, hearingImpaired: b.hearingImpaired,
        provider: 'opensubtitles', providerId: b.id,
      });
      return subtitleTrack(row);
}

async function localAnalysis(id:string){
 const s=getSubtitle(id)
 if(!s)throw notFound()
 const file=get<{path:string}>('SELECT path FROM media_sources WHERE item_id=? AND (? IS NULL OR id=?) ORDER BY size DESC LIMIT 1',s.item_id,s.media_source_id,s.media_source_id)?.path
 return {file,language:s.language,cues:await loadCues(s),save:(c:Awaited<ReturnType<typeof loadCues>>)=>saveEditedCues(s,c)}
}
