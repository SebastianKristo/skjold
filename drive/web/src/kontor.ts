// Skjold Kontor i Drive-web: er Kontor satt opp, hvilke filer åpnes der, og «Ny → Dokument / Regneark / Presentasjon».
import { useEffect, useState } from 'preact/hooks';
import { api, type Entry } from './api';

export type Slag = 'dokument' | 'regneark' | 'presentasjon';
export type Modus = 'rediger' | 'kommentar' | 'se';

export interface KontorStatus {
  aktiv: boolean;
  typer: string[];
  ny: Slag[];
  feil?: string | null;
}

export interface KontorÅpning {
  id: string;
  navn: string;
  modus: Modus;
  rolle: string;
  /** Adressen iframen poster skjemaet til (motoren). */
  action: string;
  form: Record<string, string>;
  /** Motorens opprinnelse: bare meldinger herfra tas imot. */
  motor: string;
}

export const SLAG: Record<Slag, { navn: string; ikon: string; farge: string }> = {
  dokument: { navn: 'Dokument', ikon: 'text', farge: '#7a8cff' },
  regneark: { navn: 'Regneark', ikon: 'sheet', farge: '#5fb3a1' },
  presentasjon: { navn: 'Presentasjon', ikon: 'slides', farge: '#d9a441' },
};

export const filtype = (navn: string) => (navn.lastIndexOf('.') > 0 ? navn.slice(navn.lastIndexOf('.') + 1).toLowerCase() : '');

/** Dokument, Regneark eller Presentasjon ut fra filtypen. */
export function slagFor(navn: string): Slag {
  const t = filtype(navn);
  if (['xlsx', 'xls', 'ods', 'csv'].includes(t)) return 'regneark';
  if (['pptx', 'ppt', 'odp'].includes(t)) return 'presentasjon';
  return 'dokument';
}

let buffer: Promise<KontorStatus> | null = null;
const AV: KontorStatus = { aktiv: false, typer: [], ny: [] };

export function hentKontor(på_nytt = false): Promise<KontorStatus> {
  if (!buffer || på_nytt) buffer = api.get<KontorStatus>('/api/kontor').catch(() => AV);
  return buffer;
}

/** Status for Skjold Kontor (hentes én gang). Valgene i menyene skjules når Kontor ikke er satt opp. */
export function useKontor(): KontorStatus {
  const [s, setS] = useState<KontorStatus>(AV);
  useEffect(() => void hentKontor().then(setS), []);
  return s;
}

export const kanÅpnes = (k: KontorStatus, e: Pick<Entry, 'type' | 'name'>) => k.aktiv && e.type === 'file' && k.typer.includes(filtype(e.name));

export const kontorUrl = (id: string) => `/kontor/${encodeURIComponent(id)}`;

export const nyFil = (slag: Slag, parentId: string, navn?: string) => api.post<Entry>('/api/kontor/ny', { slag, parent_id: parentId, navn });

/** Lys eller mørk, som Drive (lagret valg, ellers systemets). */
export function tema(): 'lys' | 'mork' {
  const t = document.documentElement.dataset.theme;
  if (t === 'light') return 'lys';
  if (t === 'dark') return 'mork';
  return matchMedia('(prefers-color-scheme: light)').matches ? 'lys' : 'mork';
}
