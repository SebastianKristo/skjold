import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { api } from './api';
import { delingsnavn, felles, filnavnFraHode, gamleMapper, medParam, mimeFraNavn, rensMime, uniktNavn } from './delFilerLogikk';
import { toast } from './store';

// «Del» på valgte bilder og videoer: selve filene, ikke en lenke. Da virker AirPlay, «Arkiver bilde», AirDrop,
// Meldinger og andre apper i delingsarket.
//
// 1. Filene lastes ned til appens hurtigbuffer (cache/del/<tid>/), tre om gangen, med innloggingen appen alt har.
//    Originalen først. Finnes den ikke på serveren, tas forhåndsvisningen i full størrelse (bilde) eller
//    videoen for avspilling (video).
// 2. Mens det skjer, viser DelFremdrift «Gjør klar 3 av 12 …» med en Avbryt-knapp.
// 3. Delingsarket får filene som fil-adresser med riktig navn og endelse (og MIME-type på Android):
//    - iPhone, iPad og Mac: modulen SkjoldDel (modules/skjold-del) viser UIActivityViewController med alle filene.
//    - Android: samme modul sender ACTION_SEND_MULTIPLE (ACTION_SEND for én) gjennom FileProvider-en til expo-sharing.
//    - Uten modulen (eldre bygg): én fil går gjennom expo-sharing, flere deles som lenke slik som før.
//    - Web: Web Share API med filer (navigator.canShare({ files })), ellers lastes filene ned.
// 4. Mappen slettes når delingsarket er lukket (iOS). Android leser filene etter at velgeren er lukket, så der
//    slettes mapper som er eldre enn en halvtime, neste gang noe deles og når appen starter.

type Fil = { uri: string; navn: string; mime: string | null };

type DelModul = { delFiler(stier: string[], typer: string[], tittel: string | null): Promise<unknown> };

/** Den native modulen, eller null i bygg som ikke har den ennå. */
const modul = Platform.OS === 'web' ? null : requireOptionalNativeModule<DelModul>('SkjoldDel');

const SAMTIDIG = 3;
const GAMMEL_MS = 30 * 60 * 1000;

// ---------- Fremdriften (vises av components/DelFremdrift.tsx) ----------

export type DelTilstand =
  | { fase: 'av' }
  | { fase: 'henter'; ferdig: number; totalt: number }
  /** Web: filene er klare, men nettleseren krever et nytt trykk før delingsarket kan vises. */
  | { fase: 'klar'; totalt: number; del: () => void };

let tilstand: DelTilstand = { fase: 'av' };
const lyttere = new Set<() => void>();
const sett = (t: DelTilstand) => { tilstand = t; lyttere.forEach((l) => l()); };
const abonner = (l: () => void) => { lyttere.add(l); return () => { lyttere.delete(l); }; };
const hent = () => tilstand;

export function useDelTilstand(): DelTilstand {
  return useSyncExternalStore(abonner, hent, hent);
}

type Jobb = { avbrutt: boolean; stopp: Set<() => void> };
let jobb: Jobb | null = null;

/** Avbryt: nedlastingene stoppes, og ingenting deles. */
export function avbrytDeling() {
  const j = jobb;
  if (!j) { sett({ fase: 'av' }); return; }
  j.avbrutt = true;
  j.stopp.forEach((f) => { try { f(); } catch { /* alt stoppet */ } });
  sett({ fase: 'av' });
}

class Avbrutt extends Error {}

/** Kjør `arbeid` for hver id, høyst SAMTIDIG om gangen, og tell opp fremdriften. */
async function forHver<T>(ids: string[], j: Jobb, arbeid: (id: string, i: number) => Promise<T>): Promise<T[]> {
  const ut: T[] = new Array(ids.length);
  let neste = 0;
  let ferdig = 0;
  sett({ fase: 'henter', ferdig: 0, totalt: ids.length });
  const arbeider = async () => {
    while (neste < ids.length) {
      if (j.avbrutt) throw new Avbrutt();
      const i = neste++;
      ut[i] = await arbeid(ids[i]!, i);
      if (j.avbrutt) throw new Avbrutt();
      ferdig++;
      sett({ fase: 'henter', ferdig, totalt: ids.length });
    }
  };
  await Promise.all(Array.from({ length: Math.min(SAMTIDIG, ids.length) }, arbeider));
  return ut;
}

/** Originalen, eller reserven når originalen ikke finnes. */
async function reserveAdresse(id: string): Promise<string> {
  const a = await api.asset(id).catch(() => null);
  return api.fileUrl(id, a?.type === 'video' ? 'video' : 'preview');
}

function hode(h: Record<string, string> | undefined, navn: string): string | null {
  if (!h) return null;
  const k = Object.keys(h).find((x) => x.toLowerCase() === navn);
  return k ? h[k] ?? null : null;
}

