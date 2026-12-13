import { Platform } from 'react-native';
import { api } from './api';
import { chunkPlan, useChunks } from './core/chunks';
import { guessMime } from './core/filetype';
import * as N from './core/normalize';
import { joinPath } from './core/paths';
import type { Entry } from './core/types';
import { Haptics } from './haptikk';
import { createStore, toast, useStore } from './store';

// Opplastinger med fremdrift. Små filer går i ett kall (PUT /api/files/upload); filer over 50 MB går i biter
// (POST /api/uploads → PUT /api/uploads/:id?offset= → POST …/finish), og fortsetter der serveren slapp hvis nettet faller ut.

export interface UploadSource {
  name: string;
  uri: string;
  size?: number;
  mime?: string;
  mtime?: number;
  /** Bare på web: filen fra filvelgeren. */
  webFile?: Blob;
}

export interface UploadItem {
  id: string;
  name: string;
  dest: string;
  size: number;
  sent: number;
  status: 'venter' | 'laster' | 'ferdig' | 'feil' | 'avbrutt';
  error?: string;
}

const queue = createStore<UploadItem[]>([]);
export const useUploads = () => useStore(queue);
const aborts = new Map<string, AbortController>();

function update(id: string, patch: Partial<UploadItem>) {
  queue.set((q) => q.map((x) => (x.id === id ? { ...x, ...patch } : x)));
}

export function clearFinished() {
  queue.set((q) => q.filter((x) => x.status === 'venter' || x.status === 'laster'));
}

export function cancelUpload(id: string) {
  aborts.get(id)?.abort();
  update(id, { status: 'avbrutt' });
}

let running = false;
const pending: { item: UploadItem; src: UploadSource }[] = [];

/** Legg filer i køen. De lastes opp én og én til mappen `dir`. */
export function enqueue(dir: string, sources: UploadSource[]) {
  for (const src of sources) {
    const item: UploadItem = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, name: src.name, dest: joinPath(dir, src.name), size: src.size ?? 0, sent: 0, status: 'venter' };
    queue.set((q) => [...q, item]);
    pending.push({ item, src });
  }
  void run();
}

async function run() {
  if (running) return;
  running = true;
  let done = 0;
  try {
    while (pending.length) {
      const { item, src } = pending.shift()!;
      if (queue.get().find((x) => x.id === item.id)?.status === 'avbrutt') continue;
      const ac = new AbortController();
      aborts.set(item.id, ac);
      update(item.id, { status: 'laster' });
      try {
        await uploadOne(item, src, ac.signal);
        update(item.id, { status: 'ferdig', sent: item.size || queue.get().find((x) => x.id === item.id)?.size || 0 });
        done += 1;
      } catch (e) {
        if (ac.signal.aborted) update(item.id, { status: 'avbrutt' });
        else update(item.id, { status: 'feil', error: (e as Error).message });
      } finally {
        aborts.delete(item.id);
      }
    }
  } finally {
    running = false;
    if (done) {
      api.changed();
      api.refreshMe().catch(() => undefined);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toast(done === 1 ? 'Lastet opp 1 fil' : `Lastet opp ${done} filer`);
    }
  }
}

async function sizeOf(src: UploadSource): Promise<number> {
  if (src.size && src.size > 0) return src.size;
  if (src.webFile) return src.webFile.size;
  if (Platform.OS !== 'web') {
    const { File } = await import('expo-file-system');
    return new File(src.uri).size ?? 0;
  }
  return 0;
}

async function uploadOne(item: UploadItem, src: UploadSource, signal: AbortSignal): Promise<Entry> {
  const size = await sizeOf(src);
  update(item.id, { size });
  const mime = src.mime || guessMime(src.name);
  const onProgress = (sent: number) => update(item.id, { sent: Math.min(size, sent) });
  if (useChunks(size)) return chunked(item.dest, src, size, mime, onProgress, signal);
  const url = api.client.uploadUrl(item.dest, { mtime: src.mtime });
  const headers = { ...api.client.authHeaders, 'Content-Type': mime };
  if (Platform.OS === 'web') {
    const blob = src.webFile ?? (await (await fetch(src.uri)).blob());
    return N.entry(JSON.parse(await xhrPut(url, blob, headers, onProgress, signal)));
  }
  const { File } = await import('expo-file-system');
  const r = await new File(src.uri).upload(url, { httpMethod: 'PUT', headers, onProgress: (p) => onProgress(p.bytesSent), signal, sessionType: 'foreground' });
  if (r.status < 200 || r.status >= 300) throw new Error(errorFrom(r.status, r.body));
  return N.entry(JSON.parse(r.body));
}

function errorFrom(status: number, body: string): string {
  try { const b = JSON.parse(body); if (b?.message || b?.error) return String(b.message ?? b.error); } catch { /* tekst */ }
  if (status === 507) return 'Lagringsplassen er full.';
  if (status === 413) return 'Filen er for stor for serveren.';
  return `Serveren svarte ${status}.`;
}

