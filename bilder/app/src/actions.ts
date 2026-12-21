import { Platform, Share } from 'react-native';
import { router } from 'expo-router';
import { api } from './api';
import { choose, confirm, prompt } from './components/Dialog';
import { apneDelArk } from './components/DelArk';
import { delFiler } from './delFiler';
import { plural } from './format';
import { toast } from './store';
import { kanSlaSammen } from './stablerLogikk';
import type { Asset } from './types';

// Handlingene på ett eller flere bilder: favoritt, arkiv, slett, legg i album, del (filene eller en lenke) og last ned.

export async function toggleFavorite(ids: string[], allFavorite: boolean) {
  try {
    await api.updateAssets(ids, { is_favorite: !allFavorite });
    toast(allFavorite ? 'Fjernet fra favoritter' : ids.length > 1 ? `${plural(ids.length, 'bilde', 'bilder')} lagt i favoritter` : 'Lagt i favoritter');
  } catch (e) { toast((e as Error).message); }
}

export async function archive(ids: string[], unarchive = false) {
  try {
    await api.updateAssets(ids, { is_archived: !unarchive });
    toast(unarchive ? 'Tatt ut av arkivet' : `${plural(ids.length, 'bilde', 'bilder')} arkivert`);
    return true;
  } catch (e) { toast((e as Error).message); return false; }
}

export async function trash(ids: string[]): Promise<boolean> {
  const ok = await confirm(
    ids.length > 1 ? `Flytte ${ids.length} bilder til papirkurven?` : 'Flytte til papirkurven?',
    'Du finner dem i Bibliotek → Papirkurv i 30 dager.',
    { materialIcon: 'delete', ok: 'Flytt til papirkurven', danger: true },
  );
  if (!ok) return false;
  try {
    await api.trashAssets(ids);
    toast(`${plural(ids.length, 'bilde', 'bilder')} i papirkurven`);
    return true;
  } catch (e) { toast((e as Error).message); return false; }
}

/**
 * «Slå sammen»: de valgte bildene blir én stabel (bare forsidebildet vises i tidslinjen). Bilder som allerede er en
 * stabel, tar hele stabelen med. Ingen bilder endres eller slettes.
 */
export async function slaSammen(ids: string[], finn: (id: string) => Pick<Asset, 'type'> | undefined): Promise<boolean> {
  if (!kanSlaSammen(ids, finn)) { toast('Velg minst to bilder (ikke videoer).'); return false; }
  try {
    const s = await api.createStack(ids);
    toast(`${plural(s.count, 'bilde', 'bilder')} slått sammen til én stabel`);
    return true;
  } catch (e) { toast((e as Error).message); return false; }
}

export async function addToAlbum(ids: string[]): Promise<boolean> {
  let albums: Awaited<ReturnType<typeof api.albums>> = [];
  try { albums = await api.albums(); } catch { /* lag nytt likevel */ }
  const pickId = await choose(
    'Legg i album',
    [{ value: '__nytt', label: 'Nytt album …', icon: 'plus' }, ...albums.map((a) => ({ value: a.id, label: a.name, icon: 'album' as const, subtitle: plural(a.count, 'bilde', 'bilder') }))],
  );
  if (!pickId) return false;
  return leggIValgtAlbum(ids, pickId, albums);
}

export async function leggIValgtAlbum(ids: string[], pickId: string, albums: Awaited<ReturnType<typeof api.albums>>) {
  try {
    if (pickId === '__nytt') {
      const name = await prompt('Nytt album', { materialIcon: 'add_photo_alternate', placeholder: 'Navn på albumet', ok: 'Lag album' });
      if (!name) return false;
      await api.createAlbum(name, ids);
      toast(`La ${plural(ids.length, 'bilde', 'bilder')} i «${name}»`);
    } else {
      await api.addToAlbum(pickId, ids);
      toast(`La ${plural(ids.length, 'bilde', 'bilder')} i «${albums.find((a) => a.id === pickId)?.name ?? 'albumet'}»`);
    }
    return true;
  } catch (e) { toast((e as Error).message); return false; }
}

