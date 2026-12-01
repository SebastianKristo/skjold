// Påloggede enheter og egne passkeyer for Drive (lokale brukere). Se drive/docs/KONTRAKT.md.
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { api, ApiError } from './api';

export interface Okt {
  /** Kort offentlig id (aldri tokenet). */
  id: string;
  device: string;
  device_name: string | null;
  ip: string | null;
  method: 'passord' | 'passkey' | 'skjold' | 'kode' | 'oppsett';
  created_at: number;
  last_seen_at: number;
  current: boolean;
}

export interface Passkey {
  id: string;
  name: string;
  created_at: number;
  last_used_at: number | null;
  backed_up: boolean;
  provider: string | null;
}

export const METODE: Record<Okt['method'], string> = {
  passord: 'Passord', passkey: 'Passkey', skjold: 'Skjold', kode: 'Kode/QR', oppsett: 'Oppsett',
};

export const kanPasskey = () => {
  try {
    return browserSupportsWebAuthn();
  } catch {
    return false;
  }
};

/** Brukeren avbrøt dialogen i nettleseren (ikke en feil å vise). */
export const avbrutt = (e: unknown) => e instanceof Error && (e.name === 'NotAllowedError' || e.name === 'AbortError');

/** Feilmeldingen fra nettleseren eller serveren, på norsk. */
export function passkeyFeil(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error && e.name === 'InvalidStateError') return 'Denne passkeyen er allerede registrert';
  if (e instanceof Error && e.name === 'SecurityError') return 'Passkey virker bare på https eller localhost';
  return 'Passkeyen virket ikke';
}

/** «Logg inn med passkey»: nettleseren viser passkeyene den har for denne adressen. Ingen brukernavn. */
export async function loggInnMedPasskey() {
  const { challengeId, options } = await api.post<{ challengeId: string; options: any }>('/api/auth/passkey/options');
  const response = await startAuthentication({ optionsJSON: options });
  return api.post('/api/auth/passkey/verify', { challengeId, response, device_name: 'Nettleser' });
}

/** Lag en ny passkey for Drive. */
export async function registrerPasskey(name: string) {
  const options = await api.post<any>('/api/me/passkeys/register/options');
  const response = await startRegistration({ optionsJSON: options });
  return api.post<Passkey>('/api/me/passkeys/register/verify', { response, name: name.trim() || undefined });
}
