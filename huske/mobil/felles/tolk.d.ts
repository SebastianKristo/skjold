export type Gjentakelse = 'daily' | 'weekdays' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';
export interface Spenn { fra: number; til: number; slag: 'dato' | 'klokke' | 'gjentakelse' | 'prioritet' | 'etikett' | 'sted' }
export interface Tolket {
  tittel: string; spenn: Spenn[]; dag: string | null; minutt: number | null; gjentakelse: Gjentakelse | null;
  prioritet: number; etiketter: string[]; liste: string | null; valg: { dag: string; fra: number; til: number }[];
}
export interface Grunnlag {
  idag: string; minutt: number; avvist?: { tekst: string; nr?: number }[];
  mapper?: { id: string; navn: string }[]; lister?: { id: string; navn: string; mappe?: string | null; innboks?: boolean }[]; valgtListe?: string | null;
}
export const UKEDAGER: string[];
export const MAANEDER: string[];
export const GJENTAKELSER: Record<string, Gjentakelse>;
export function tolk(tekst: string, o: Grunnlag): Tolket;
export function naa(tid?: Date, sone?: string): { idag: string; minutt: number };
export function pluss(dag: string, dager: number): string;
export function mellom(a: string, b: string): number;
export function ukedag(dag: string): number;
export function dagerI(aar: number, maaned: number): number;
export function plussMaaneder(dag: string, n: number, anker?: number): string;
export function neste(dag: string, rep: Gjentakelse | string | null, anker?: number): string | null;
