import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { get, run, all } from '../db.js';
import { requireAdmin } from '../auth.js';
import { badRequest } from '../util/misc.js';
import { engineActive, engineState } from '../engine/state.js';
import { liveSessions } from './history.js';
import { run as probe } from '../library/probe.js';
import { paths } from '../config.js';
import { checkLibrary, integrityReport } from '../library/integrity.js';
import { recordAlert } from './alerts.js';

const defaults = { inspect: false, prepare: false, posters: false, onImport: false, language: 'nor' };
type Plan = typeof defaults;
const key = 'automationV1';
function read(): Plan & { owner: string; since: number } {
  const raw = get<{ value: string }>('SELECT value FROM settings WHERE key=?', key);
  return raw ? JSON.parse(raw.value) : { ...defaults, owner: '', since: 0 };
}
export const withPosters = () => read().posters;
export async function copyPosters(database: string) {
  const folder = database + '.images';
  if (path.resolve(folder).startsWith(path.resolve(paths.images) + path.sep))
    throw Error('Velg sikkerhetskopimappe utenfor bildebufferen');
  await fs.promises.mkdir(folder, { mode: 0o700 });
  let copied = 0;
  for (const dir of await fs.promises.readdir(paths.images, { withFileTypes: true })) {
    if (!dir.isDirectory() || !/^[0-9a-f]{2}$/i.test(dir.name)) continue;
    const target = path.join(folder, dir.name);
    await fs.promises.mkdir(target);
    for (const entry of await fs.promises.readdir(path.join(paths.images, dir.name), { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      try {
        await fs.promises.copyFile(
          path.join(paths.images, dir.name, entry.name),
          path.join(target, entry.name),
          fs.constants.COPYFILE_FICLONE,
        );
        copied++;
      } catch (e: any) {
        if (e.code !== 'ENOENT') throw e;
      }
    }
  }
  await fs.promises.writeFile(path.join(folder, 'skjold-images.json'), JSON.stringify({ copied }));
  return copied;
}
type GPU = { name: string; load: number | null; temp: number | null };
function number(s: string | undefined) {
  if (!s?.trim()) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
export function parseNvidia(s: string): GPU[] {
  return s
    .trim()
    .split('\n')
    .filter((l) => l.split(',').length === 3)
    .map((l) => {
      const [name, a, b] = l.split(',');
      return { name: name!.trim(), load: number(a), temp: number(b) };
    });
}
async function gpu() {
  const n = await probe(
    'nvidia-smi',
    ['--query-gpu=name,utilization.gpu,temperature.gpu', '--format=csv,noheader,nounits'],
    { timeoutMs: 3000 },
  ).catch(() => null);
  const result = n?.code === 0 ? parseNvidia(n.stdout.toString()) : [];
  const read = (file: string) => {
    try {
      return number(fs.readFileSync(file, 'utf8'));
    } catch {
      return null;
    }
  };
  const dirs = (dir: string) => {
    try {
      return fs.readdirSync(dir);
    } catch {
      return [];
    }
  };
  for (const card of dirs('/sys/class/drm').filter((x) => /^card\d+$/.test(x))) {
    const root = '/sys/class/drm/' + card + '/device/';
    const hw = dirs(root + 'hwmon')[0];
    const temp = hw ? read(root + 'hwmon/' + hw + '/temp1_input') : null;
    const load = read(root + 'gpu_busy_percent');
    if (temp !== null || load !== null)
      result.push({ name: card, temp: temp === null ? null : Math.round(temp / 1000), load });
  }
  return result;
}
export async function automationRoutes(app: FastifyInstance) {
  app.get('/api/admin/automation', async (req) => {
    requireAdmin(req);
    const { owner, since, ...plan } = read();
    const sessions = liveSessions().map(({ device, method, title, reasons, quality }) => ({
      device,
      method,
      title,
      reasons,
      quality,
    }));
    return { plan, sessions, gpu: await gpu(), status: summary, inspection: integrityReport().checked };
  });
  app.put<{ Body: Plan }>('/api/admin/automation', async (req) => {
    requireAdmin(req);
    const b = req.body;
    if (
      !b ||
      [b.inspect, b.prepare, b.posters, b.onImport].some((x) => typeof x !== 'boolean') ||
      !['nor', 'dan', 'eng', 'swe', 'fin'].includes(b.language)
    )
      throw badRequest('Ugyldige valg');
    const old = read();
    const plan = {
      inspect: b.inspect,
      prepare: b.prepare,
      posters: b.posters,
      onImport: b.onImport,
      language: b.language,
    };
    const since = old.onImport && old.owner === req.user.id && old.language === b.language ? old.since : Date.now();
    run(
      'INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)',
      key,
      JSON.stringify({ ...plan, owner: req.user.id, since }),
    );
    return plan;
  });
}
export function popular(uid: string, jelly: boolean) {
  const table = jelly ? 'jf_downloads' : 'downloads';
  return get<{ id: string }>(
    `SELECT item_id id FROM playback_history h WHERE user_id=? AND watch_sec>=60 AND item_type IN ('movie','episode')
 AND started_at>=? AND NOT EXISTS(SELECT 1 FROM ${table} d WHERE d.user_id=h.user_id AND d.item_id=h.item_id AND d.quality='720p-2' AND d.status!='failed')
 GROUP BY item_id ORDER BY count(*) DESC,sum(watch_sec) DESC LIMIT 1`,
    uid,
    new Date(Date.now() - 30 * 86400000).toISOString(),
  )?.id;
}
let busy = false;
let summary = '';
const daily = 'automaticDaily';
const imported = 'automaticImported';
export async function automationTick(night: boolean) {
  const p = read(),
    uid = p.owner,
    jelly = engineActive();
  const valid = () =>
    !!uid &&
    get('SELECT id FROM users WHERE id=? AND is_admin=1 AND active=1', uid) &&
    read().owner === uid &&
    engineActive() === jelly;
  if (busy || (!p.inspect && !p.prepare && !p.onImport) || !valid() || (jelly && !engineState.ready)) return;
  busy = true;
  try {
    const last = Number(get<{ value: string }>('SELECT value FROM settings WHERE key=?', daily)?.value || 0);
    if (night && Date.now() - last >= 20 * 3600000 && (p.inspect || p.prepare)) {
      run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', daily, String(Date.now()));
      if (p.inspect && !integrityReport().running) checkLibrary(uid, false);
      if (p.prepare) {
        const stat = fs.statfsSync(paths.downloads);
        const id = popular(uid, jelly);
        if (!id) summary = 'Ingen nye kandidater i historikken';
        else if (stat.bavail * stat.bsize < 10 * 1024 ** 3) summary = 'For lite plass til en ny kopi';
        else {
          if (jelly) {
            const { getDto } = await import('../engine/jellyfin/items.js');
            const d = await getDto(uid, id);
            if (!valid() || !read().prepare) return;
            await (await import('../engine/jellyfin/downloads.js')).create(uid, d, '720p-2', null);
          } else (await import('../downloads.js')).createDownload(uid, id, '720p-2', null);
          summary = '720p-kopi lagt i Nedlastinger';
        }
      }
    }
    if (!p.onImport) return;
    const seen: string[] = JSON.parse(
      get<{ value: string }>('SELECT value FROM settings WHERE key=?', imported)?.value ?? '[]',
    );
    const recent = jelly
      ? (
          await (
            await import('../engine/jellyfin/items.js')
          ).queryItems(uid, {
            includeItemTypes: 'Movie,Episode',
            sortBy: 'DateCreated',
            sortOrder: 'Descending',
            fields: 'DateCreated',
            limit: 100,
          })
        ).Items.filter((x) => Date.parse(x.DateCreated) >= p.since).map((x) => String(x.Id))
      : all<{ id: string }>(
          "SELECT id FROM items WHERE type IN ('movie','episode') AND added_at>=? ORDER BY added_at DESC LIMIT 100",
          new Date(p.since).toISOString(),
        ).map((x) => x.id);
    const { missing, exact } = await import('../subtitles/night.js');
    const active = () => valid() && read().onImport && read().since === p.since;
    for (const id of recent.filter((id) => !seen.includes(id)).slice(0, 5)) {
      if (!active()) break;
      try {
        if (await missing(jelly, uid, id, p.language)) {
          const hits = jelly
            ? await (await import('../engine/jellyfin/subtitles.js')).findJelly(uid, id, p.language)
            : await (await import('../routes/subtitles.js')).findLocal(id, p.language);
          const hit = exact(hits, p.language);
          if (hit && active() && (await missing(jelly, uid, id, p.language))) {
            if (jelly) await (await import('../engine/jellyfin/subtitles.js')).saveJelly(uid, id, hit);
            else await (await import('../routes/subtitles.js')).saveLocal(id, hit);
          }
        }
      } catch {
        summary = 'Tekstsøk ved import feilet. Prøver igjen ved neste gjennomgang.';
        continue;
      }
      seen.unshift(id);
      run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', imported, JSON.stringify(seen.slice(0, 500)));
    }
  } catch {
    if (summary !== 'Automatisk oppgave feilet')
      recordAlert(
        'warning',
        'maintenance',
        'Automatisk oppgave feilet. Kontroller tekstleverandør, filtilgang og ledig plass.',
      );
    summary = 'Automatisk oppgave feilet';
  } finally {
    busy = false;
  }
}
