// Lar appen bruke Skjold-serverens eget sertifikat på hjemmenettet. Se README.md i denne mappa.
// Gjelder alt appen henter: API, bilder, nedlastinger og avspilling. Sertifikatkontrollen er alltid på.
import { requireOptionalNativeModule } from 'expo';

/** Utstedersertifikatet til installasjonen: DER i base64, og kjennemerket `sha256:<64 hex>`. */
export type Utsteder = { pin: string; der: string };

type Native = {
  sett(verter: string[], der: string, pin: string): boolean;
  fjern(): void;
  avvist(): boolean;
};

const native = requireOptionalNativeModule<Native>('SkjoldTillit');

/**
 * Lås vertene til utstederen: bare sertifikater fra den godtas der. Bare private IPv4-adresser og skjold.local tas imot.
 * Alle andre adresser har vanlig kontroll. Erstatter det som var satt før. Svarer false når noe er ugyldig (da er ingenting låst).
 */
export function settTillit(verter: string[], utsteder: Utsteder | null | undefined): boolean {
  if (!native) return false;
  if (!verter.length || !utsteder) { native.fjern(); return false; }
  return native.sett(verter, utsteder.der, utsteder.pin);
}

/** Har en låst adresse svart med et annet sertifikat siden sist du spurte? */
export const tillitAvvist = (): boolean => native?.avvist() ?? false;
