import { Platform, Share as RNShare } from 'react-native';
import { router } from 'expo-router';
import { api } from './api';
import { choose, confirm, prompt } from './components/Dialog';
import { pickFolder } from './components/FolderPicker';
import { canPreview, kindOf } from './core/filetype';
import { baseName, joinPath, nameError, parentPath } from './core/paths';
import type { Entry } from './core/types';
import { isOffline, localUri, makeOffline, offlineSupported, removeOffline } from './offline';
import { selected, toast } from './store';
import { enqueue, pickFiles, pickPhotos, takePhoto } from './uploads';

// Det du kan gjøre med en fil eller mappe. Brukes av lista, forhåndsvisningen og høyre kolonne på iPad.

/** Oppføringer vi har sett, så forhåndsvisningen kan vises med en gang (før /api/files/info svarer). */
export const seen = new Map<string, Entry>();
export function remember(list: Entry[]) { for (const e of list) seen.set(e.id, e); }

const isMine = (e: Entry) => !e.owner || e.owner.id === api.user?.id;

/** Åpne: mapper i lista, filer i forhåndsvisningen (eller i høyre kolonne når `inline`). */
export function openEntry(e: Entry, opts: { inline?: boolean } = {}) {
  seen.set(e.id, e);
  if (e.type === 'folder') {
    selected.set(null);
    const params: Record<string, string> = isMine(e) ? { path: e.path } : { id: e.id, name: e.name };
    router.push({ pathname: '/', params });
    return;
  }
  if (opts.inline) { selected.set(e); return; }
  router.push({ pathname: '/fil', params: { id: e.id } });
}

export async function rename(e: Entry) {
  const name = await prompt('Gi nytt navn', { initial: e.name, ok: 'Lagre', placeholder: 'Navn' });
  if (!name || name === e.name) return;
  const err = nameError(name);
  if (err) { toast(err); return; }
  try {
    await api.client.rename(isMine(e) ? e.path : { id: e.id }, name);
    api.changed();
    toast('Nytt navn lagret');
  } catch (x) { toast((x as Error).message); }
}

/** Mappefargene (samme som i web-appen). */
export const FOLDER_COLORS: { name: string; color: string | null }[] = [
  { name: 'Standard', color: null }, { name: 'Korall', color: '#e0705a' }, { name: 'Gull', color: '#f0c46a' },
  { name: 'Grønn', color: '#5fb3a1' }, { name: 'Blå', color: '#7a8cff' }, { name: 'Lilla', color: '#b04a9a' },
  { name: 'Rosa', color: '#e88aa8' }, { name: 'Hav', color: '#5aa9c8' }, { name: 'Oliven', color: '#a3b86c' },
  { name: 'Leire', color: '#b07a5a' }, { name: 'Skifer', color: '#6f7a86' },
];

export async function setColor(e: Entry) {
  const v = await choose(`Farge på «${e.name}»`, FOLDER_COLORS.map((c) => ({ value: c.color ?? '', label: c.name + ((e.color ?? null) === c.color ? ' ✓' : ''), icon: 'folder' as const })));
  if (v === null || v === undefined) return;
  try {
    await api.client.setColor(isMine(e) ? e.path : { id: e.id }, v || null);
    api.changed();
    toast('Fargen er endret');
  } catch (x) { toast((x as Error).message); }
}

export async function move(e: Entry) {
  const to = await pickFolder({ title: `Flytt «${e.name}»`, exclude: e.type === 'folder' ? e.path : undefined, start: parentPath(e.path) });
  if (to === null || to === parentPath(e.path)) return;
  try {
    await api.client.move(e.path, joinPath(to, e.name));
    api.changed();
    toast(`Flyttet til ${to === '/' ? 'Min Drive' : baseName(to)}`);
  } catch (x) { toast((x as Error).message); }
}

