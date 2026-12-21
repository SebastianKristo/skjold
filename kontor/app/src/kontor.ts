import { Platform } from 'react-native';
import { router } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import { api, ApiError } from './api';
import type { Entry } from './drive';
import { lastOppAdresse, STANDARD_MAPPE } from './logikk/innkommende';
import { malerFor, nyKropp, type Mal } from './logikk/maler';
import type { Slag } from './logikk/filtyper';
import { erMinFil } from './variant';

// Det appen gjør mot Skjold Drive. Alt går gjennom Drive: filene, malene og engangslenkene til redigeringen.
//
// Redigeringen: appen ber Drive om en engangslenke (POST /api/kontor/lenke, 2 minutter, bare én gang) og åpner den
// inne i appen (skjermen «rediger», en WebView). Drive viser da sin egen Kontor-side med motoren, som har egne
// visninger for telefon og nettbrett. Appens token sendes aldri i adressen.

/** `lagring`: Drive har «Lagre i Skjold Drive» av/på og midlertidige filer (drive/server/src/kontor/lagring.ts). */
export interface KontorStatus { aktiv: boolean; typer: string[]; ny: Slag[]; feil?: string | null; lagring?: boolean }

export type NyligFil = Entry & { apnet_at?: number | null };

export async function status(): Promise<KontorStatus> {
  try {
    const r = await api.client.req<Partial<KontorStatus>>('/api/kontor');
    return { aktiv: Boolean(r?.aktiv), typer: Array.isArray(r?.typer) ? r!.typer : [], ny: Array.isArray(r?.ny) ? (r!.ny as Slag[]) : [], feil: r?.feil ?? null, lagring: r?.lagring === true };
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return { aktiv: false, typer: [], ny: [] };
    throw e;
  }
}

export async function maler(slag: Slag): Promise<Mal[]> {
  const r = await api.client.req('/api/kontor/maler', { query: { slag } }).catch(() => null);
  return malerFor(slag, r);
}

/** Adressen til bildet av en mal (åpen, trenger ikke innlogging). */
export const malBilde = (m: Mal) => (m.bilde ? `${api.serverUrl}${m.bilde}` : null);

/**
 * Nylig: det du sist åpnet i Kontor, og så dine sist endrede Kontor-filer. Eldre servere: /api/recent.
 * Bare filtypene appen har (Skjold Regneark viser bare regneark).
 */
export async function nylige(): Promise<NyligFil[]> {
  try {
    return ((await api.client.req<{ entries: NyligFil[] }>('/api/kontor/nylige')).entries ?? []).filter((x) => erMinFil(x.name));
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 404) throw e;
    return (await api.client.recent()).filter((x) => erMinFil(x.name));
  }
}

/** Favoritter: filene du har stjernemerket i Drive (bare de appen åpner). Eldre servere uten stjerner: tom liste. */
export async function favoritter(): Promise<Entry[]> {
  try {
    return (await api.client.starred()).filter((e) => e.type === 'file' && erMinFil(e.name));
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return [];
    throw e;
  }
}

/** Søk etter filene appen åpner, i dine og delte filer. Tomt søk: det du sist åpnet. */
export async function søk(tekst: string): Promise<Entry[]> {
  const q = tekst.trim();
  if (!q) return nylige();
  return (await api.client.search(q, undefined, { source: 'all' })).filter((e) => e.type === 'file' && erMinFil(e.name));
}

export async function deltMedMeg(): Promise<Entry[]> {
  return (await api.client.sharedWithMe()).filter((e) => e.type === 'file' && erMinFil(e.name));
}

/** Innholdet i en mappe: undermapper og filene appen åpner (ingen bilder, video osv.). */
export async function mappe(sti: string): Promise<Entry[]> {
  const r = await api.client.list(sti, 'name', 'asc');
  return r.entries.filter((e) => e.type === 'folder' || erMinFil(e.name));
}

/**
 * Åpne filen i redigeringen. På telefon og nettbrett i appen selv (skjermen «rediger», en WebView med Drive sin
 * Kontor-side), på web i en ny fane. Engangslenken varer i to minutter og kan brukes én gang.
 */
export async function åpne(e: Pick<Entry, 'id'> & { name?: string; size?: number }, valg: { erstatt?: boolean; midlertidig?: boolean } = {}) {
  if (api.demo) {
    router.push({pathname:'/rediger',params:{id:e.id,navn:e.name ?? ''}});
    return;
  }
  const { url } = await api.client.req<{ url: string }>('/api/kontor/lenke', { method: 'POST', body: { id: e.id } });
  if (Platform.OS === 'web') {
    window.open(url, '_blank', 'noopener');
    return;
  }
  // `erstatt`: fra en lenke (app/fil.tsx), så ‹ går til Hjem og ikke tilbake til venteskjermen.
  // id og størrelse: miniatyren, «Skjold Dokument · 24 kB» og Del i «…»-menyen.
  // midlertidig: «Bare på denne enheten» (lagres på enheten når du lukker, se src/logikk/lagring.ts).
  const mål = { pathname: '/rediger' as const, params: { url, navn: e.name ?? '', id: e.id, storrelse: e.size ? String(e.size) : '', midlertidig: valg.midlertidig ? '1' : '' } };
  if (valg.erstatt) router.replace(mål);
  else router.push(mål);
}

