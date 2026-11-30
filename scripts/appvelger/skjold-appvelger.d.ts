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
}
export function lagAppvelgerKnapp(valg?: AppvelgerValg): HTMLButtonElement & { lukk: () => void };
export default lagAppvelgerKnapp;
