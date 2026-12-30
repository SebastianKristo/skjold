import {generate} from '../services/ai.js';
import deviceRoutes from './devicesLive.js';
import {previews} from './previews.js';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { filterHiddenWatched } from '../hiddenWatched.js';
import { all, get, run } from '../db.js';
import { badRequest, newId, notFound } from '../util/misc.js';
import { requireAdmin } from '../auth.js';
import { itemAllowed, filterForKid } from '../profiles/hooks.js';
import { resolveItems } from '../collections.js';
import { engineActive } from '../engine/state.js';
import { getDto } from '../engine/jellyfin/items.js';
import { subtitleTracks, userData } from '../engine/jellyfin/map.js';
import { engineVtt } from '../engine/jellyfin/subtitles.js';
import { getItem, subtitlesFor, userDataFor } from '../items.js';
import { getSubtitle, loadCues } from '../subtitles/manager.js';
import { parseCues, type Cue } from '../subtitles/format.js';

type Viewer = FastifyRequest['user'];
type Row = { id: string; name: string; created: number; ids: string };
type Film = { id: string; title: string; runtime: number; type: string; showTitle?: string };
async function visible(user: Viewer, ids: string[]) {
  const items = await resolveItems(user.id, ids);
  if (user.isKid) await filterForKid(items, user.maxRating ?? '7');
  return items.filter((x) => ['movie', 'episode'].includes(x.type) && x.runtime > 0) as unknown as Film[];
}

// Beregn sendetid fra ett fast startpunkt. Kanalen tar ingen omkodingskapasitet når ingen ser på.
export function lineup(items: Film[], created: number, now: number) {
  const cycle = items.reduce((sum, x) => sum + x.runtime, 0);
  if (!cycle) return [];
  let offset = Math.max(0, (now - created) / 1000) % cycle;
  let index = 0;
  while (index < items.length - 1 && offset >= items[index]!.runtime) offset -= items[index++]!.runtime;
  let start = now - Math.round(offset * 1000);
  return Array.from({ length: 8 }, (_, i) => {
    const item = items[(index + i) % items.length]!;
    const end = start + Math.round(item.runtime * 1000);
    const program = { id: item.id, title: [item.showTitle, item.title].filter(Boolean).join(' · '), start, end };
    start = end;
    return program;
  });
}
async function channels(user: Viewer) {
  const rows = all<Row>('SELECT * FROM personal_channels WHERE user_id=? ORDER BY created', user.id);
  const ids = [...new Set(rows.flatMap((r) => JSON.parse(r.ids) as string[]))];
  const map = new Map((await visible(user, ids)).map((x) => [x.id, x]));
  const now = Date.now();
  return rows.map((row) => {
    const items = (JSON.parse(row.ids) as string[]).flatMap((id) => (map.has(id) ? [map.get(id)!] : []));
    return {
      id: row.id,
      name: row.name,
      count: items.length,
      order: items.map((i) => i.id),
      programs: lineup(items, row.created, now),
    };
  });
}

