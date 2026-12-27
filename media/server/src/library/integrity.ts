import { probe, run } from './probe.js';
import { config } from '../config.js';

export const readError = (text: string) =>
  /file ended prematurely|input\/output error|error (?:during demuxing|reading|demuxing)|partial file|packet corrupt|corrupt input packet/i.test(
    text,
  );

export async function verifyVideo(file: string, expected: number) {
  const info = await probe(file);
  if (!info.video || !(info.duration > 0)) throw new Error('Filen mangler et lesbart videospor');
  if (expected > 0 && info.duration < expected - Math.max(1, Math.min(5, expected * 0.02)))
    throw new Error('Videoen slutter før forventet tid. Kontroller kildefilen og prøv igjen.');
  const start = Math.max(0, info.duration - 2);
  const test = await run(
    config.ffmpeg,
    ['-v', 'error', '-nostdin', '-ss', String(start), '-i', file, '-map', '0:V:0', '-frames:v', '1', '-f', 'framecrc', '-'],
    { timeoutMs: 30000 },
  );
  if (test.code !== 0 || readError(test.stderr) || !/^0,/m.test(test.stdout.toString()))
    throw new Error('Får ikke lest slutten av videoen. Kontroller kildefilen.');
}

import fs from 'node:fs';
import path from 'node:path';
import { all } from '../db.js';
import { engineActive } from '../engine/state.js';
import { queryItems } from '../engine/jellyfin/items.js';

type MediaCheck = { id: string; title: string; path: string; duration: number; missingMetadata: boolean };
type Issue = { id: string; title: string; reason: string };
let report = { running: false, checked: 0, healthy: 0, issues: [] as Issue[], stopped: false, error: '' };
export const integrityReport = () => report;

async function* sources(user: string): AsyncGenerator<MediaCheck> {
  if (!engineActive()) {
    let cursor = '';
    for (;;) {
      const rows: (MediaCheck & { source: string })[] = all(
        `SELECT m.id source,i.id,i.title,m.path,m.duration,
        (i.tmdb_id IS NULL AND i.imdb_id IS NULL AND i.tvdb_id IS NULL) missingMetadata
        FROM media_sources m JOIN items i ON i.id=m.item_id WHERE m.id>? ORDER BY m.id LIMIT 100`,
        cursor,
      );
      if (!rows.length) return;
      for (const row of rows) {
        cursor = row.source;
        yield row;
      }
    }
  }
  for (let i = 0; ; i += 100) {
    const page = await queryItems(user, {
      includeItemTypes: 'Movie,Episode',
      fields: 'MediaSources,ProviderIds',
      startIndex: i,
      limit: 100,
      enableTotalRecordCount: true,
    });
    for (const item of page.Items) {
      for (const src of item.MediaSources?.length ? item.MediaSources : [{}])
        yield {
          id: item.Id,
          title: item.Name,
          path: src.Path,
          duration: (src.RunTimeTicks ?? item.RunTimeTicks ?? 0) / 1e7,
          missingMetadata: !Object.keys(item.ProviderIds ?? {}).length,
        };
    }
    if (page.Items.length < 100 || i + 100 >= page.TotalRecordCount) return;
  }
}

export function checkLibrary(user: string, stop: boolean) {
  if (stop) {
    report.stopped = true;
    return report;
  }
  if (report.running) return report;
  report = { running: true, checked: 0, healthy: 0, issues: [], stopped: false, error: '' };
  void (async () => {
    try {
      for await (const row of sources(user)) {
        if (report.stopped) break;
        let reason = '';
        try {
          if (!row.path || !path.isAbsolute(row.path) || !(await fs.promises.stat(row.path)).isFile())
            reason = 'Ikke tilgjengelig for lokal kontroll';
          else {
            await verifyVideo(row.path, row.duration);
            if (row.missingMetadata) reason = 'Mangler metadata-ID';
          }
        } catch (err) {
          reason =
            err instanceof Error && /^(Videoen|Filen|Får ikke lest)/.test(err.message)
              ? err.message
              : 'Utilgjengelig eller uleselig fil';
        }
        report.checked++;
        if (!reason) report.healthy++;
        else if (report.issues.length < 500) report.issues.push({ id: row.id, title: row.title, reason });
      }
    } catch {
      report.error = 'Kunne ikke lese biblioteket. Prøv igjen.';
    } finally {
      report.running = false;
    }
  })();
  return report;
}
