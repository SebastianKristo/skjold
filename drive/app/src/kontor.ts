import { Linking, Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { api } from './api';
import { getJson, setJson } from './storage';
import { createStore, toast, useStore } from './store';
import { finnKontorApp, kontorSlagFor } from './core/kontorApper';
import type { Entry } from './core/types';

// Skjold Kontor i appen: Dokument, Regneark og Presentasjon åpnes i redigeringen på Drive-serveren.
//
// Valg: appen ber serveren om en engangslenke (POST /api/kontor/lenke, gyldig i 2 minutter og bare én gang) og åpner
// den i nettleseren inne i appen (SFSafariViewController på iPhone/iPad, Custom Tabs på Android). Appens token
// sendes aldri i adressen, og nettleseren trenger ingen Drive-økt: lenken gir bare tilgang til denne ene filen.
// En WebView ville krevd et nytt innebygd modul (react-native-webview) og egen håndtering av tastatur, utklipp og
// filvalg; nettleseren i appen har alt dette og samme motor som redigeringen er laget for.
//
// Er Skjold Dokument, Regneark eller Presentasjon (eller den samlede Skjold Kontor) installert, åpnes Office-filene
// der i stedet (src/core/kontorApper.ts). Innstillingen «Åpne Office-filer i Skjold-appene» slår det av, og
// «Åpne i nettleseren» i fil-arket åpner alltid i nettleseren.

export type Slag = 'dokument' | 'regneark' | 'presentasjon';
export const SLAG: Record<Slag, { navn: string; ikon: 'doc' | 'sheet' | 'slides'; farge: string }> = {
  dokument: { navn: 'Dokument', ikon: 'doc', farge: '#7a8cff' },
  regneark: { navn: 'Regneark', ikon: 'sheet', farge: '#5fb3a1' },
  presentasjon: { navn: 'Presentasjon', ikon: 'slides', farge: '#d9a441' },
};

export interface KontorStatus { aktiv: boolean; typer: string[]; ny: Slag[] }
const AV: KontorStatus = { aktiv: false, typer: [], ny: [] };

let status: KontorStatus = AV;
let hentet: { server: string; at: number } | null = null;

export const filtype = (navn: string) => (navn.lastIndexOf('.') > 0 ? navn.slice(navn.lastIndexOf('.') + 1).toLowerCase() : '');

/** Er Kontor satt opp på serveren? Hentes på nytt hvert 10. minutt og når serveren byttes. */
export async function hentKontor(): Promise<KontorStatus> {
  const server = api.serverUrl ?? '';
  if (hentet && hentet.server === server && Date.now() - hentet.at < 10 * 60_000) return status;
  try {
    const r = await api.client.req<Partial<KontorStatus>>('/api/kontor');
    status = { aktiv: Boolean(r?.aktiv), typer: Array.isArray(r?.typer) ? r!.typer : [], ny: Array.isArray(r?.ny) ? (r!.ny as Slag[]) : [] };
  } catch {
    status = AV; // eldre server uten Kontor
  }
  hentet = { server, at: Date.now() };
  return status;
}

/** Sist kjente status (uten å vente). */
export const kontorNå = () => status;

// Hent status når appen logger inn eller noe endres (svaret lagres i 10 minutter).
api.subscribe(() => { if (api.loggedIn) void hentKontor(); });

export const kanÅpnes = (e: Pick<Entry, 'type' | 'name'>, s = status) => s.aktiv && e.type === 'file' && s.typer.includes(filtype(e.name));

// ---------- Innstillingen «Åpne Office-filer i Skjold-appene» (på som standard) ----------

const APPER_KEY = 'drive.kontorApper';
const apperPå = createStore(true);
void getJson<boolean>(APPER_KEY, true).then((v) => apperPå.set(v !== false));
export const useKontorApper = () => useStore(apperPå);
export function settKontorApper(v: boolean) {
  apperPå.set(v);
  void setJson(APPER_KEY, v);
}

/** Bare på telefon og nettbrett (web har ingen apper å åpne). */
export const kontorApperStøttes = Platform.OS !== 'web';

/** Åpne i Skjold Dokument/Regneark/Presentasjon/Kontor hvis en av dem er installert. Gir true hvis den ble åpnet. */
async function åpneIApp(e: Pick<Entry, 'id' | 'name'>): Promise<boolean> {
  if (!kontorApperStøttes || !apperPå.get() || !kontorSlagFor(e.name) || !api.serverUrl) return false;
  try {
    const funnet = await finnKontorApp(e, api.serverUrl, (u) => Linking.canOpenURL(u));
    if (!funnet) return false;
    await Linking.openURL(funnet.url);
    return true;
  } catch {
    return false; // appen svarte ikke: åpne i nettleseren som før
  }
}

/**
 * Åpne filen i Skjold Kontor: i Skjold-appen for filtypen hvis den er installert (og innstillingen er på), ellers med
 * en engangslenke i nettleseren i appen. `nettleser: true` hopper over appene («Åpne i nettleseren»).
 */
export async function åpneIKontor(e: Pick<Entry, 'id' | 'name'>, valg: { nettleser?: boolean } = {}) {
  if (!valg.nettleser && (await åpneIApp(e))) return;
  try {
    const { url } = await api.client.req<{ url: string }>('/api/kontor/lenke', { method: 'POST', body: { id: e.id } });
    if (Platform.OS === 'web') {
      window.open(url, '_blank', 'noopener');
      return;
    }
    await WebBrowser.openBrowserAsync(url, {
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN,
      controlsColor: '#f0c46a',
      toolbarColor: '#0b0b0c',
      dismissButtonStyle: 'close',
      enableBarCollapsing: true,
      createTask: false,
    });
    api.changed(); // filen kan være endret
  } catch (x) {
    toast((x as Error).message || 'Kunne ikke åpne Skjold Kontor');
  }
}

/** «+ → Dokument / Regneark / Presentasjon»: lag en tom fil i mappa og åpne den. */
export async function nyIKontor(slag: Slag, mappe: string) {
  const e = await api.client.req<Entry>('/api/kontor/ny', { method: 'POST', body: { slag, mappe } });
  api.changed();
  await åpneIKontor(e);
}
