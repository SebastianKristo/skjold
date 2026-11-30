import { api, normalizeUrl } from './api';

/**
 * «Glemt passordet?» (Skjold Post). Serveren sender lenken via Skjold Cloud. Se docs/SKJOLD_POST.md og
 * bilder/server/src/glemt.ts. Svaret på «send lenke» er det samme om kontoen finnes eller ikke.
 */

/** Kan serveren sende e-post (koblet til Skjold Cloud)? Ellers vises «Spør administratoren av serveren». */
export async function glemtTilgjengelig(url: string): Promise<boolean> {
  const r = await api.req<{ tilgjengelig?: boolean }>('/api/auth/glemt', { base: normalizeUrl(url) }).catch(() => null);
  return Boolean(r?.tilgjengelig);
}

export async function sendGlemt(url: string, brukerEllerEpost: string): Promise<string> {
  const r = await api.req<{ melding?: string }>('/api/auth/glemt', { base: normalizeUrl(url), method: 'POST', body: { bruker_eller_epost: brukerEllerEpost.trim() } });
  return r?.melding ?? 'Hvis kontoen finnes, har vi sendt en e-post.';
}

export interface Nøkkelinfo { epost: string; navn: string; harPassord: boolean }

export async function sjekkNøkkel(url: string, t: string): Promise<Nøkkelinfo> {
  const r = await api.req<{ epost: string; navn: string; har_passord: boolean }>('/api/auth/tilbakestill/sjekk', { base: normalizeUrl(url), method: 'POST', body: { t } });
  return { epost: r.epost, navn: r.navn, harPassord: Boolean(r.har_passord) };
}

export async function lagreNyttPassord(url: string, t: string, passord: string): Promise<void> {
  await api.req('/api/auth/tilbakestill', { base: normalizeUrl(url), method: 'POST', body: { t, passord } });
}

/** Admin: «Send lenke for nytt passord». */
export async function sendLenkeTilBruker(id: string): Promise<{ sent: boolean; reason?: string }> {
  const r = await api.req<{ email: { sent: boolean; reason?: string } }>(`/api/admin/users/${id}/tilbakestill`, { method: 'POST' });
  return r.email;
}

/** Plassholderen for Skjold-brukere uten e-post (`<sub>@skjold`) kan ikke få e-post. */
export const harEkteEpost = (e: string | null | undefined) => Boolean(e && /@[^@]+\.[^@]+$/.test(e) && !/@skjold$/i.test(e));
