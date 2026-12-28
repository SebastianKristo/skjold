/**
 * «Sammenlign med Plex» (docs/PLEX-SYNK.md «Feilsøking»): Plex' egen «Fortsett å se» for Plex-brukeren til en koblet
 * Skjold-profil, element for element: Plex-tilstanden, om og hvordan elementet er matchet (eller hvorfor ikke),
 * tilstanden i Skjold, om det vises i «Fortsett å se» i Skjold, og hva synken kommer til å gjøre (og hvorfor).
 * Bare lesing – «Synk dette» og «Synk alt på nytt» går via sync.ts.
 */
import { engineActive } from '../engine/state.js';
import { getItem, summary as localSummary } from '../items.js';
import { home } from '../recommend.js';
import { localState } from './builtin.js';
import { get } from '../db.js';
import { getSettings } from '../settings.js';
import { jf } from '../engine/jellyfin/client.js';
import { jfUser } from '../engine/jellyfin/users.js';
import { LIST_FIELDS, summary } from '../engine/jellyfin/map.js';
import { IMAGE_TYPES } from '../engine/jellyfin/items.js';
import { cwCutoff } from '../admin/playRules.js';
import { PlexError } from './client.js';
import { buildJfIndex, jfState, matchItem, parseGuids, plexItem, type JfIndex, type PlexItem, type ProviderIds } from './match.js';
import { decide, describe, empty, sameState, type Direction } from './decide.js';
import { linkByKey, linkedUser, snapshot, type PlexUserRow, type WatchState } from './store.js';
import { listJf, plexContinueWatching, plexMetadata, withPlexUser } from './sync.js';

export type CompareStatus = 'same' | 'pending' | 'unmatched' | 'blocked';

export interface CompareItem {
  ratingKey: string;
  kind: 'movie' | 'episode';
  /** «Breaking Bad S01E02» / «Alien (1979)» */
  title: string;
  /** Episodens eget navn */
  name: string | null;
  showTitle: string | null;
  season: number | null;
  episode: number | null;
  /** Plakat fra Skjold (bare når elementet er matchet – Plex' bilder krever tokenet) */
  posterUrl: string | null;
  plex: { played: boolean; posMs: number; durationMs: number | null; count: number; lastViewedAt: string | null };
  match: { jfId: string; by: string; byLabel: string; saved: boolean } | null;
  /** Hvorfor elementet ikke er matchet */
  reason: string | null;
  skjold: { played: boolean; posMs: number; count: number; lastPlayedAt: string | null; inHome: boolean } | null;
  status: CompareStatus;
  statusText: string;
  note: string | null;
}

export interface CompareResult {
  userId: string;
  username: string;
  plexUser: string;
  isMain: boolean;
  source: 'continueWatching' | 'onDeck';
  direction: Direction;
  cwWeeks: number;
  fetchedAt: string;
  items: CompareItem[];
}

const BY_LABEL: Record<string, string> = { imdb: 'IMDb', tmdb: 'TMDB', tvdb: 'TVDB', episode: 'serie + SxE', path: 'fil-sti' };
const iso = (ms: number) => (ms > 0 ? new Date(ms).toISOString() : null);
const day = (ms: number) => {
  if (!ms) return 'ukjent';
  const d = new Date(ms);
  return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
};
const idList = (ids: ProviderIds) =>
  (Object.entries(ids) as [keyof ProviderIds, string | undefined][]).filter(([, v]) => v).map(([k, v]) => `${BY_LABEL[k]} ${v}`);
const tail = (p: string) => p.replace(/\\/g, '/').split('/').filter(Boolean).slice(-2).join('/');

