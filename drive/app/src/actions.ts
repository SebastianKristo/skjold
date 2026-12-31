import { Platform, Share as RNShare } from 'react-native';
import * as Linking from 'expo-linking';
import { lesSnarveiSvar, snarveiApp } from './core/snarvei';
import { router } from 'expo-router';
import { api } from './api';
import { choose, confirm, prompt } from './components/Dialog';
import { pickFolder } from './components/FolderPicker';
import { nyMappe } from './nyMappe';
import { baseName, joinPath, nameError, parentPath } from './core/paths';
import { FOLDER_COLORS, LABELS } from './core/color';
import type { Entry, LabelKey, Project } from './core/types';
import { isOffline, localUri, makeOffline, offlineSupported, removeOffline } from './offline';
import { selected, toast } from './store';
import { forHver } from './utvalg';
import { enqueue, pagesToPdf, scanPages, sendTilInnboks, stamp } from './uploads';
import { hentKontor, kanÅpnes, åpneIKontor } from './kontor';

// Det du kan gjøre med en fil eller mappe. Brukes av lista, forhåndsvisningen og høyre kolonne på iPad.

/** Oppføringer vi har sett, så forhåndsvisningen kan vises med en gang (før /api/files/info svarer). */
export const seen = new Map<string, Entry>();
export function remember(list: Entry[]) { for (const e of list) seen.set(e.id, e); }

export const isMine = (e: Entry) => !e.owner || e.owner.id === api.user?.id;

/** Åpne: mapper i lista, filer i forhåndsvisningen (eller i høyre kolonne når `inline`). */
export function openEntry(e: Entry, opts: { inline?: boolean } = {}) {
  seen.set(e.id, e);
  if (e.type === 'folder') {
    selected.set(null);
    const params: Record<string, string> = isMine(e) ? { path: e.path } : { id: e.id, name: e.name };
    router.push({ pathname: '/filer', params });
    return;
  }
  // Dokument, Regneark og Presentasjon: rett til Skjold Kontor når det er satt opp på serveren.
  if (kanÅpnes(e)) { void åpneIKontor(e); return; }
  void hentKontor();
  if (snarveiApp(e)) { void openSnarvei(e); return; }
  if (opts.inline) { selected.set(e); return; }
  router.push({ pathname: '/fil', params: { id: e.id } });
}

