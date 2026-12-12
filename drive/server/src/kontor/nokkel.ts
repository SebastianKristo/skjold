import { createHash, createHmac, randomBytes } from 'node:crypto';
import { safeEqual } from '../auth.js';

/**
 * Tilgangsnøklene motoren bruker mot WOPI (access_token). Én nøkkel gjelder én fil og én bruker (eller én delelenke),
 * har kort levetid og er signert med HMAC-SHA256. Tilgangen sjekkes likevel på nytt ved hvert kall, så en deling
 * som stoppes eller endres til «Kan se», virker med en gang.
 */
export interface Nøkkel {
  /** Fil-id. */
  f: string;
  /** Bruker-id (innlogget), eller null for en delelenke. */
  u: string | null;
  /** Delingen (kind 'link') for gjester, ellers null. */
  s: string | null;
  /** Ba om å redigere (1) eller bare se (0). Den faktiske rollen sjekkes ved hvert kall. */
  w: 0 | 1;
  /** Nettleserens opprinnelse (PostMessageOrigin), f.eks. https://drive.eksempel.no. */
  o: string;
  /**
   * Den offentlige id-en til Drive-økten nøkkelen ble laget fra. Logges økten ut (også med «Logg ut alle andre»),
   * slutter nøkkelen å virke ved neste kall. Mangler for gjester.
   */
  k?: string;
  /** Navnet gjesten oppga (bare for delelenker). */
  g?: string;
  /**
   * Passordet på delelenken da nøkkelen ble laget (et kort avtrykk, se `passordAvtrykk`). Får lenken nytt passord, eller
   * passord for første gang, slutter nøkkelen å virke. Bare for delelenker.
   */
  h?: string;
  /**
   * Økten kom fra Kontor-appene (engangslenken). Da gjelder «Lagre i Skjold Drive» av/på (lagring.ts). Mangler for
   * nettleseren i Drive, som alltid lagrer fortløpende.
   */
  a?: 1;
  /** Utløper (ms siden 1970). */
  e: number;
  /** Tilfeldig, så to nøkler aldri er like. */
  n: string;
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');

export class Nøkler {
  private readonly key: Buffer;
  constructor(secret: string, formål = 'skjold-kontor-wopi') {
    this.key = createHmac('sha256', secret).update(formål).digest();
  }

  private sign(data: string) {
    return createHmac('sha256', this.key).update(data).digest('base64url');
  }

  lag(n: Omit<Nøkkel, 'n' | 'e'>, levetidMs: number, nå = Date.now()): { token: string; ttl: number; data: Nøkkel } {
    const data: Nøkkel = { ...n, e: nå + levetidMs, n: randomBytes(9).toString('base64url') };
    const body = b64(JSON.stringify(data));
    return { token: `${body}.${this.sign(body)}`, ttl: data.e, data };
  }

  /** Gir innholdet, eller null hvis nøkkelen er ugyldig, endret eller utløpt. */
  les(token: unknown, nå = Date.now()): Nøkkel | null {
    if (typeof token !== 'string' || token.length > 2048) return null;
    const i = token.indexOf('.');
    if (i < 1) return null;
    const body = token.slice(0, i);
    if (!safeEqual(token.slice(i + 1), this.sign(body))) return null;
    try {
      const d = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Nøkkel;
      if (typeof d.f !== 'string' || typeof d.e !== 'number' || d.e < nå) return null;
      return d;
    } catch {
      return null;
    }
  }
}

/** Et kort avtrykk av passordet på en delelenke («» uten passord). Endres passordet, endres avtrykket. */
export const passordAvtrykk = (passwordHash: string | null | undefined): string =>
  passwordHash ? createHash('sha256').update(passwordHash).digest('base64url').slice(0, 16) : '';
