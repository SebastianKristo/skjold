// Feilsøkingsloggen: de siste hendelsene i appen, til «Feilsøking» nederst i Innstillinger.
// Ren logikk uten React Native, så den kan testes i Node (test/feilsoklogg.test.ts).
// Loggen skal aldri inneholde adresser, tilgang eller navn: alt som ligner, vaskes bort før det lagres.

export type Linje = { t: number; kilde: string; tekst: string };

export const MAKS = 400;

/** Fjerner adresser, tilgang og e-post fra en tekst. */
export function vask(tekst: string): string {
  return tekst
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[adresse]')
    .replace(/\bskm_[0-9a-f]+/gi, '[tilgang]')
    .replace(/\b(token|key|passord|password|authorization)=\S+/gi, '$1=[skjult]')
    .replace(/\b[\w.+-]+@[\w-]+(\.[\w-]+)+\b/g, '[e-post]')
    .replace(/\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b/g, '[ip]')
    .slice(0, 300);
}

export function lagLogg(maks = MAKS) {
  let linjer: Linje[] = [];
  const lyttere = new Set<() => void>();
  const si = () => lyttere.forEach((f) => f());
  return {
    legg(kilde: string, tekst: string, t = Date.now()) {
      const neste = linjer.length >= maks ? linjer.slice(linjer.length - maks + 1) : linjer.slice();
      neste.push({ t, kilde: vask(kilde).slice(0, 24), tekst: vask(tekst) });
      linjer = neste;
      si();
    },
    les: () => linjer,
    sett(ny: Linje[]) { linjer = ny.slice(-maks); si(); },
    tom() { linjer = []; si(); },
    abonner(f: () => void) { lyttere.add(f); return () => { lyttere.delete(f); }; },
  };
}

const to = (n: number) => String(n).padStart(2, '0');
export function klokke(t: number): string {
  const d = new Date(t);
  return `${to(d.getHours())}:${to(d.getMinutes())}:${to(d.getSeconds())}`;
}

/** Loggen som tekst, eldst først, med hode. */
export function somTekst(linjer: Linje[], hode: string[]): string {
  return [...hode, '', ...linjer.map((l) => `${klokke(l.t)}  ${l.kilde.padEnd(9)} ${l.tekst}`)].join('\n');
}

/** Leser en lagret logg. Ugyldig innhold gir en tom logg. */
export function lesLagret(tekst: string | null | undefined): Linje[] {
  try {
    const data: unknown = JSON.parse(tekst || '[]');
    if (!Array.isArray(data)) return [];
    return data.filter((l): l is Linje => Boolean(l) && typeof l.t === 'number' && typeof l.kilde === 'string' && typeof l.tekst === 'string').slice(-MAKS);
  } catch {
    return [];
  }
}
