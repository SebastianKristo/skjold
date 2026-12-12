import { api } from './api';

/** Tofaktor med kode (TOTP) for innlogging med passord. Se bilder/docs/KONTRAKT.md («Tofaktor»). */

export interface TofaktorStatus {
  enabled: boolean;
  recoveryLeft: number;
  hasPassword: boolean;
}

export async function tofaktorStatus(): Promise<TofaktorStatus> {
  const r = await api.req<{ enabled?: boolean; recovery_left?: number; has_password?: boolean }>('/api/me/2fa');
  return { enabled: Boolean(r?.enabled), recoveryLeft: Number(r?.recovery_left ?? 0), hasPassword: r?.has_password !== false };
}

/** Start oppsettet (krever passordet). Gir hemmeligheten og otpauth-adressen til QR-koden. */
export async function startTofaktor(password: string): Promise<{ secret: string; uri: string }> {
  return api.req('/api/me/2fa/setup', { method: 'POST', body: { password } });
}

/** Slå på med første kode. Gir reservekodene (vises bare én gang). */
export async function slaaPaaTofaktor(code: string): Promise<string[]> {
  const r = await api.req<{ recovery_codes?: string[] }>('/api/me/2fa/enable', { method: 'POST', body: { code: code.trim() } });
  return r?.recovery_codes ?? [];
}

/** Slå av, eller lag nye reservekoder: med en kode (eller reservekode) eller passordet. */
export async function slaaAvTofaktor(bevis: { code: string } | { password: string }) {
  await api.req('/api/me/2fa/disable', { method: 'POST', body: bevis });
}

export async function nyeReservekoder(bevis: { code: string } | { password: string }): Promise<string[]> {
  const r = await api.req<{ recovery_codes?: string[] }>('/api/me/2fa/recovery', { method: 'POST', body: bevis });
  return r?.recovery_codes ?? [];
}

/** Hemmeligheten i grupper på fire, lettere å skrive av: «JBSW Y3DP …». */
export const grupper = (s: string) => s.replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim();