/** Web: XMLHttpRequest, fordi fetch ikke gir fremdrift for opplasting. */
function xhrPut(url: string, body: Blob, headers: Record<string, string>, onProgress: (n: number) => void, signal: AbortSignal, base = 0): Promise<string> {
  return new Promise((ok, bad) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    x.withCredentials = true;
    for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => onProgress(base + e.loaded);
    x.onload = () => (x.status >= 200 && x.status < 300 ? ok(x.responseText) : bad(new Error(errorFrom(x.status, x.responseText))));
    x.onerror = () => bad(new Error('Opplastingen stoppet. Sjekk nettet.'));
    x.onabort = () => bad(new Error('Avbrutt.'));
    signal.addEventListener('abort', () => x.abort());
    x.send(body);
  });
}

async function chunked(dest: string, src: UploadSource, size: number, mime: string, onProgress: (n: number) => void, signal: AbortSignal): Promise<Entry> {
  const { id, chunk_size } = await api.client.startUpload(dest, size, src.mtime);
  const headers = { ...api.client.authHeaders, 'Content-Type': 'application/octet-stream' };
  let offset = 0;
  let tries = 0;
  // Native: les biter fra filen, skriv hver bit til en midlertidig fil og last den opp (lite minne, og fremdrift fra systemet).
  const FS = Platform.OS === 'web' ? null : await import('expo-file-system');
  const handle = FS ? new FS.File(src.uri).open() : null;
  const tmp = FS ? new FS.File(FS.Paths.cache, `bit-${id}`) : null;
  try {
    for (;;) {
      try {
        for (const part of chunkPlan(size, chunk_size, offset)) {
          if (signal.aborted) throw new Error('Avbrutt.');
          const url = api.client.chunkUrl(id, part.offset);
          if (!FS) {
            const blob = (src.webFile ?? (await (await fetch(src.uri)).blob())).slice(part.offset, part.offset + part.length);
            await xhrPut(url, blob, headers, onProgress, signal, part.offset);
          } else {
            handle!.offset = part.offset;
            const bytes = await handle!.readBytes(part.length);
            if (tmp!.exists) tmp!.delete();
            tmp!.create();
            tmp!.write(bytes);
            const r = await tmp!.upload(url, { httpMethod: 'PUT', headers, onProgress: (p) => onProgress(part.offset + p.bytesSent), signal, sessionType: 'foreground' });
            if (r.status < 200 || r.status >= 300) throw Object.assign(new Error(errorFrom(r.status, r.body)), { status: r.status });
          }
          offset = part.offset + part.length;
          tries = 0;
        }
        break;
      } catch (e) {
        if (signal.aborted || tries >= 4) throw e;
        tries += 1;
        // Spør serveren hvor langt den kom, og fortsett derfra.
        await new Promise((r) => setTimeout(r, 1000 * tries));
        offset = await api.client.uploadOffset(id).catch(() => offset);
      }
    }
    const sha = FS ? await new FS.File(src.uri).digest('SHA-256').catch(() => undefined) : undefined;
    return await api.client.finishUpload(id, sha ? String(sha).toLowerCase() : undefined);
  } finally {
    handle?.close();
    if (tmp?.exists) tmp.delete();
  }
}

// ---------- Velgerne: bilder, kamera og filer ----------

