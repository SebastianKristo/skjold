/** Typene til skjold-appvelger.js (Skjold-appvelgeren). */
export interface AppvelgerApp {
  id: string;
  name: string;
  description?: string;
  color?: string;
  url: string | null;
  her?: boolean;
}
export interface AppvelgerSvar {
  cloud_url: string | null;
  apps: AppvelgerApp[];
}
export interface AppvelgerValg {
  endepunkt?: string;
  hent?: (endepunkt: string) => Promise<AppvelgerSvar>;
  åpne?: (app: AppvelgerApp) => void;
  tema?: 'auto' | 'mork' | 'lys' | (() => 'auto' | 'mork' | 'lys');
  klasse?: string;
  fot?: string;
  /** Egen lagring av favorittene (id-er i valgt rekkefølge; null = standard). Uten den: localStorage. */
  favoritter?: { les?: () => string[] | null; lagre?: (liste: string[] | null) => void };
}
export function lagAppvelgerKnapp(valg?: AppvelgerValg): HTMLButtonElement & { lukk: () => void };
/** Åpner tjenesten i appen når den er installert (Capacitor-appene og Chrome på Android), ellers nettsiden med `nettside`. */
export function åpneSkjoldApp(app: AppvelgerApp, nettside?: (url: string) => void): void;
/** Nøkkelen favorittene lagres under i localStorage. */
export const FAVORITT_NØKKEL: string;
/** Antall standardfavoritter før brukeren har valgt selv. */
export const ANTALL_STANDARD: number;
/** Standardfavorittene: de første tjenestene som kan åpnes herfra. */
export function standardFavoritter(apps: AppvelgerApp[]): string[];
/** Deler lista i favoritter (valgt rekkefølge) og resten. */
export function delFavoritter(apps: AppvelgerApp[], valgte: string[] | null): { favoritter: AppvelgerApp[]; resten: AppvelgerApp[] };
export default lagAppvelgerKnapp;