// ---------- Telefon og nettbrett ----------

/* eslint-disable @typescript-eslint/no-require-imports */
const fs = () => require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');

/** Slett mapper fra tidligere delinger. `alle`: også de nye (når appen starter på iOS, der ingen andre leser dem). */
export async function ryddDelte(alle = false): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const FS = fs();
    const rot = `${FS.cacheDirectory}del/`;
    const info = await FS.getInfoAsync(rot);
    if (!info.exists) return;
    const navn = await FS.readDirectoryAsync(rot);
    const gamle = alle ? navn : gamleMapper(navn, Date.now(), GAMMEL_MS);
    await Promise.all(gamle.map((n) => FS.deleteAsync(`${rot}${n}`, { idempotent: true }).catch(() => undefined)));
  } catch { /* ikke så farlig */ }
}

async function hentNative(ids: string[], j: Jobb): Promise<{ mappe: string; filer: Fil[] }> {
  const FS = fs();
  await ryddDelte();
  const mappe = `${FS.cacheDirectory}del/${Date.now()}/`;
  await FS.makeDirectoryAsync(mappe, { intermediates: true });
  const brukt = new Set<string>();
  try {
    const filer = await forHver(ids, j, async (id, i) => {
      const tmp = `${mappe}.${i}`;
      const last = async (url: string) => {
        const d = FS.createDownloadResumable(url, tmp, { headers: api.authHeaders, sessionType: FS.FileSystemSessionType.FOREGROUND });
        const stopp = () => { void d.cancelAsync().catch(() => undefined); };
        j.stopp.add(stopp);
        try { return await d.downloadAsync(); } finally { j.stopp.delete(stopp); }
      };
      let res = await last(medParam(api.fileUrl(id, 'original'), 'download=true'));
      if (j.avbrutt || !res) throw new Avbrutt();
      if (res.status === 404) {
        await FS.deleteAsync(tmp, { idempotent: true });
        res = await last(await reserveAdresse(id));
        if (j.avbrutt || !res) throw new Avbrutt();
      }
      if (res.status >= 400) throw new Error(res.status === 404 ? 'Et av bildene finnes ikke på serveren.' : `Serveren svarte ${res.status}.`);
      const mime = rensMime(res.mimeType ?? hode(res.headers, 'content-type'));
      const fraServer = filnavnFraHode(hode(res.headers, 'content-disposition'));
      const navn = uniktNavn(delingsnavn(fraServer, mime, `${mime?.startsWith('video/') ? 'video' : 'bilde'}-${i + 1}`), brukt);
      const uri = `${mappe}${encodeURIComponent(navn)}`;
      await FS.moveAsync({ from: tmp, to: uri });
      return { uri, navn, mime: mime ?? mimeFraNavn(navn) };
    });
    return { mappe, filer };
  } catch (e) {
    await FS.deleteAsync(mappe, { idempotent: true }).catch(() => undefined);
    throw e;
  }
}

/** Del lokale filer på Fold uten å sende dem til serveren. Android leser kopiene etter at arket lukkes. */
export async function delLokale(filer: { uri: string; filename: string }[]) {
  if (!modul || Platform.OS !== 'android' || !filer.length) return;
  const FS = fs();
  const mappe = FS.cacheDirectory + 'del/' + Date.now() + '/';
  try {
    await FS.makeDirectoryAsync(mappe, { intermediates: true });
    const stier: string[] = [];
    for (const fil of filer) {
      const til = mappe + stier.length + '-' + encodeURIComponent(fil.filename.replace(/[^a-zA-Z0-9._-]/g, '_'));
      await FS.copyAsync({ from: fil.uri, to: til });
      stier.push(til);
    }
    await modul.delFiler(stier, filer.map(f => mimeFraNavn(f.filename) ?? '*/*'), 'Del');
  } catch {
    await FS.deleteAsync(mappe, { idempotent: true }).catch(() => undefined);
    toast('Kunne ikke dele filene fra enheten.');
  }
}