export function yearStats(user: string | null, year: number) {
  if (!Number.isInteger(year) || year < 2000 || year > 2200) throw badRequest('Ugyldig år');
  const args = [year + '-01-01', year + 1 + '-01-01', ...(user ? [user] : [])];
  const where = 'FROM playback_history WHERE started_at>=? AND started_at<? AND watch_sec>0' + (user ? ' AND user_id=?' : '');
  const totals = get<{ seconds: number; movies: number; episodes: number; days: number }>(
    `SELECT coalesce(round(sum(watch_sec)),0) seconds,
    count(distinct case when item_type='movie' then item_id end) movies,
    count(distinct case when item_type='episode' then item_id end) episodes,
    count(distinct substr(started_at,1,10)) days ${where}`,
    ...args,
  )!;
  const top = (col: string, limit: number) =>
    all<{ name: string; seconds: number }>(
      `SELECT ${col} name, round(sum(watch_sec)) seconds ${where}
    AND ${col} IS NOT NULL GROUP BY ${col} ORDER BY seconds DESC,name LIMIT ${limit}`,
      ...args,
    );
  const monthly = top('substr(started_at,6,2)', 12);
  const days = top('substr(started_at,1,10)', 366)
    .map((d) => d.name)
    .sort();
  let streak = 0,
    best = 0,
    last = 0;
  for (const day of days) {
    const t = Date.parse(day);
    streak = t - last === 86400000 ? streak + 1 : 1;
    best = Math.max(streak, best);
    last = t;
  }
  const discoveries = get<{ n: number }>(
    `SELECT count(*) n FROM (
    SELECT item_id FROM playback_history WHERE watch_sec>0 AND item_type IN ('movie','episode')
    ${user ? 'AND user_id=?' : ''} GROUP BY item_id HAVING min(started_at)>=? AND min(started_at)<?)`,
    ...(user ? [user] : []),
    ...args.slice(0, 2),
  )!.n;
  const longestDay = top('substr(started_at,1,10)', 1)[0]?.seconds ?? 0;
  let marathon = 0,
    sum = 0,
    end = 0,
    viewer: string | null = null;
  for (const row of all<{ u: string; start: string; finish: string; secs: number }>(
    `SELECT user_id u, started_at start, ended_at finish, watch_sec secs ${where} ORDER BY user_id, started_at`,
    ...args,
  )) {
    const start = Date.parse(row.start);
    if (viewer !== row.u || start - end > 15 * 60000) {
      sum = 0;
      end = 0;
    }
    viewer = row.u;
    end = Math.max(end, Date.parse(row.finish));
    sum += row.secs;
    marathon = Math.max(marathon, sum);
  }
  return {
    year,
    discoveries,
    longestDay,
    marathon: Math.round(marathon),
    ...totals,
    streak: best,
    series: top('show_title', 3),
    devices: top('device', 5),
    monthly,
  };
}

// Et lokalt, utdragsbasert tilbakeblikk. Hver replikk må være avsluttet før lagret posisjon.
export function excerpts(cues: Cue[], position: number, keyword = '') {
  const needle = keyword.trim().toLocaleLowerCase('nb');
  const entries = cues
    .filter((c) => c.start >= 0 && c.end > c.start && c.end <= position)
    .map((c) => ({
      at: c.start,
      text: c.text
        .replace(/<[^>]*>/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 260),
    }))
    .filter((c) => c.text.length >= 4 && (!needle || c.text.toLocaleLowerCase('nb').includes(needle)));
  if (needle) return entries.slice(-8);
  const bins = new Map<number, (typeof entries)[number]>();
  for (const entry of entries) {
    const key = Math.min(5, Math.floor((entry.at * 6) / position));
    const prev = bins.get(key);
    if (!prev || entry.text.length > prev.text.length) bins.set(key, entry);
  }
  return [...bins.values()].sort((a, b) => a.at - b.at);
}

