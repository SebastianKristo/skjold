// Lenken Skjold Drive åpner en fil med i appen: `<skjema>://fil?id=<fil-id>&server=<Drive-adressen>&navn=<filnavn>`
// (skjolddokument://, skjoldregneark://, skjoldpresentasjon:// eller skjoldkontor://). Drive-appen lager den i
// drive/app/src/core/kontorApper.ts. Skjermen app/fil.tsx tar imot den. Ren TypeScript, så testene kan bruke den.

export interface FilLenke { id: string; server: string; navn: string }

const tekst = (v: unknown) => (Array.isArray(v) ? String(v[0] ?? '') : typeof v === 'string' ? v : '').trim();

/** Parameterne fra ruten (expo-router har allerede dekodet dem). Uten fil-id: null. */
export function lesFilLenke(p: Record<string, unknown>): FilLenke | null {
  const id = tekst(p.id);
  if (!id) return null;
  return { id, server: tekst(p.server), navn: tekst(p.navn) };
}

/**
 * Det som avgjør om to adresser er samme server: vert, port og sti. Protokollen telles ikke (http og https til samme
 * vert er samme Drive). «HTTPS://Drive.eksempel.no:443/» → «drive.eksempel.no». Ugyldig: tom.
 */
export function serverNøkkel(adresse: string): string {
  let a = adresse.trim();
  if (!a) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(a)) a = `http://${a}`;
  try {
    const u = new URL(a);
    const sti = u.pathname.replace(/\/+$/, '');
    return `${u.host}${sti}`.toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Hører lenken til serveren appen er logget inn på? Uten server i lenken: ja (eldre lenker). Uten innlogging: nei.
 */
export function sammeServer(lenke: string, innlogget: string): boolean {
  if (!lenke.trim()) return true;
  const a = serverNøkkel(lenke);
  const b = serverNøkkel(innlogget);
  return Boolean(a && b && a === b);
}

/** Til visning: «https://drive.eksempel.no» → «drive.eksempel.no». */
export const visServer = (adresse: string) => adresse.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