export async function copy(e: Entry) {
  const to = await pickFolder({ title: `Lag kopi av «${e.name}»`, start: parentPath(e.path), ok: 'Kopier hit' });
  if (to === null) return;
  const name = to === parentPath(e.path) ? copyName(e.name) : e.name;
  try { await api.client.copy(isMine(e) ? e.path : { id: e.id }, joinPath(to, name)); api.changed(); toast('Kopi laget'); } catch (x) { toast((x as Error).message); }
}

export function copyName(name: string) {
  const i = name.lastIndexOf('.');
  return i > 0 ? `${name.slice(0, i)} (kopi)${name.slice(i)}` : `${name} (kopi)`;
}

export async function remove(e: Entry) {
  const ok = await confirm(`Flytte «${e.name}» til papirkurven?`, 'Du kan gjenopprette den fra papirkurven i 30 dager.', { ok: 'Flytt til papirkurven', danger: true });
  if (!ok) return;
  try {
    await api.client.remove(isMine(e) ? e.path : { id: e.id });
    if (isOffline(e.path)) await removeOffline(e.path);
    if (selected.get()?.id === e.id) selected.set(null);
    api.changed();
    toast('Flyttet til papirkurven');
  } catch (x) { toast((x as Error).message); }
}

export async function toggleStar(e: Entry) {
  try {
    await api.client.star(isMine(e) ? e.path : { id: e.id }, !e.starred);
    if (selected.get()?.id === e.id) selected.set({ ...e, starred: !e.starred });
    api.changed();
    toast(e.starred ? 'Fjernet stjerne' : 'Stjernemerket');
  } catch (x) { toast((x as Error).message); }
}

/** Lag en del-lenke og åpne systemets delingsark. */
export async function shareLink(e: Entry) {
  try {
    const existing = (await api.client.shares(e.path).catch(() => [])).find((s) => s.kind === 'link' && !s.expires_at);
    const s = existing ?? (await api.client.createLink(e.path));
    const url = api.client.shareUrl(s);
    if (Platform.OS === 'web') {
      if (typeof navigator !== 'undefined' && 'share' in navigator) await (navigator as Navigator).share({ title: e.name, url }).catch(() => undefined);
      else { await (navigator as Navigator).clipboard?.writeText(url); toast('Lenken er kopiert'); }
    } else {
      await RNShare.share(Platform.OS === 'ios' ? { url, title: e.name } : { message: url, title: e.name });
    }
    api.changed();
  } catch (x) { toast((x as Error).message); }
}

/** Last ned og send filen videre («Åpne i …», «Arkiver i Filer»). */
export async function sendTo(e: Entry) {
  if (Platform.OS === 'web') {
    window.open(api.client.downloadUrl(isMine(e) ? e.path : { id: e.id }), '_blank');
    return;
  }
  try {
    const uri = await localCopy(e);
    const Sharing = await import('expo-sharing');
    await Sharing.shareAsync(uri, { mimeType: e.mime, dialogTitle: e.name });
  } catch (x) { toast((x as Error).message); }
}

/** En lokal kopi av filen: den offline-lagrede hvis den finnes, ellers lastes den ned til cache. */
export async function localCopy(e: Entry): Promise<string> {
  const off = localUri(e);
  if (off) return off;
  const { Directory, File, Paths } = await import('expo-file-system');
  const d = new Directory(Paths.cache, 'vis', e.id);
  if (!d.exists) d.create({ intermediates: true });
  const f = new File(d, e.name);
  if (f.exists && f.size === e.size) return f.uri;
  const got = await File.downloadFileAsync(api.client.downloadUrl({ id: e.id }), f, { headers: api.client.authHeaders, idempotent: true });
  return got.uri;
}

/** Vis filen med systemets visning (Quick Look på iPhone/iPad, en app på Android). */
export async function systemPreview(e: Entry) {
  try {
    const { File } = await import('expo-file-system');
    const f = new File(await localCopy(e));
    if (await File.canPreview(f).catch(() => false)) await File.preview(f, { title: e.name, mimeType: e.mime });
    else await sendTo(e);
  } catch (x) { toast((x as Error).message); }
}