export default async function personalRoutes(app: FastifyInstance) {
  await deviceRoutes(app);
  previews(app);
  app.get<{Querystring:{month?:string}}>('/api/me/calendar-history', async req=>{
    const month=req.query.month;
    if(!month||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw badRequest('Velg måned');
    const rows=all<{id:string;at:string;seconds:number}>(
      `SELECT item_id id,started_at AS 'at',round(watch_sec) seconds FROM playback_history
       WHERE user_id=? AND watch_sec>0 AND item_type IN ('movie','episode') AND started_at>=? AND started_at<?
       ORDER BY started_at DESC LIMIT 500`,req.user.id,month+'-01',month+'-32');
    const ids=[...new Set(rows.map(x=>x.id))];
    const titles=new Map<string,Film>();
    for(let n=0;n<ids.length;n+=50)for(const entry of await visible(req.user,ids.slice(n,n+50)))titles.set(entry.id,entry);
    const cards=rows.flatMap(row=>{
      const item=titles.get(row.id);
      return item?[{...row,title:[item.showTitle,item.title].filter(Boolean).join(' · '),userData:{lastPlayedAt:row.at}}]:[];
    });
    return filterHiddenWatched(req.user.id,[{key:'watched',items:cards}])[0]?.items??[];
  });
  app.get('/api/me/channels', (req) => channels(req.user));
  app.post<{ Body: { name: string; ids: string[] } }>('/api/me/channels', async (req) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const ids = req.body?.ids;
    if (
      !name ||
      name.length > 64 ||
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 100 ||
      ids.some((id) => typeof id !== 'string' || !/^[\w-]{1,120}$/.test(id))
    )
      throw badRequest('Velg navn og 1–100 filmer eller episoder.');
    const selected = await visible(req.user, [...new Set(ids)]);
    if (!selected.length) throw badRequest('Ingen spillbare titler med kjent varighet.');
    if (
      !run(
        `INSERT INTO personal_channels(id,user_id,name,created,ids) SELECT ?,?,?,?,?
      WHERE (SELECT count(*) FROM personal_channels WHERE user_id=?)<12`,
        newId(),
        req.user.id,
        name,
        Date.now(),
        JSON.stringify(selected.map((i) => i.id)),
        req.user.id,
      ).changes
    )
      throw badRequest('Du har nådd grensen på 12 kanaler.');
    return channels(req.user);
  });
  app.delete<{ Params: { id: string } }>('/api/me/channels/:id', async (req) => {
    run('DELETE FROM personal_channels WHERE id=? AND user_id=?', req.params.id, req.user.id);
    return channels(req.user);
  });
  app.get<{ Querystring: { year?: string; server?: string } }>('/api/me/year', async (req) => {
    const server = req.query.server === '1';
    if (server) requireAdmin(req);
    const report = yearStats(server ? null : req.user.id, Number(req.query.year ?? new Date().getFullYear()));
    if (req.user.isKid) {
      report.series = [];
      report.devices = [];
    }
    const genres = new Map<string, number>();
    const popular = all<{ id: string; seconds: number }>(
      `SELECT item_id id,sum(watch_sec) seconds FROM playback_history
      WHERE started_at>=? AND started_at<? AND watch_sec>0 ${server ? '' : 'AND user_id=?'} GROUP BY item_id ORDER BY seconds DESC LIMIT 200`,
      report.year + '-01-01',
      report.year + 1 + '-01-01',
      ...(server ? [] : [req.user.id]),
    );
    try {
      const items = await resolveItems(
        req.user.id,
        popular.map((p) => p.id),
      );
      if (req.user.isKid) await filterForKid(items, req.user.maxRating ?? '7');
      const times = new Map(popular.map((p) => [p.id, p.seconds]));
      for (const item of items)
        for (const g of item.genres ?? []) genres.set(g, (genres.get(g) ?? 0) + (times.get(item.id) ?? 0));
    } catch {
      /* Årsrapporten fungerer også når mediemotoren er nede. */
    }
    return {
      ...report,
      genres: [...genres]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name, seconds]) => ({ name, seconds })),
    };
  });
  app.post<{ Params: { id: string }; Body: { keyword?: string; until?: number; ai?:boolean } }>('/api/items/:id/recap', async (req) => {
    const id = req.params.id,
      user = req.user;
    if (!(await itemAllowed(user, id))) throw notFound();
    const jf = engineActive();
    const d = jf ? await getDto(user.id, id, { fresh: true }) : null;
    const item = jf ? null : getItem(id);
    if (!d && !item) throw notFound();
    const saved = d ? userData(d) : userDataFor(user.id, item!).userData;
    const pos =
      saved.position > 0 ? saved.position : saved.played ? Number(d ? d.RunTimeTicks / 1e7 : item?.runtime) : saved.position;
    const until = Math.min(pos, req.body?.until ?? pos);
    if (!Number.isFinite(until) || until <= 0) throw badRequest('Ingen lagret visning.');
    const tracks = d ? (d.MediaSources?.[0] ? subtitleTracks(id, d.MediaSources[0]) : []) : subtitlesFor(id);
    const text = tracks.filter((t) => t.textBased && !t.forced);
    const track =
      text.find((t) => t.language === user.preferences.subtitleLanguage) ?? text.find((t) => t.language === 'eng') ?? text[0];
    if (!track) throw badRequest('Mangler tekstspor. Legg til en undertekst først.');
    const cues = d ? parseCues(await engineVtt(track.id)) : await loadCues(getSubtitle(track.id)!);
    const lines = excerpts(
      cues,
      until - (d ? 0 : Math.max(0, track.offsetMs / 1000)),
      String(req.body?.keyword ?? '').slice(0, 80),
    );
    const summary=req.body?.ai===true && !user.isKid && lines.length ? await generate(user.id,'recaps',lines.map(l=>l.text).join('\n')) : undefined;
    return { until, language: track.language, lines,summary };
  });
}