/** Hvorfor et Plex-element ikke finnes i Skjold – på norsk, med ID-ene som ble prøvd. */
export function unmatchedReason(p: PlexItem, showIds: ProviderIds | undefined): string {
  const own = idList(p.ids);
  const show = p.kind === 'episode' ? idList({ ...(p.legacyShow ?? {}), ...(showIds ?? {}) }) : [];
  const file = p.files[0] ? `fil-stien «…/${tail(p.files[0])}»` : null;
  if (!own.length && !show.length && !file) return 'Plex har verken IMDb-, TMDB- eller TVDB-ID eller fil-sti for elementet. Bruk «Fiks match» i Plex.';
  const tried: string[] = [];
  if (p.kind === 'movie') tried.push(own.length ? `ingen film med ${own.join(' / ')}` : 'Plex har ingen ID-er for filmen');
  else {
    if (own.length) tried.push(`ingen episode med ${own.join(' / ')}`);
    tried.push(show.length ? `ingen serie med ${show.join(' / ')} som har S${String(p.season ?? 0).padStart(2, '0')}E${String(p.episode ?? 0).padStart(2, '0')}` : 'Plex har ingen ID-er for serien');
  }
  if (file) tried.push(`${file} er ukjent`);
  return `Finnes ikke i Skjold-biblioteket: ${tried.join(', ')}.`;
}

interface Verdict {
  status: CompareStatus;
  statusText: string;
  note: string | null;
}

/** Hva synken gjør med elementet, og hvorfor (samme regler som decide.ts). */
export function verdict(o: { plex: WatchState; skjold: WatchState; plexSnap: WatchState | null; skjoldSnap: WatchState | null; direction: Direction }): Verdict {
  const d = decide(o);
  const first = !o.plexSnap || !o.skjoldSnap;
  if (d.action === 'to-skjold') {
    return { status: 'pending', statusText: 'Venter på synk', note: `Plex vinner: «${describe(d.target, o.skjold, d.rewatch)}» sendes til Skjold ved neste synk.` };
  }
  if (d.action === 'skip' && d.winner === 'plex') {
    return { status: 'blocked', statusText: 'Plex vinner ikke fordi retningen er «Bare til Plex»', note: 'Endringen i Plex sendes når retningen er «Begge veier» eller «Bare fra Plex».' };
  }
  if (sameState(o.plex, o.skjold) && (d.action === 'none' || d.action === 'record')) {
    return { status: 'same', statusText: 'Likt', note: null };
  }
  const why =
    !first && o.plexSnap && o.skjoldSnap && sameState(o.plex, o.plexSnap) && o.plex.count <= o.plexSnap.count
      ? 'bare Skjold er endret siden forrige synk'
      : empty(o.plex)
        ? 'Plex ikke har noe for elementet, men Skjold har'
        : `Skjold er nyere (sist sett ${day(o.skjold.at)} i Skjold, ${day(o.plex.at)} i Plex)`;
  if (d.action === 'to-plex') return { status: 'blocked', statusText: `Plex vinner ikke fordi ${why}`, note: `«${describe(d.target, o.plex, d.rewatch)}» sendes til Plex ved neste synk.` };
  if (d.action === 'skip') return { status: 'blocked', statusText: `Plex vinner ikke fordi ${why}`, note: 'Retningen «Bare fra Plex» stopper sendingen til Plex, så sidene blir ulike.' };
  // Ingen av sidene er endret siden forrige synk, men de er ulike: det som ble husket, stemmer ikke med Plex og Skjold
  const remembered = o.plexSnap && o.skjoldSnap ? `Husket fra forrige synk: Plex «${describe(o.plexSnap, o.plexSnap, false)}», Skjold «${describe(o.skjoldSnap, o.skjoldSnap, false)}». ` : '';
  return {
    status: 'blocked',
    statusText: 'Plex vinner ikke fordi ingen av sidene er endret siden forrige synk',
    note: `${remembered}«Synk dette» glemmer det som er husket og sammenligner på nytt.`,
  };
}