async function delNative(ids: string[], j: Jobb, tittel: string): Promise<'delt' | 'lenke' | 'skjold'> {
  const { mappe, filer } = await hentNative(ids, j);
  if (j.avbrutt) { await fs().deleteAsync(mappe, { idempotent: true }).catch(() => undefined); throw new Avbrutt(); }
  sett({ fase: 'av' });
  try {
    if (modul) {
      const svar = await modul.delFiler(filer.map((f) => f.uri), filer.map((f) => f.mime ?? '*/*'), tittel) as { aktivitet?: string } | null;
      if (svar?.aktivitet === 'no.kristo.bilder.skjolddeling') return 'skjold';
    } else if (filer.length === 1) {
      const Sharing = require('expo-sharing') as typeof import('expo-sharing');
      if (!(await Sharing.isAvailableAsync())) return 'lenke';
      await Sharing.shareAsync(filer[0]!.uri, { mimeType: filer[0]!.mime ?? undefined, dialogTitle: tittel });
    } else {
      // Eldre bygg uten SkjoldDel: delingsarket tar bare én fil. Del en lenke som før.
      return 'lenke';
    }
    return 'delt';
  } finally {
    // iOS: filene er lest når arket er lukket. Android: appen som tar imot, kan lese etterpå (se ryddDelte).
    if (Platform.OS === 'ios') await fs().deleteAsync(mappe, { idempotent: true }).catch(() => undefined);
  }
}
/* eslint-enable @typescript-eslint/no-require-imports */

// ---------- Web ----------

async function hentWeb(ids: string[], j: Jobb): Promise<File[]> {
  const brukt = new Set<string>();
  return forHver(ids, j, async (id, i) => {
    const ctl = new AbortController();
    const stopp = () => ctl.abort();
    j.stopp.add(stopp);
    try {
      const hentFra = (url: string) => fetch(url, { headers: api.authHeaders, credentials: 'include', signal: ctl.signal });
      let res = await hentFra(medParam(api.fileUrl(id, 'original'), 'download=true'));
      if (res.status === 404) res = await hentFra(await reserveAdresse(id));
      if (!res.ok) throw new Error(res.status === 404 ? 'Et av bildene finnes ikke på serveren.' : `Serveren svarte ${res.status}.`);
      const blob = await res.blob();
      const mime = rensMime(res.headers.get('content-type')) ?? rensMime(blob.type);
      const navn = uniktNavn(delingsnavn(filnavnFraHode(res.headers.get('content-disposition')), mime, `bilde-${i + 1}`), brukt);
      return new File([blob], navn, { type: mime ?? mimeFraNavn(navn) ?? 'application/octet-stream' });
    } catch (e) {
      if (j.avbrutt || (e as Error)?.name === 'AbortError') throw new Avbrutt();
      throw e;
    } finally { j.stopp.delete(stopp); }
  });
}

/** Last ned filene i nettleseren (når den ikke kan dele filer). */
function lastNedWeb(filer: File[]) {
  filer.forEach((f, i) => {
    setTimeout(() => {
      const url = URL.createObjectURL(f);
      const a = document.createElement('a');
      a.href = url;
      a.download = f.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }, i * 250);
  });
}

async function delWeb(ids: string[], j: Jobb, tittel: string): Promise<void> {
  const filer = await hentWeb(ids, j);
  if (j.avbrutt) throw new Avbrutt();
  const nav = globalThis.navigator as Navigator | undefined;
  const kanDele = Boolean(nav?.share && nav.canShare?.({ files: filer }));
  if (!kanDele) {
    sett({ fase: 'av' });
    lastNedWeb(filer);
    toast(filer.length > 1 ? `Laster ned ${filer.length} filer` : 'Laster ned filen');
    return;
  }
  const del = async () => {
    sett({ fase: 'av' });
    try {
      await nav!.share({ files: filer, title: tittel });
    } catch (e) {
      const navn = (e as Error)?.name;
      if (navn === 'AbortError') return; // brukeren lukket arket
      if (navn === 'NotAllowedError') {
        // Nedlastingen tok så lang tid at trykket ikke lenger teller. Vis en knapp som deler med et nytt trykk.
        sett({ fase: 'klar', totalt: filer.length, del: () => void del() });
        return;
      }
      lastNedWeb(filer);
    }
  };
  await del();
}

// ---------- Inngangen ----------

/** Del de valgte bildene og videoene som filer. Gir 'lenke' når filene ikke kunne deles og en lenke bør deles i stedet. */
export async function delFiler(ids: string[]): Promise<'delt' | 'skjold' | 'avbrutt' | 'lenke' | 'feil'> {
  if (!ids.length) return 'avbrutt';
  if (jobb) { toast('Gjør fortsatt klar forrige deling …'); return 'avbrutt'; }
  const j: Jobb = { avbrutt: false, stopp: new Set() };
  jobb = j;
  const tittel = ids.length > 1 ? `${ids.length} bilder` : 'Bilde';
  try {
    if (Platform.OS === 'web') { await delWeb(ids, j, tittel); return 'delt'; }
    return await delNative(ids, j, tittel);
  } catch (e) {
    if (e instanceof Avbrutt || j.avbrutt) return 'avbrutt';
    toast((e as Error)?.message || 'Klarte ikke å gjøre klar filene.');
    return 'feil';
  } finally {
    if (jobb === j) jobb = null;
    if (tilstand.fase === 'henter') sett({ fase: 'av' });
  }
}
