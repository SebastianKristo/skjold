/**
 * Spillelisten (M3U) og programoversikten (XMLTV) Skjold lager for Jellyfin. Jellyfin henter dem fra
 * /api/livetv/feed/… med en hemmelig nøkkel (store.feedKey) – den innebygde Jellyfin på 127.0.0.1.
 */
import { buildM3u, type M3uOut } from './m3u.js';
import { buildXmltv, type Programme } from './xmltv.js';
import { fetchNrkEpg, fetchSvtEpg, osloDate, placeholders } from './epg.js';
import { presetById, PRESET_GROUPS } from './presets.js';
import { channelsOf, feedUrl, liveSettings, setMeta, meta, sourceById, PRESET_SOURCE, type ChannelRow } from './store.js';
import { netOf, relayFor, relayForGroup } from './net.js';
import { fetchPlutoEpg, findPlutoChannel, isPlutoUrl, plutoChannelId } from './pluto.js';
import { viaSkjold } from './resolve.js';
import { jellyfinLogoUrl } from './logos.js';
import { loadOpenGuide, openGuideProgrammes, type FetchBuffer, type OpenGuideCode } from './openguide.js';

const DAY = 86400_000;

/**
 * M3U for én kilde: bare påslåtte kanaler. Ferdige kanaler, Pluto-kanaler og kanaler som går via en annen Skjold-node
 * peker på Skjolds oppslagsadresse (feed/ch/<id>.m3u8); resten henter Jellyfin selv.
 */
export function sourceM3u(sourceId: string): string | null {
  const src = sourceById(sourceId);
  if (!src) return null;
  const rows = channelsOf(sourceId).filter((c) => c.enabled);
  const out: M3uOut[] = [];
  for (const c of rows) {
    const preset = presetById(c.preset_id);
    const url = viaSkjold(c, !!relayFor(c)) ? feedUrl(`ch/${encodeURIComponent(c.id)}.m3u8`) : c.stream_url;
    if (!url) continue;
    out.push({
      tvgId: c.tvg_id,
      name: c.name,
      number: c.number,
      url,
      // Samme logo som Skjold viser (via Skjolds bildeproxy); ellers kildens egen tvg-logo
      logo: jellyfinLogoUrl(c.id) ?? (preset ? null : c.logo),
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
  sourceCache.clear();
}

/** Programmer for de ferdige kanalene fra NRK/SVT, plassholdere for resten. Feil per kringkaster samles i status. */
export async function presetProgrammes(rows: ChannelRow[], nowMs = Date.now(), fetchOpen?: FetchBuffer): Promise<{ programmes: Programme[]; errors: string[]; withGuide: number }> {
  const from = nowMs - DAY;
  const to = nowMs + 7 * DAY;
  const days = Array.from({ length: 8 }, (_v, i) => osloDate(from + i * DAY));
  const nrk = new Map<string, { tvgId: string; kids: boolean }>();
  const svt = new Map<string, { tvgId: string; kids: boolean }>();
  const pluto: { names: string[]; tvgId: string }[] = [];
  for (const c of rows) {
    const p = presetById(c.preset_id);
    if (p?.epg?.kind === 'nrk') nrk.set(p.epg.id, { tvgId: c.tvg_id, kids: !!p.kids });
    if (p?.epg?.kind === 'svt') svt.set(p.epg.id, { tvgId: c.tvg_id, kids: !!p.kids });
    if (p?.epg?.kind === 'pluto' && p.stream.kind === 'pluto') pluto.push({ names: p.stream.names, tvgId: c.tvg_id });
  }
  const errors: string[] = [];
  const programmes: Programme[] = [];
  if (pluto.length) {
    // Samme land som strømmen: gjennom noden når Pluto-gruppen går via en annen Skjold-node
    const net = netOf(relayForGroup('pluto'));
    try {
      const ids = new Map<string, string>();
      for (const x of pluto) {
        const hit = await findPlutoChannel(x.names, net).catch(() => null);
        if (hit) ids.set(hit.id, x.tvgId);
      }
      programmes.push(...(await fetchPlutoEpg(ids, net, nowMs, 24)));
    } catch (e: any) {
      errors.push(`Pluto-tablå: ${e?.message ?? e}`);
    }
  }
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
  // Åpen XMLTV-reserve for kanalene som ennå ikke har noe (DR, og SVT uten nøkkel)
  const byCode = new Map<OpenGuideCode, { names: string[]; tvgId: string; kids: boolean }[]>();
  const done = new Set(programmes.map((p) => p.channel));
  for (const c of rows) {
    const p = presetById(c.preset_id);
    if (!p?.openGuide || done.has(c.tvg_id)) continue;
    const list = byCode.get(p.openGuide.code) ?? [];
    list.push({ names: p.openGuide.names, tvgId: c.tvg_id, kids: !!p.kids });
    byCode.set(p.openGuide.code, list);
  }
  for (const [code, wanted] of byCode) {
    try {
      const file = await loadOpenGuide(code, fetchOpen, nowMs);
      const r = openGuideProgrammes(file, wanted, from, to);
      programmes.push(...r.programmes);
      if (r.problems.length) errors.push(`Åpen tablå (${code}, ${file.channels.length} kanaler i filen): ${r.problems.join('; ')}`);
    } catch (e: any) {
      errors.push(`Åpen tablå (${code}): ${e?.message ?? e}`);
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
      rows.map((c) => ({ id: c.tvg_id, names: [c.name, ...(c.number != null ? [String(c.number)] : [])], icon: jellyfinLogoUrl(c.id) })),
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

/** Har kilden Pluto-kanaler (fra iptv-org o.l.)? Da lager Skjold programoversikten fra Plutos guide. */
export const sourceHasPluto = (sourceId: string) => channelsOf(sourceId).some((c) => c.enabled && isPlutoUrl(c.stream_url));

const sourceCache = new Map<string, { at: number; xml: string }>();

/** XMLTV for en egen kilde med Pluto-kanaler (uten egen XMLTV-adresse): Plutos guide, plassholdere for resten. */
export async function plutoSourceXmltv(sourceId: string, nowMs = Date.now()): Promise<string> {
  const c = sourceCache.get(sourceId);
  if (c && nowMs - c.at < CACHE_MS) return c.xml;
  const rows = channelsOf(sourceId).filter((x) => x.enabled);
  const programmes: Programme[] = [];
  // Kanalene kan gå via ulike noder (landet bestemmer Plutos utvalg): én forespørsel per nett
  const byNet = new Map<string, { net: ReturnType<typeof netOf>; ids: Map<string, string> }>();
  for (const r of rows) {
    const id = isPlutoUrl(r.stream_url) ? plutoChannelId(r.stream_url) : null;
    if (!id) continue;
    const net = netOf(relayFor(r));
    const e = byNet.get(net.key) ?? { net, ids: new Map() };
    e.ids.set(id, r.tvg_id);
    byNet.set(net.key, e);
  }
  for (const { net, ids } of byNet.values()) programmes.push(...(await fetchPlutoEpg(ids, net, nowMs, 24).catch(() => [])));
  const covered = new Set(programmes.map((p) => p.channel));
  for (const r of rows) if (!covered.has(r.tvg_id)) programmes.push(...placeholders(r.tvg_id, r.name, nowMs - DAY, nowMs + 2 * DAY));
  const xml = buildXmltv(rows.map((r) => ({ id: r.tvg_id, names: [r.name, ...(r.number != null ? [String(r.number)] : [])], icon: jellyfinLogoUrl(r.id) ?? r.logo })), programmes);
  sourceCache.set(sourceId, { at: nowMs, xml });
  return xml;
}