export async function toggleOffline(e: Entry) {
  if (isOffline(e.path)) { await removeOffline(e.path); toast('Ikke lenger offline'); }
  else await makeOffline(e);
}

/** Menyen for en fil eller mappe. */
export async function showActions(e: Entry, opts: { inline?: boolean } = {}) {
  const mine = isMine(e);
  const kind = kindOf(e);
  const choices = [
    e.type === 'file' && canPreview(kind) ? { value: 'open', label: 'Vis', icon: 'eye' as const } : null,
    e.type === 'folder' ? { value: 'open', label: 'Åpne', icon: 'folder' as const } : null,
    mine ? { value: 'share', label: 'Del lenke', icon: 'link' as const } : null,
    e.type === 'file' ? { value: 'send', label: Platform.OS === 'web' ? 'Last ned' : 'Send til / åpne i …', icon: 'share' as const } : null,
    mine ? { value: 'star', label: e.starred ? 'Fjern stjerne' : 'Stjernemerk', icon: 'star' as const } : null,
    mine && offlineSupported ? { value: 'offline', label: isOffline(e.path) ? 'Fjern fra offline' : 'Tilgjengelig offline', icon: (isOffline(e.path) ? 'offlineOn' : 'offline') as 'offline' } : null,
    mine ? { value: 'rename', label: 'Gi nytt navn', icon: 'edit' as const } : null,
    mine && e.type === 'folder' ? { value: 'color', label: 'Endre farge', icon: 'folder' as const } : null,
    mine ? { value: 'move', label: 'Flytt', icon: 'move' as const } : null,
    mine ? { value: 'copy', label: 'Lag kopi', icon: 'copy' as const } : null,
    mine ? { value: 'delete', label: 'Flytt til papirkurven', icon: 'trash' as const } : null,
  ].filter(Boolean) as { value: string; label: string; icon: 'eye' }[];
  const v = await choose(e.name, choices);
  switch (v) {
    case 'open': openEntry(e, opts); break;
    case 'share': await shareLink(e); break;
    case 'send': await sendTo(e); break;
    case 'star': await toggleStar(e); break;
    case 'offline': await toggleOffline(e); break;
    case 'rename': await rename(e); break;
    case 'color': await setColor(e); break;
    case 'move': await move(e); break;
    case 'copy': await copy(e); break;
    case 'delete': await remove(e); break;
    default: break;
  }
}

export async function newFolder(dir: string) {
  const name = await prompt('Ny mappe', { ok: 'Lag mappe', placeholder: 'Navn på mappen', initial: 'Ny mappe' });
  if (!name) return;
  const err = nameError(name);
  if (err) { toast(err); return; }
  try { await api.client.mkdir(joinPath(dir, name)); api.changed(); toast('Mappen er laget'); } catch (x) { toast((x as Error).message); }
}

/** «+»-knappen: last opp fra bilder, kamera eller filer, eller lag en mappe. */
export async function addMenu(dir: string) {
  const v = await choose('Legg til', [
    { value: 'photos', label: 'Bilder og videoer', icon: 'image' },
    ...(Platform.OS !== 'web' ? [{ value: 'camera', label: 'Ta bilde eller video', icon: 'camera' as const }] : []),
    { value: 'files', label: 'Filer', icon: 'file' },
    { value: 'folder', label: 'Ny mappe', icon: 'folderPlus' },
  ], dir === '/' ? 'Til Min Drive' : `Til ${baseName(dir)}`);
  try {
    if (v === 'photos') enqueue(dir, await pickPhotos());
    else if (v === 'camera') enqueue(dir, await takePhoto());
    else if (v === 'files') enqueue(dir, await pickFiles());
    else if (v === 'folder') await newFolder(dir);
  } catch (x) { toast((x as Error).message); }
}
