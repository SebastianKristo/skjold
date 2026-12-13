// Forslag fra brukerne du alt kjenner (de du deler tjenester eller hjem med), under et e-postfelt.
// Brukes i «Inviter person» og når du legger til noen i familien.
import { useEffect, useState } from 'preact/hooks';
import { kall } from './felles';
import { Avatar } from './nye';

export interface KjentBruker { epost: string; navn: string; bilde?: string; delt: number; invitert: boolean }

let lager: Promise<KjentBruker[]> | null = null;

/** Brukerne du deler med (hentes én gang per side). */
export function hentKjente(): Promise<KjentBruker[]> {
  if (!lager) {
    lager = kall<{ personer: { epost: string; navn: string; bilde?: string; servere: unknown[]; steder: unknown[]; invitert: unknown }[] }>('GET', '/api/hjem/konto/personer')
      .then((r) => r.personer.map((p) => ({ epost: p.epost, navn: p.navn, bilde: p.bilde, delt: p.servere.length + p.steder.length, invitert: Boolean(p.invitert) })))
      .catch(() => { lager = null; return []; });
  }
  return lager;
}

/** Glem lista, så den hentes på nytt (etter at noen er lagt til eller fjernet). */
export const glemKjente = () => { lager = null; };

export function useKjente(): KjentBruker[] {
  const [l, setL] = useState<KjentBruker[]>([]);
  useEffect(() => { void hentKjente().then(setL); }, []);
  return l;
}

/** Filtrer på det som er skrevet (navn eller e-post), uten dem som skal holdes utenfor. */
export function filtrer(l: KjentBruker[], tekst: string, utenom: string[] = [], maks = 6): KjentBruker[] {
  const q = tekst.trim().toLowerCase();
  const ut = new Set(utenom.map((e) => e.toLowerCase()));
  return l.filter((p) => !ut.has(p.epost.toLowerCase()) && (!q || p.epost.toLowerCase().includes(q) || (p.navn || '').toLowerCase().includes(q))).slice(0, maks);
}

/** Lista under feltet. `hint` er teksten til høyre («Legg til», «Endre»). */
export function Brukerforslag({ forslag, velg, tittel = 'BRUKERE DU DELER MED', hint, id }: {
  forslag: KjentBruker[]; velg: (p: KjentBruker) => void; tittel?: string; hint: (p: KjentBruker) => string; id?: string;
}) {
  if (!forslag.length) return null;
  return (
    <div class="k-forslag" id={id} role="listbox" aria-label="Brukere du deler med">
      <span class="mono">{tittel}</span>
      {forslag.map((p) => (
        <button key={p.epost} role="option" onMouseDown={(e) => e.preventDefault()} onClick={() => velg(p)}>
          <Avatar bilde={p.bilde} navn={p.navn || p.epost} px={34} ring={false} />
          <span class="k-forslag-tekst"><b>{p.navn || p.epost.split('@')[0]}</b><small>{p.epost}</small></span>
          <span class="k-forslag-hint">{hint(p)}</span>
        </button>
      ))}
    </div>
  );
}
