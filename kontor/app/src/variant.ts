import Constants from 'expo-constants';
import { erKontorFil } from './logikk/filtyper';
import { filtyperFor, variantFor } from './logikk/variant';

// Hvilken app dette er (Skjold Dokument, Regneark, Presentasjon eller den samlede Skjold Kontor). Valget gjøres når
// appen bygges (KONTOR_APP i app.config.ts) og ligger i `extra.kontorApp`.

export const VARIANT = variantFor((Constants.expoConfig?.extra as { kontorApp?: string } | undefined)?.kontorApp);

/** Programmet appen starter med («Ny», maler): det første den har. */
export const HOVEDSLAG = VARIANT.slag[0]!;

/** Bare ett program (Skjold Dokument, Regneark eller Presentasjon)? */
export const ETT_PROGRAM = VARIANT.slag.length === 1;

/** Kan denne appen åpne filen? */
export const erMinFil = (navn: string) => erKontorFil(navn, VARIANT.slag);

/** MIME-typene til filvelgeren. */
export const mineMimer = () => filtyperFor(VARIANT).map((t) => t.mime);