/** Snarvei til Skriv eller Notat: åpne dokumentet i appen (nettleseren, eller appen selv hvis den tar adressen). */
export async function openSnarvei(e: Entry) {
  try {
    const s = lesSnarveiSvar(await api.client.snarvei(e.id));
    if (!s) { toast('Snarveien har en ugyldig adresse'); return; }
    if (!s.kjent && !(await confirm(`Åpne ${new URL(s.url).host}?`, `Adressen er ikke en ${s.produkt}-server som Drive kjenner.`))) return;
    await Linking.openURL(s.url);
  } catch (err) {
    toast(err instanceof Error ? err.message : 'Kunne ikke åpne dokumentet');
  }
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

/** Mappefarge (v1.2). null gir standardfargen. Gir false når serveren ikke lagret den. */
export async function setColor(e: Entry, color: string | null): Promise<boolean> {
  try {
    await api.client.setColor(isMine(e) ? e.path : { id: e.id }, color);
    api.changed();
    return true;
  } catch (x) { toast((x as Error).message); return false; }
}

/** Etiketter (v1.2). */
export async function setLabels(e: Entry, labels: LabelKey[]): Promise<boolean> {
  try {
    await api.client.patch(isMine(e) ? e.path : { id: e.id }, { labels });
    api.changed();
    return true;
  } catch (x) { toast((x as Error).message); return false; }
}

/** Fest på Hjem, eller løsne (v1.2). */
export async function setPinned(e: Entry, on: boolean): Promise<boolean> {
  try {
    await api.client.pin(e.id, on);
    api.changed();
    toast(on ? 'Festet på Hjem' : 'Løsnet fra Hjem');
    return true;
  } catch (x) { toast((x as Error).message); return false; }
}

/** Nytt prosjekt, eventuelt med noen filer i. Gir prosjektet, eller null hvis brukeren avbrøt. */
export async function newProject(ids: string[] = []): Promise<Project | null> {
  const name = await prompt('Nytt prosjekt', { ok: 'Lag prosjekt', placeholder: 'Navn på prosjektet', text: 'Et prosjekt samler filer og mapper fra hvor som helst, uten å flytte dem.' });
  if (!name) return null;
  const color = await choose('Farge', FOLDER_COLORS.filter((c) => c.color).map((c) => ({ value: c.color!, label: c.name, icon: 'project' as const, color: c.color! })));
  try {
    const p = await api.client.createProject({ name, color: color || null, ids: ids.length ? ids : undefined });
    api.changed();
    toast(ids.length ? `La ${ids.length === 1 ? 'det' : ids.length + ' elementer'} i «${p.name}»` : 'Prosjektet er laget');
    return p;
  } catch (x) { toast((x as Error).message); return null; }
}

/** Legg i et prosjekt: velg et av mine, eller lag et nytt. Gir false ved avbrudd og feil, så markeringen kan beholdes. */
export async function addToProject(list: Entry[]): Promise<boolean> {
  if (!list.length) return false;
  let projects: Project[] = [];
  try { projects = await api.client.projects(); } catch (x) { toast((x as Error).message); return false; }
  const v = await choose('Legg i prosjekt', [
    ...projects.map((p) => ({ value: p.id, label: p.name, subtitle: `${p.file_count} ${p.file_count === 1 ? 'element' : 'elementer'}`, icon: 'project' as const, color: p.color ?? undefined })),
    { value: '__ny', label: 'Nytt prosjekt …', icon: 'plus' as const },
  ], list.length === 1 ? `«${list[0].name}»` : `${list.length} elementer`);
  if (!v) return false;
  if (v === '__ny') return Boolean(await newProject(list.map((e) => e.id)));
  try {
    await api.client.addToProject(v, list.map((e) => e.id));
    api.changed();
    toast(`Lagt i «${projects.find((p) => p.id === v)?.name ?? 'prosjektet'}»`);
    return true;
  } catch (x) { toast((x as Error).message); return false; }
}

// ---------- Flere på en gang (flervalg) ----------

export async function removeMany(list: Entry[]): Promise<boolean> {
  const mine = list.filter(isMine);
  if (!mine.length) return false;
  if (!(await confirm(`Flytte ${mine.length === 1 ? `«${mine[0].name}»` : `${mine.length} elementer`} til papirkurven?`, 'Du kan gjenopprette fra papirkurven i 30 dager.', { ok: 'Flytt til papirkurven', danger: true }))) return false;
  try {
    await api.client.remove(mine.map((e) => e.id));
    for (const e of mine) if (isOffline(e.path)) await removeOffline(e.path);
    api.changed();
    toast(mine.length === 1 ? 'Flyttet til papirkurven' : `${mine.length} elementer flyttet til papirkurven`);
    return true;
  } catch (x) { toast((x as Error).message); return false; }
}

export async function moveMany(list: Entry[]): Promise<boolean> {
  const mine = list.filter(isMine);
  if (!mine.length) return false;
  if (mine.length === 1) return move(mine[0]);
  const to = await pickFolder({ title: `Flytt ${mine.length} elementer`, start: parentPath(mine[0].path) });
  if (to === null) return false;
  const flyttes = mine.filter((e) => parentPath(e.path) !== to && !(e.type === 'folder' && (to === e.path || to.startsWith(e.path + '/'))));
  if (!flyttes.length) { toast('Ingenting å flytte hit'); return false; }
  const { ok, feil } = await forHver(flyttes, (e) => api.client.move(e.path, joinPath(to, e.name)));
  api.changed();
  toast(feil ? `Flyttet ${ok} av ${flyttes.length}. ${feil}` : `Flyttet ${ok} til ${to === '/' ? 'Min Drive' : baseName(to)}`);
  return !feil;
}

export async function starMany(list: Entry[]): Promise<boolean> {
  const mine = list.filter(isMine);
  const on = mine.some((e) => !e.starred);
  const { ok, feil } = await forHver(mine, (e) => api.client.star(e.path, on));
  api.changed();
  toast(feil ? `Endret ${ok} av ${mine.length}. ${feil}` : on ? 'Stjernemerket' : 'Fjernet stjerne');
  return !feil;
}

/** Legg til en etikett på alle (eller fjern den hvis alle har den). */
export async function labelMany(list: Entry[]): Promise<boolean> {
  const mine = list.filter(isMine);
  if (!mine.length) return false;
  const v = await choose('Etikett', LABELS.map((l) => ({ value: l.key, label: l.name, icon: 'tag' as const, color: l.color, subtitle: mine.every((e) => e.labels?.includes(l.key)) ? 'Alle har den. Trykk for å fjerne.' : undefined })));
  if (!v) return false;
  const key = v as LabelKey;
  const all = mine.every((e) => e.labels?.includes(key));
  const { ok, feil } = await forHver(mine, (e) => {
    const cur = e.labels ?? [];
    return api.client.patch(e.path, { labels: all ? cur.filter((k) => k !== key) : [...new Set([...cur, key])] });
  });
  api.changed();
  toast(feil ? `Endret ${ok} av ${mine.length}. ${feil}` : all ? 'Etiketten er fjernet' : 'Etiketten er lagt til');
  return !feil;
}

/**
 * Skann et dokument med kameraet: én eller flere sider. Standard er skanne-innboksen: serveren lager én søkbar PDF
 * og sorterer den i riktig mappe (faktura, kvittering, lønnsslipp …). Ellers som PDF eller JPEG-bilder her.
 */
export async function scanDocument(dir: string) {
  try {
    const pages = await scanPages();
    if (!pages.length) return;
    const as = await choose(`${pages.length} ${pages.length === 1 ? 'side' : 'sider'} skannet`, [
      { value: 'innboks', label: 'Send til skanne-innboksen', icon: 'scan', subtitle: 'Søkbar PDF, sortert i riktig mappe' },
      { value: 'pdf', label: 'Lagre som PDF her', icon: 'doc', subtitle: pages.length > 1 ? 'Én fil med alle sidene' : undefined },
      { value: 'jpg', label: pages.length > 1 ? 'Lagre som bilder (JPEG)' : 'Lagre som bilde (JPEG)', icon: 'image' },
    ], dir === '/' ? 'Til Min Drive' : `Til ${baseName(dir)}`);
    if (!as) return;
    if (as === 'innboks') {
      toast(pages.length === 1 ? 'Sender siden …' : `Sender ${pages.length} sider …`);
      const r = await sendTilInnboks(pages);
      api.changed();
      const hvor = r.mappe === '/' ? 'Min Drive' : r.mappe.slice(1).replace(/\//g, ' › ');
      toast(r.ocr === 'ok' ? `${r.fil.name} → ${hvor}` : `Lagret i ${hvor} (uten tekstgjenkjenning på serveren)`);
      return;
    }
    if (as === 'jpg') { enqueue(dir, pages.map((p, i) => ({ ...p, name: `Skann ${stamp()}${pages.length > 1 ? ` (${i + 1})` : ''}.jpg` }))); return; }
    enqueue(dir, [await pagesToPdf(pages, `Skann ${stamp()}.pdf`)]);
  } catch (x) { toast((x as Error).message); }
}


/** Gir false når flyttingen ble avbrutt eller feilet. */
export async function move(e: Entry): Promise<boolean> {
  const to = await pickFolder({ title: `Flytt «${e.name}»`, exclude: e.type === 'folder' ? e.path : undefined, start: parentPath(e.path) });
  if (to === null || to === parentPath(e.path)) return false;
  try {
    await api.client.move(e.path, joinPath(to, e.name));
    api.changed();
    toast(`Flyttet til ${to === '/' ? 'Min Drive' : baseName(to)}`);
    return true;
  } catch (x) { toast((x as Error).message); return false; }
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

export async function toggleStar(e: Entry): Promise<boolean> {
  try {
    await api.client.star(isMine(e) ? e.path : { id: e.id }, !e.starred);
    if (selected.get()?.id === e.id) selected.set({ ...e, starred: !e.starred });
    api.changed();
    toast(e.starred ? 'Fjernet stjerne' : 'Stjernemerket');
    return true;
  } catch (x) { toast((x as Error).message); return false; }
}

/** Lag en del-lenke og åpne systemets delingsark. */
export async function shareLink(e: Entry) {
  try {
    const existing = (await api.client.shares(e.path).catch(() => [])).find((s) => s.kind === 'link' && !s.expires_at && !s.invitasjon);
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

export async function newFolder(dir: string) {
  const name = await prompt('Ny mappe', { ok: 'Lag mappe', placeholder: 'Navn på mappen', initial: 'Ny mappe' });
  if (!name) return;
  const err = nameError(name);
  if (err) { toast(err); return; }
  try {
    const folder = await nyMappe(api.client, dir, name);
    api.changed();
    toast(`Mappen «${folder.name}» er laget`);
  } catch (x) { toast((x as Error).message); }
}

