// Ren logikk for useBevarSide (src/bevarSide.ts), uten React og expo-router, så den kan testes (test/bevarSide.test.ts).

export type Side = { pathname: string; params: Record<string, string> };

/**
 * Siden appen skal tilbake til etter at oppsettet er byttet (smalt ↔ bredt), eller null når det ikke trengs (forsiden).
 * Parametere som allerede står i stien (/album/abc → id = abc) tas ikke med en gang til, ellers havner de også i
 * spørringen (?id=abc).
 */
export function sideEtterBytte(pathname: string, params: Record<string, string | string[] | undefined>): Side | null {
  if (!pathname || pathname === '/') return null;
  const deler = new Set(pathname.split('/').filter(Boolean).map((d) => decodeURIComponent(d)));
  const rest: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    const verdi = Array.isArray(v) ? v.join('/') : v;
    if (verdi === undefined || verdi === '') continue;
    if (Array.isArray(v) ? v.every((x) => deler.has(x)) : deler.has(verdi)) continue;
    rest[k] = verdi;
  }
  return { pathname, params: rest };
}
