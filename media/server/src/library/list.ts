import { all, get, json } from '../db.js';

export function builtinLibraries() {
  const rows = all<{ id: string; name: string; type: string; paths: string; last_scan_at: string | null }>(
    'SELECT id, name, type, paths, last_scan_at FROM libraries ORDER BY name',
  );
  return rows.map((l) => ({
    id: l.id,
    name: l.name,
    type: l.type,
    paths: json<string[]>(l.paths, []),
    lastScanAt: l.last_scan_at,
    itemCount: get<{ c: number }>(
      "SELECT COUNT(*) AS c FROM items WHERE library_id = ? AND type IN ('movie','show')",
      l.id,
    )!.c,
  }));
}
