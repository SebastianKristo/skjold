import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Icon } from './icons';

export type Prikk = 'gronn' | 'gul' | 'rod' | 'gra';

/**
 * Én rad under «Tilkoblinger» i Administrasjon: logo, tittel, status og én linje.
 * Feltene ligger i en sammenleggbar del under raden («Endre»).
 */
export function TilkoblingRad({ ikon, farge, tittel, prikk, status, linje, hjelp, handling = 'Endre', apen, settApen, children }: {
  ikon: string;
  farge: string;
  tittel: string;
  prikk: Prikk;
  status: string;
  linje: ComponentChildren;
  hjelp?: string;
  handling?: string;
  apen: boolean;
  settApen: (a: boolean) => void;
  children?: ComponentChildren;
}) {
  const [visHjelp, settVisHjelp] = useState(false);
  return (
    <div class={`tilkobling${apen ? ' apen' : ''}`}>
      <div class="tilkobling-hode">
        <span class="tilkobling-logo" style={{ '--farge': farge }}><Icon name={ikon} size={20} /></span>
        <div class="tilkobling-tekst">
          <div class="tilkobling-tittel">
            <b>{tittel}</b>
            {hjelp && (
              <button class={`ikonknapp liten${visHjelp ? ' pa' : ''}`} title="Hva er dette?" aria-label={`Om ${tittel}`} aria-expanded={visHjelp} onClick={() => settVisHjelp(!visHjelp)}>
                <Icon name="help" size={16} />
              </button>
            )}
            <span class={`status-prikk ${prikk}`}>{status}</span>
          </div>
          <div class="tilkobling-linje">{linje}</div>
        </div>
        {children && <button class="knapp liten" aria-expanded={apen} onClick={() => settApen(!apen)}>{apen ? 'Lukk' : handling}</button>}
      </div>
      {hjelp && visHjelp && <p class="tilkobling-hjelp">{hjelp}</p>}
      {apen && children && <div class="tilkobling-innhold">{children}</div>}
    </div>
  );
}

/** Liten merknad bak en adresse, f.eks. «fra Skjold Cloud». */
export const Merknad = ({ children }: { children: ComponentChildren }) => <span class="merknad">{children}</span>;

/** «Overstyr adresse»: feltene som overstyrer det Drive fant selv. */
export function Overstyr({ open, children }: { open?: boolean; children: ComponentChildren }) {
  return (
    <details class="overstyr" open={open}>
      <summary><Icon name="caret" size={16} /> Overstyr adresse</summary>
      <div class="overstyr-innhold">{children}</div>
    </details>
  );
}

/** Adressen uten https:// og skråstrek på slutten, til korte linjer. */
export const kortAdresse = (u: string) => u.replace(/^https?:\/\//, '').replace(/\/$/, '');