/** Hvorfor et matchet element ikke vises i «Fortsett å se» i Skjold. */
function homeNote(kind: 'movie' | 'episode', plex: WatchState, sk: WatchState, cutoffMs: number, cwWeeks: number, status: CompareStatus): string {
  if (sk.played && !(sk.posMs > 10_000)) return 'Sett i Skjold – sette elementer står ikke i «Fortsett å se».';
  if (sk.posMs > 10_000) {
    if (sk.at && sk.at < cutoffMs) return `Vises ikke i «Fortsett å se» i Skjold: sist sett ${day(sk.at)} er eldre enn ${cwWeeks} uker (Innstillinger › Biblioteker).`;
    return 'Påbegynt i Skjold, men ikke blant de 100 nyeste påbegynte.';
  }
  if (kind === 'episode' && empty(plex)) {
    return status === 'same'
      ? 'Neste episode i Plex, men ikke i «Neste episode» i Skjold: forrige episode er ikke sett i Skjold, mangler «sist sett», eller den er eldre enn ett år.'
      : 'Neste episode i Plex – kommer i Skjold når forrige episode er synket.';
  }
  return status === 'pending' ? 'Kommer i «Fortsett å se» i Skjold når elementet er synket.' : 'Vises ikke i «Fortsett å se» i Skjold.';
}

/** Plex' «Fortsett å se» for profilen, sammenlignet med Skjold. */
export async function comparePlex(userId: string, limit = 30): Promise<CompareResult> {
  const user = linkedUser(userId);
  if (!user) throw new PlexError('Profilen er ikke koblet til en Plex-bruker', 404);
  return withPlexUser(user, (u, token) => compareWith(u, token, limit));
}