/** Del en adresse: systemets delingsark på telefon, Web Share eller utklippstavlen i nettleseren. */
export async function shareUrl(url: string, title = 'Skjold Bilder') {
  if (Platform.OS === 'web') {
    const nav = globalThis.navigator as Navigator | undefined;
    if (nav?.share) {
      try { await nav.share({ title, url }); return; } catch { /* avbrutt: kopier i stedet */ }
    }
    try { await nav?.clipboard?.writeText(url); toast('Lenken er kopiert'); } catch { toast(url); }
    return;
  }
  await Share.share(Platform.OS === 'ios' ? { url, title } : { message: url, title });
}

/**
 * «Del»: arket med «Del med en person» øverst (e-post) og delingen av filene og lenken under (components/DelArk.tsx).
 */
export function shareAssets(ids: string[]) {
  if (!ids.length) return;
  if (Platform.OS !== 'ios') return apneDelArk({ ids });
  void delFiler(ids).then(svar => {
    if (svar === 'skjold' || svar === 'lenke' || svar === 'feil') apneDelArk({ ids });
  });
}

/**
 * «Send bildene …» i Del-arket: selve bilde- og videofilene i full kvalitet (AirPlay, «Arkiver bilde», AirDrop,
 * Meldinger …), se delFiler.ts. Eldre bygg uten delingsmodulen deler flere bilder som lenke, slik som før.
 */
export async function sendFiler(ids: string[]) {
  const svar = await delFiler(ids);
  if (svar === 'skjold') apneDelArk({ ids });
  else if (svar === 'lenke') await shareLink(ids);
}

/** «Del lenke»: en delt lenke til bildene (åpnes i nettleseren, uten konto). */
export async function shareLink(ids: string[]) {
  try {
    const link = await api.createSharedLink({ asset_ids: ids });
    await shareUrl(api.shareUrl(link), ids.length > 1 ? `${ids.length} bilder` : 'Bilde');
  } catch (e) { toast((e as Error).message); }
}

export async function shareAlbum(albumId: string, name: string) {
  try {
    const link = await api.createSharedLink({ album_id: albumId });
    await shareUrl(api.shareUrl(link), name);
  } catch (e) { toast((e as Error).message); }
}

/** Last ned originalen: til bildebiblioteket på telefonen, som fil i nettleseren. */
export async function download(id: string, fileName?: string | null) {
  const url = api.fileUrl(id, 'original');
  if (Platform.OS === 'web') {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName ?? '';
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ML = require('expo-media-library/legacy') as typeof import('expo-media-library/legacy');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const FS = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
    const perm = await ML.requestPermissionsAsync(true);
    if (!perm.granted) { toast('Gi Skjold Bilder lov til å lagre i Bilder (Innstillinger).'); return; }
    toast('Laster ned …');
    const target = `${FS.cacheDirectory}${fileName ?? `${id}.jpg`}`;
    // FOREGROUND: bakgrunnsøkten i expo-file-system krasjer på iOS 27 (se backup/engine.ts).
    const res = await FS.downloadAsync(url, target, { headers: api.authHeaders, sessionType: FS.FileSystemSessionType.FOREGROUND });
    if (res.status >= 400) throw new Error(`Serveren svarte ${res.status}.`);
    await ML.saveToLibraryAsync(res.uri);
    toast('Lagret i bildebiblioteket');
  } catch (e) { toast((e as Error).message); }
}

/** Last ned flere originaler til bildebiblioteket (én om gangen). */
export async function downloadMany(ids: string[]) {
  if (ids.length === 1) return download(ids[0]!);
  if (Platform.OS === 'web') { for (const id of ids) await download(id); return; }
  if (!(await confirm(`Lagre ${plural(ids.length, 'bilde', 'bilder')} i bildebiblioteket?`, undefined, { ok: 'Last ned' }))) return;
  for (const id of ids) await download(id);
}

/** Spør om et navn, lag albumet og åpne det. */
export async function createAlbum(ids: string[] = []) {
  const name = await prompt('Nytt album', { materialIcon: 'add_photo_alternate', placeholder: 'Navn på albumet', ok: 'Lag album' });
  if (!name) return;
  try {
    const a = await api.createAlbum(name, ids);
    router.push(`/album/${encodeURIComponent(a.id)}` as never);
  } catch (e) { toast((e as Error).message); }
}
