/**
 * Gjør adressen entydig før ruting: %-koder for vanlige tegn (bokstaver, tall og -._~) skrives som tegnet selv.
 * Ruteren i Fastify dekoder dem uansett, så uten dette ville `/%61pi/users` treffe `/api/users`, mens sjekkene som
 * ser på `req.url` (innlogging, adminvakter, barneprofiler, Jellyfin-ruteren) ser noe annet. Andre %-koder (som %2F)
 * står urørt.
 */
export function normalizeUrl(url: string): string {
  const s = String(url ?? '/');
  const i = s.indexOf('?');
  const path = i < 0 ? s : s.slice(0, i);
  if (!path.includes('%')) return s;
  return (
    path.replace(/%([0-9a-fA-F]{2})/g, (m, h: string) => {
      const c = String.fromCharCode(parseInt(h, 16));
      return /[A-Za-z0-9\-._~]/.test(c) ? c : m;
    }) + (i < 0 ? '' : s.slice(i))
  );
}