async function compareWith(user: PlexUserRow, token: string, limit: number): Promise<CompareResult> {
  const s = getSettings();
  const cw = await plexContinueWatching(token, limit);
  const keys = cw.items.map((m) => String(m.ratingKey));
  const meta = await plexMetadata(token, keys);
  const plexItems = cw.items
    .map((m) => ({ raw: meta.get(String(m.ratingKey)) ?? m, cw: m }))
    .map((x) => ({ ...x, item: plexItem(x.raw) }))
    .filter((x): x is { raw: any; cw: any; item: PlexItem } => !!x.item);

  // Matching: lagrede koblinger først; resten prøves mot hele Skjold-biblioteket (bare når noe mangler)
  const links = new Map(plexItems.map((x) => [x.item.ratingKey, linkByKey(x.item.ratingKey)]));
  const unlinked = plexItems.filter((x) => !links.get(x.item.ratingKey));
  let ix: JfIndex | null = null;
  const showIds = new Map<string, ProviderIds>();
  if (unlinked.length) {
    ix = buildJfIndex(await listJf({ types: 'Movie,Episode,Series' }));
    const showKeys = [...new Set(unlinked.map((x) => x.item.showKey).filter((k): k is string => !!k))];
    if (showKeys.length) for (const [k, m] of await plexMetadata(token, showKeys)) showIds.set(k, parseGuids(m).ids);
  }
  const matched = new Map<string, { jfId: string; by: string; saved: boolean }>();
  for (const x of plexItems) {
    const l = links.get(x.item.ratingKey);
    if (l) matched.set(x.item.ratingKey, { jfId: l.jf_id, by: l.matched_by, saved: true });
    else if (ix) {
      const m = matchItem(x.item, ix, showIds);
      if (m) matched.set(x.item.ratingKey, { jfId: m.id, by: m.by, saved: false });
    }
  }

  // Skjold: tilstanden og plakaten for de matchede, og hva som står i «Fortsett å se» / «Neste episode»
  const builtin = !engineActive();
  const jfUid = builtin ? '' : await jfUser(user.user_id);
  const jfIds = [...new Set([...matched.values()].map((m) => m.jfId))];
  const dtos = new Map<string, any>();
  for (let i = 0; !builtin && i < jfIds.length; i += 100) {
    const r = await jf<{ Items: any[] }>('GET', '/Items', {
      query: { userId: jfUid, ids: jfIds.slice(i, i + 100).join(','), fields: LIST_FIELDS, enableImageTypes: IMAGE_TYPES, imageTypeLimit: 1, enableUserData: true },
    });
    for (const d of r.Items ?? []) dtos.set(String(d.Id), d);
  }
  const base = { userId: jfUid, enableImages: false, enableTotalRecordCount: false, limit: 100 };
  const [resume, nextUp] = builtin ? [{ Items: [] }, { Items: [] }] as const : await Promise.all([
    jf<{ Items: any[] }>('GET', '/UserItems/Resume', { query: { ...base, mediaTypes: 'Video' } }).catch(() => ({ Items: [] as any[] })),
    jf<{ Items: any[] }>('GET', '/Shows/NextUp', {
      query: { ...base, enableResumable: false, enableRewatching: false, disableFirstEpisode: true, nextUpDateCutoff: new Date(Date.now() - 365 * 86_400_000).toISOString() },
    }).catch(() => ({ Items: [] as any[] })),
  ]);
  const cutoff = cwCutoff(s);
  const cutoffMs = Date.parse(cutoff);
  const inResume = new Set((resume.Items ?? []).filter((d) => !d.UserData?.LastPlayedDate || jfState(d.UserData).at >= cutoffMs).map((d) => String(d.Id)));
  const inNextUp = new Set((nextUp.Items ?? []).map((d) => String(d.Id)));

  if (builtin) {
    const rows = home(user.user_id);
    for (const it of [...rows.continueWatching, ...rows.nextUp]) inResume.add(it.id);
  }
  const items: CompareItem[] = plexItems.map(({ raw, cw: hub, item }) => {
    const p = item.state;
    const m = matched.get(item.ratingKey) ?? null;
    const dto = m ? dtos.get(m.jfId) : undefined;
    const local = builtin && m ? getItem(m.jfId) : undefined;
    const sk = local ? localState(user.user_id, local.id) : dto ? jfState(dto.UserData ?? {}) : null;
    const sum = local ? localSummary(local, user.user_id) : dto ? summary(dto) : null;
    const out: CompareItem = {
      ratingKey: item.ratingKey,
      kind: item.kind,
      title: item.title,
      name: item.kind === 'episode' ? String(raw.title ?? '') || null : null,
      showTitle: item.kind === 'episode' ? String(raw.grandparentTitle ?? '') || null : null,
      season: item.season ?? null,
      episode: item.episode ?? null,
      posterUrl: sum ? (item.kind === 'episode' ? sum.thumbUrl ?? sum.posterUrl : sum.posterUrl) : null,
      plex: { played: p.played, posMs: p.posMs, durationMs: Number(raw.duration ?? hub.duration) || null, count: p.count, lastViewedAt: iso(p.at) },
      match: m ? { jfId: m.jfId, by: m.by, byLabel: BY_LABEL[m.by] ?? m.by, saved: m.saved } : null,
      reason: null,
      skjold: sk ? { played: sk.played, posMs: sk.posMs, count: sk.count, lastPlayedAt: iso(sk.at), inHome: !!m && (inResume.has(m.jfId) || inNextUp.has(m.jfId)) } : null,
      status: 'unmatched',
      statusText: 'Ikke matchet',
      note: null,
    };
    if (!m) {
      out.reason = unmatchedReason(item, item.showKey ? showIds.get(item.showKey) : undefined);
      return out;
    }
    if (!sk) {
      out.reason = 'Koblingen peker på et element som ikke finnes i Skjold lenger. Neste fulle synk matcher på nytt.';
      return out;
    }
    if (!m.saved) {
      return { ...out, status: 'pending', statusText: 'Venter på synk', note: `Finnes i Skjold (${BY_LABEL[m.by] ?? m.by}), men er ikke koblet ennå. Neste synk (eller «Synk dette») kobler og synker det.` };
    }
    const v = verdict({
      plex: p, skjold: sk, plexSnap: snapshot(user.user_id, item.ratingKey, 'plex'), skjoldSnap: snapshot(user.user_id, item.ratingKey, 'skjold'), direction: s.plexDirection,
    });
    Object.assign(out, v);
    if (!out.skjold!.inHome) out.note = [v.note, homeNote(item.kind, p, sk, cutoffMs, s.cwWeeks, v.status)].filter(Boolean).join(' ');
    return out;
  });

  const username = get<{ username: string }>('SELECT username FROM users WHERE id = ?', user.user_id)?.username ?? '';
  return {
    userId: user.user_id,
    username,
    plexUser: user.plex_title,
    isMain: !!user.is_main,
    source: cw.source,
    direction: s.plexDirection,
    cwWeeks: s.cwWeeks,
    fetchedAt: new Date().toISOString(),
    items,
  };
}
