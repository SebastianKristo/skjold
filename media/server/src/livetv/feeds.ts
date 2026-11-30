/**
 * Spillelisten (M3U) og programoversikten (XMLTV) Skjold lager for Jellyfin. Jellyfin henter dem fra
 * /api/livetv/feed/… med en hemmelig nøkkel (store.feedKey) – den innebygde Jellyfin på 127.0.0.1.
 */
import { buildM3u, type M3uOut } from './m3u.js';
import { buildXmltv, type Programme } from './xmltv.js';
import { fetchNrkEpg, fetchSvtEpg, osloDate, placeholders } from './epg.js';
import { presetById, PRESET_GROUPS } from './presets.js';
import { channelsOf, feedUrl, liveSettings, setMeta, meta, sourceById, PRESET_SOURCE, type ChannelRow } from './store.js';

const DAY = 86400_000;

/** M3U for én kilde: bare påslåtte kanaler. Ferdige kanaler peker på Skjolds oppslagsadresse (feed/ch/<id>.m3u8). */
export function sourceM3u(sourceId: string): string | null {
  const src = sourceById(sourceId);
  if (!src) return null;
  const rows = channelsOf(sourceId).filter((c) => c.enabled);
  const out: M3uOut[] = [];
  for (const c of rows) {
    const preset = presetById(c.preset_id);
    const url = preset ? feedUrl(`ch/${encodeURIComponent(c.id)}.m3u8`) : c.stream_url;
    if (!url) continue;
    out.push({
      tvgId: c.tvg_id,
      name: c.name,
      number: c.number,
      url,
      logo: preset ? null : c.logo,
      group: preset ? PRESET_GROUPS.find((g) => g.id === preset.group)?.label ?? null : c.group_title,
    });
  }
  return buildM3u(out);
}

export interface GuideStatus {
  updatedAt: string | null;
  programmes: number;
  /** Kanaler med ekte tablå (ikke plassholdere) */
  withGuide: number;
  errors: string[];
}
export const guideStatus = () => meta<GuideStatus>('guide', { updatedAt: null, programmes: 0, withGuide: 0, errors: [] });

let cached: { at: number; xml: string } | null = null;
let building: Promise<string> | null = null;
const CACHE_MS = 30 * 60_000;

export function forgetGuide() {
  cached = null;
}

/** Programmer for de ferdige kanalene fra NRK/SVT, plassholdere for resten. Feil per kringkaster samles i status. */
export async function presetProgrammes(rows: ChannelRow[], nowMs = Date.now()): Promise<{ programmes: Programme[]; errors: string[]; withGuide: number }> {
  const from = nowMs - DAY;
  const to = nowMs + 7 * DAY;
  const days = Array.from({ length: 8 }, (_v, i) => osloDate(from + i * DAY));
  const nrk = new Map<string, { tvgId: string; kids: boolean }>();
  const svt = new Map<string, { tvgId: string; kids: boolean }>();
  for (const c of rows) {
    const p = presetById(c.preset_id);
    if (p?.epg?.kind === 'nrk') nrk.set(p.epg.id, { tvgId: c.tvg_id, kids: !!p.kids });
    if (p?.epg?.kind === 'svt') svt.set(p.epg.id, { tvgId: c.tvg_id, kids: !!p.kids });
  }
  const errors: string[] = [];
  const programmes: Programme[] = [];
  if (nrk.size) {
    try {
      programmes.push(...(await fetchNrkEpg(nrk, days)));
    } catch (e: any) {
      errors.push(`NRK-tablå: ${e?.message ?? e}`);
    }
  }
  const svtKey = liveSettings().svtApiKey;
  if (svt.size && svtKey) {
    try {
      programmes.push(...(await fetchSvtEpg(svt, days[0]!, days[days.length - 1]!, svtKey)));
    } catch (e: any) {
      errors.push(`SVT-tablå: ${e?.message ?? e}`);
    }
  }
  const covered = new Set(programmes.map((p) => p.channel));
  for (const c of rows) if (!covered.has(c.tvg_id)) programmes.push(...placeholders(c.tvg_id, c.name, from, to));
  return { programmes, errors, withGuide: covered.size };
}

export async function presetXmltv(): Promise<string> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.xml;
  if (building) return building;
  building = (async () => {
    const rows = channelsOf(PRESET_SOURCE).filter((c) => c.enabled);
    const { programmes, errors, withGuide } = await presetProgrammes(rows);
    const xml = buildXmltv(
      rows.map((c) => ({ id: c.tvg_id, names: [c.name, ...(c.number != null ? [String(c.number)] : [])] })),
      programmes,
    );
    setMeta('guide', { updatedAt: new Date().toISOString(), programmes: programmes.length, withGuide, errors } satisfies GuideStatus);
    cached = { at: Date.now(), xml };
    return xml;
  })().finally(() => {
    building = null;
  });
  return building;
}