/**
 * «Ny»: lag en fil fra malen i mappa og åpne den. `midlertidig` («Bare på denne enheten»): filen ligger på serveren bare
 * mens du redigerer (i «Skjold Kontor/Midlertidig»), og slettes når du har lagret den på enheten.
 */
export async function ny(mal: Mal, mappeSti = '/', navn?: string, valg: { midlertidig?: boolean } = {}) {
  const kropp = { ...nyKropp(mal, mappeSti, navn), ...(valg.midlertidig ? { midlertidig: true } : {}) };
  const e = await api.client.req<Entry>('/api/kontor/ny', { method: 'POST', body: kropp });
  api.changed();
  await åpne(e, { midlertidig: valg.midlertidig });
  return e;
}

// ---------- lagringen («Lagre i Skjold Drive» og midlertidige filer) ----------

export interface Lagringsvalg { autolagre: boolean; midlertidig: boolean }

/** Lagringen for filen, eller null når Drive er for gammel til å ha den (da lagres alt fortløpende, som før). */
export async function hentLagring(id: string): Promise<Lagringsvalg | null> {
  try {
    const r = await api.client.req<Partial<Lagringsvalg>>(`/api/kontor/lagring/${encodeURIComponent(id)}`);
    return { autolagre: r?.autolagre !== false, midlertidig: r?.midlertidig === true };
  } catch {
    return null;
  }
}

/** Slå «Lagre i Skjold Drive» på eller av for filen (huskes i Drive, for deg og denne filen). */
export async function settAutolagre(id: string, autolagre: boolean): Promise<void> {
  await api.client.req(`/api/kontor/lagring/${encodeURIComponent(id)}`, { method: 'PUT', body: { autolagre } });
}

/** Behold en midlertidig fil i Drive (flyttes til «Skjold Kontor»). */
export async function beholdIDrive(id: string): Promise<void> {
  await api.client.req(`/api/kontor/lagring/${encodeURIComponent(id)}`, { method: 'PUT', body: { midlertidig: false } });
  api.changed();
}

/** Slett en midlertidig fil for godt (etter at den er lagret på enheten, eller når du ikke vil ha den). */
export async function slettMidlertidig(id: string): Promise<void> {
  await api.client.req(`/api/kontor/midlertidig/${encodeURIComponent(id)}`, { method: 'DELETE' });
  api.changed();
}

/**
 * Last opp en fil fra telefonen (eller fra en annen app) til Drive og gi oppføringen tilbake.
 * content://-adresser (Android) kopieres først til appens hurtigbuffer.
 */
export async function lastOpp(uri: string, navn: string, mappeSti = STANDARD_MAPPE, valg: { midlertidig?: boolean } = {}): Promise<Entry> {
  if (!api.serverUrl) throw new Error('Logg inn først.');
  const url = lastOppAdresse(api.serverUrl, navn, mappeSti) + (valg.midlertidig ? '&midlertidig=1' : '');
  const headers = { ...api.client.authHeaders, 'Content-Type': 'application/octet-stream', Accept: 'application/json' };
  if (Platform.OS === 'web') {
    const data = await (await fetch(uri)).blob();
    const r = await fetch(url, { method: 'PUT', headers, body: data });
    return svar(r.status, await r.text());
  }
  let kilde = new File(uri);
  if (!uri.startsWith('file://')) {
    const kopi = new File(Paths.cache, `inn-${Date.now()}-${navn.replace(/[^\w.\-]+/g, '_')}`);
    kilde.copy(kopi);
    kilde = kopi;
  }
  const r = await kilde.upload(url, { httpMethod: 'PUT', headers, sessionType: 'foreground' });
  if (kilde.uri !== uri) try { kilde.delete(); } catch { /* hurtigbufferen ryddes uansett */ }
  return svar(r.status, r.body);
}

function svar(status: number, tekst: string): Entry {
  let j: unknown = null;
  try { j = tekst ? JSON.parse(tekst) : null; } catch { /* tekst */ }
  if (status < 200 || status >= 300) {
    const m = (j as { error?: string } | null)?.error;
    if (status === 415) throw new ApiError(415, m || 'Skjold Kontor åpner ikke denne filtypen.');
    if (status === 404) throw new ApiError(404, 'Serveren har ikke Skjold Kontor ennå. Oppdater Skjold Drive.');
    throw new ApiError(status, m || `Serveren svarte ${status}.`);
  }
  api.changed();
  return j as Entry;
}
