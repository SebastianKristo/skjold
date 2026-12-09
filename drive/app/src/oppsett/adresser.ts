// Finn serveren på hjemmenettet, felles for Skjold-appene (lik i drive/app/src/oppsett/ og bilder/app/src/oppsett/).
//
// Appen prøver først kjente navn (f.eks. skjold-drive.local), så alle adressene i nettet telefonen er på.
// Kjenner ikke appen sin egen IP-adresse (`egenIp` mangler eller svarer ikke), prøves de vanligste hjemmenettene.

import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

export interface Funnet { url: string; versjon?: string }

export interface SokOppsett {
  /** Porten serveren svarer på. */
  port: number;
  /** Vertsnavn som prøves først (uten http og port). */
  navn: string[];
  /** Sjekk om en adresse er riktig server. Gir null hvis ikke. */
  prov: (url: string, ms: number) => Promise<Funnet | null>;
  /** Telefonens IP-adresse på nettet, når appen kan lese den. */
  egenIp?: () => Promise<string | null>;
}

/** De vanligste hjemmenettene, når appen ikke vet hvilket nett telefonen er på. */
const VANLIGE = ['192.168.1', '192.168.0', '10.0.0', '192.168.10', '10.0.1'];

/** Hent JSON fra adressen med tidsfrist. Null hvis den ikke svarte. */
export async function hentMedFrist<T = unknown>(url: string, ms: number): Promise<T | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return (await res.json().catch(() => null)) as T | null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/** Let etter serveren. `funnet` kalles for hver server som svarer. */
export async function sokEtterServer(o: SokOppsett, funnet: (f: Funnet) => void, avbrutt: () => boolean): Promise<void> {
  const sett = new Set<string>();
  const treff = (f: Funnet | null) => {
    if (f && !sett.has(f.url) && !avbrutt()) { sett.add(f.url); funnet(f); }
  };
  await Promise.all(o.navn.map((n) => o.prov(`http://${n}:${o.port}`, 1500).then(treff)));
  let nett: string[] = [];
  try {
    const ip = (await o.egenIp?.()) ?? null;
    const m = ip?.match(/^(\d+\.\d+\.\d+)\.\d+$/);
    if (m && ip !== '0.0.0.0') nett = [m[1]];
  } catch { /* uten nettverksmodul */ }
  if (!nett.length) nett = VANLIGE;
  for (const n of nett) {
    const verter = Array.from({ length: 254 }, (_, i) => `http://${n}.${i + 1}:${o.port}`);
    for (let i = 0; i < verter.length; i += 48) {
      if (avbrutt()) return;
      await Promise.all(verter.slice(i, i + 48).map((u) => o.prov(u, 900).then(treff)));
    }
    // Uten kjent nett: stopp i det første nettet der noe svarte.
    if (sett.size) return;
  }
}

/** Søk mens `aktiv` er sann (oppsettskjermen er åpen). Ikke i nettleseren. */
export function useServerSok(aktiv: boolean, o: SokOppsett, valgt?: (f: Funnet) => void) {
  const [soker, setSoker] = useState(false);
  const [funnet, setFunnet] = useState<Funnet[]>([]);
  useEffect(() => {
    if (!aktiv || Platform.OS === 'web') return;
    let stopp = false;
    setSoker(true);
    void sokEtterServer(o, (f) => { setFunnet((l) => (l.some((x) => x.url === f.url) ? l : [...l, f])); valgt?.(f); }, () => stopp)
      .finally(() => { if (!stopp) setSoker(false); });
    return () => { stopp = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aktiv]);
  return { soker, funnet };
}
