// Typer for de visuelle verktøyene (implementert i index.js og filene ved siden av).
export type Tre = { op: string; n?: string; v?: any; a?: Tre; b?: Tre; f?: string };
export class UttrykkFeil extends Error { pos: number }
export class PlottFeil extends Error { pos: number }
export function lesUttrykk(tekst: string): Tre;
export function variabler(tre: Tre): string[];
export function regn(tre: Tre, env: Record<string, boolean>): boolean;
export function tilLatex(tre: Tre, stil?: 'logikk' | 'boolsk', forelder?: number): string;
export function tilTekst(tre: Tre, forelder?: number): string;
export function kombinasjoner(n: number): number[][];
export function regnTabell(modell: any): { variabler: string[]; rader: { inn: number[]; ut: (0 | 1 | 'X')[] }[]; feil: { kolonne: number; melding: string; pos: number }[] };
export function sannhetstabellLatex(modell: any): string;

export function gray(n: number): string[];
export function oppsett(n: number): { kart: number; kartVar: number; radVar: number; kolVar: number; rader: number; kolonner: number };
export function minterm(n: number, k: number, r: number, c: number): number;
export function rute(n: number, m: number): { k: number; r: number; c: number };
export type Ledd = { v: number; m: number; celler: number[] };
export function minimer(n: number, ener: number[], likegyldig?: number[], form?: 'sop' | 'pos'): { ledd: Ledd[]; primer: any[]; form: 'sop' | 'pos'; konstant?: number };
export function forenklet(vars: string[], res: any): { latex: string; tekst: string };
export function løkkeRuter(n: number, celler: number[]): { k: number; r0: number; r1: number; c0: number; c1: number; apenTopp: boolean; apenBunn: boolean; apenVenstre: boolean; apenHoyre: boolean }[];
export const LØKKEFARGER: number[][];
export function karnaughLatex(modell: any): string;
export function primimplikanter(n: number, ener: number[], likegyldig?: number[]): { v: number; m: number }[];
export function dekker(n: number, l: { v: number; m: number }): number[];

export const PORTER: Record<string, { navn: string; inn: number; tikz: string }>;
export function antallInn(type: string): number;
export function kretsLatex(modell: any): string;
export function kretsUttrykk(modell: any): { navn: string; tre: Tre }[];
export function kretsFraUttrykk(tekst: string, utNavn?: string): { elementer: any[]; koblinger: any[] };

export const TIKZ_BIBLIOTEK: string;
export const FORMER: Record<string, string>;
export function nodeTekst(s: string): string;
export function standardForm(art: string, node: any): string;
export function autoOppsett<T = any>(modell: T): T;
export function diagramLatex(modell: any): string;

export function lesFunksjon(tekst: string): Tre;
export function regnFunksjon(tre: Tre, x: number): number;
export function tilPgf(tre: Tre): string;
export function funksjonLatex(tre: Tre): string;
export function punkter(tre: Tre, xmin: number, xmax: number, antall?: number): ([number, number] | null)[];
export const PLOTTFARGER: string[];
export function plottLatex(modell: any): string;

export function celleTekst(s: string): string;
export function lesInnlimt(tekst: string): string[][];
export function slåttSammen(modell: any, r: number, c: number): { r: number; c: number; rs?: number; cs?: number; start: boolean } | null;
export function trengerMultirow(modell: any): boolean;
export function tabellLatex(modell: any): string;

export const MERKE: string;
export const VERKTØY: { art: string; navn: string; ikon: string; om: string; sok: string }[];
export function lagMerke(art: string, modell: any): string;
export function lesMerke(src: string): { art: string; modell: any } | null;
export function kjemiLatex(modell: any): string;
export function enhetLatex(modell: any): string;
export function pakkerFor(art: string, modell?: any): string[];
export function verktøyLatex(art: string, modell: any): string;
export function verktøyBlokk(art: string, modell: any): string;
export function medPakker(pre: string[] | undefined, linjer: string[]): string[];