export function stamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`;
}

export async function pickPhotos(): Promise<UploadSource[]> {
  const IP = await import('expo-image-picker');
  if (Platform.OS !== 'web') {
    const perm = await IP.requestMediaLibraryPermissionsAsync();
    if (!perm.granted && perm.accessPrivileges !== 'limited') throw new Error('Skjold Drive får ikke se bildene dine. Gi tilgang i Innstillinger.');
  }
  const r = await IP.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, quality: 1, exif: false, selectionLimit: 0 });
  if (r.canceled) return [];
  return r.assets.map((a, i) => {
    const ext = a.type === 'video' ? 'mov' : 'jpg';
    return { name: a.fileName || `${a.type === 'video' ? 'Video' : 'Bilde'} ${stamp()}${r.assets.length > 1 ? ` (${i + 1})` : ''}.${ext}`, uri: a.uri, size: a.fileSize, mime: a.mimeType, webFile: a.file };
  });
}

export async function takePhoto(): Promise<UploadSource[]> {
  const IP = await import('expo-image-picker');
  const perm = await IP.requestCameraPermissionsAsync();
  if (!perm.granted) throw new Error('Skjold Drive får ikke bruke kameraet. Gi tilgang i Innstillinger.');
  const r = await IP.launchCameraAsync({ mediaTypes: ['images', 'videos'], quality: 0.92 });
  if (r.canceled) return [];
  const a = r.assets[0];
  return [{ name: a.fileName || `${a.type === 'video' ? 'Video' : 'Bilde'} ${stamp()}.${a.type === 'video' ? 'mov' : 'jpg'}`, uri: a.uri, size: a.fileSize, mime: a.mimeType }];
}

export async function pickFiles(): Promise<UploadSource[]> {
  const DP = await import('expo-document-picker');
  const r = await DP.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
  if (r.canceled) return [];
  return r.assets.map((a) => ({ name: a.name, uri: a.uri, size: a.size, mime: a.mimeType, mtime: a.lastModified || undefined, webFile: a.file }));
}

// ---------- Skanning ----------

/**
 * Ta bilde av sidene i et dokument med kameraet, én og én. Gir JPEG-filer (kameraet lagrer JPEG når kvaliteten er
 * under 1). På Android kan siden beskjæres rett etter bildet; på iPhone beskjærer systemet bare kvadratisk, så der
 * brukes hele bildet.
 */
export async function scanPages(): Promise<UploadSource[]> {
  const IP = await import('expo-image-picker');
  const { choose } = await import('./components/Dialog');
  if (Platform.OS !== 'web') {
    const perm = await IP.requestCameraPermissionsAsync();
    if (!perm.granted) throw new Error('Skjold Drive får ikke bruke kameraet. Gi tilgang i Innstillinger.');
  }
  const pages: UploadSource[] = [];
  for (;;) {
    const r = await IP.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85, allowsEditing: Platform.OS === 'android', exif: false });
    if (r.canceled) break;
    const a = r.assets[0];
    pages.push({ name: `Side ${pages.length + 1}.jpg`, uri: a.uri, size: a.fileSize, mime: 'image/jpeg', webFile: a.file });
    const v = await choose(`Side ${pages.length} er skannet`, [
      { value: 'mer', label: 'Skann en side til', icon: 'scan' },
      { value: 'ferdig', label: 'Ferdig', icon: 'check' },
    ]);
    if (v !== 'mer') break;
  }
  return pages;
}

async function bytesOf(src: UploadSource): Promise<Uint8Array> {
  if (src.webFile) return new Uint8Array(await src.webFile.arrayBuffer());
  if (Platform.OS === 'web') return new Uint8Array(await (await fetch(src.uri)).arrayBuffer());
  const { File } = await import('expo-file-system');
  return new Uint8Array(await new File(src.uri).arrayBuffer());
}

/** Nettleseren kan gi PNG eller HEIC fra filvelgeren: tegn bildet på et lerret og lag JPEG. */
async function toJpegWeb(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return bytes;
  const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('Kunne ikke lese bildet.')); i.src = url; });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d')!.drawImage(img, 0, 0);
    const blob = await new Promise<Blob>((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error('Kunne ikke lage JPEG.'))), 'image/jpeg', 0.85));
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Skanne-innboksen: last opp sidene til serveren, som lager én PDF, leser teksten (når serveren har Tesseract) og
 * legger fila i mappa reglene peker på (Innstillinger → Skanne-innboks på web). `mappe` overstyrer reglene.
 */
export async function sendTilInnboks(pages: UploadSource[], opts: { tittel?: string; mappe?: string; fremdrift?: (n: number) => void } = {}) {
  const { id, maks_sider } = await api.client.skannStart();
  if (pages.length > maks_sider) throw new Error(`Serveren tar høyst ${maks_sider} sider om gangen.`);
  try {
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i]!;
      const url = api.client.skannSideUrl(id, i + 1);
      const headers = { ...api.client.authHeaders, 'Content-Type': p.mime || 'image/jpeg' };
      if (Platform.OS === 'web') {
        const blob = p.webFile ?? (await (await fetch(p.uri)).blob());
        await xhrPut(url, blob, headers, () => undefined, new AbortController().signal);
      } else {
        const { File } = await import('expo-file-system');
        const r = await new File(p.uri).upload(url, { httpMethod: 'PUT', headers, sessionType: 'foreground' });
        if (r.status < 200 || r.status >= 300) throw new Error(errorFrom(r.status, r.body));
      }
      opts.fremdrift?.(i + 1);
    }
    return await api.client.skannFerdig(id, { tittel: opts.tittel, mappe: opts.mappe });
  } catch (e) {
    await api.client.skannAvbryt(id);
    throw e;
  }
}

/** Sett sidene sammen til én PDF (core/pdf.ts) og gi den som en fil som kan lastes opp. */
export async function pagesToPdf(pages: UploadSource[], name: string): Promise<UploadSource> {
  const { jpegsToPdf } = await import('./core/pdf');
  const jpgs: Uint8Array[] = [];
  for (const p of pages) {
    const b = await bytesOf(p);
    jpgs.push(Platform.OS === 'web' ? await toJpegWeb(b) : b);
  }
  const pdf = jpegsToPdf(jpgs);
  if (Platform.OS === 'web') {
    const blob = new Blob([pdf as BlobPart], { type: 'application/pdf' });
    return { name, uri: '', size: blob.size, mime: 'application/pdf', webFile: blob };
  }
  const { File, Paths } = await import('expo-file-system');
  const f = new File(Paths.cache, `skann-${Date.now()}.pdf`);
  if (f.exists) f.delete();
  f.create();
  f.write(pdf);
  return { name, uri: f.uri, size: pdf.length, mime: 'application/pdf' };
}
