import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Icon } from './icons';
import { navigate } from '../router';

export type Prikk = 'gronn' | 'gul' | 'rod' | 'gra';

// Felles deler for Administrasjon og Innstillinger: seksjoner, statuskort og rader med én linje og én handling.

/** En seksjon med tittel, valgfritt antall og knapper til høyre. */
export function Seksjon({ tittel, antall, right, children }: { tittel: string; antall?: number; right?: ComponentChildren; children: ComponentChildren }) {
  return (
    <section class="admin-seksjon">
      <header>
        <h2>{tittel}{antall != null && <span class="antall mono">{antall}</span>}</h2>
        {right}
      </header>
      {children}
    </section>
  );
}

/** Ett statuskort øverst på siden: etikett med prikk, verdi og en kort linje (eller en måler). */
export function Flis({ etikett, prikk, verdi, children }: { etikett: string; prikk?: Prikk; verdi: ComponentChildren; children?: ComponentChildren }) {
  return (
    <div class="oversikt-flis">
      <span class="oversikt-etikett">{prikk && <i class={`prikk-liten ${prikk}`} />}{etikett}</span>
      <b>{verdi}</b>
      <small>{children}</small>
    </div>
  );
}

/**
 * Én rad: logo, tittel, status og én linje. Feltene ligger i en sammenleggbar del under raden («Endre»).
 * `knapp` er en egen handling (f.eks. «Kopier») når raden ikke har felt, eller i tillegg til dem.
 * `logo` erstatter ikonet (f.eks. med et profilbilde).
 */
export function TilkoblingRad({ ikon, farge, logo, tittel, prikk, status, linje, hjelp, handling = 'Endre', knapp, apen = false, settApen, children }: {
  ikon?: string;
  farge?: string;
  logo?: ComponentChildren;
  tittel: string;
  prikk?: Prikk;
  status?: string;
  linje: ComponentChildren;
  hjelp?: string;
  handling?: string;
  knapp?: ComponentChildren;
  apen?: boolean;
  settApen?: (a: boolean) => void;
  children?: ComponentChildren;
}) {
  const [visHjelp, settVisHjelp] = useState(false);
  return (
    <div class={`tilkobling${apen ? ' apen' : ''}`}>
      <div class="tilkobling-hode">
        {logo ?? <span class="tilkobling-logo" style={{ '--farge': farge ?? 'var(--dempet)' }}><Icon name={ikon ?? 'info'} size={20} /></span>}
        <div class="tilkobling-tekst">
          <div class="tilkobling-tittel">
            <b>{tittel}</b>
            {hjelp && (
              <button class={`ikonknapp liten${visHjelp ? ' pa' : ''}`} title="Hva er dette?" aria-label={`Om ${tittel}`} aria-expanded={visHjelp} onClick={() => settVisHjelp(!visHjelp)}>
                <Icon name="help" size={16} />
              </button>
            )}
            {status && <span class={`status-prikk ${prikk ?? 'gra'}`}>{status}</span>}
          </div>
          <div class="tilkobling-linje">{linje}</div>
        </div>
        {(knapp || (children && settApen)) && (
          <div class="tilkobling-knapper">
            {knapp}
            {children && settApen && <button class="knapp liten" aria-expanded={apen} onClick={() => settApen(!apen)}>{apen ? 'Lukk' : handling}</button>}
          </div>
        )}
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

/**
 * Innstillinger og Administrasjon er én side med to faner (Administrasjon bare for admin). Fanene er lenker, så
 * /innstillinger og /admin virker som før.
 */
export function InnstillingerFaner({ aktiv, admin }: { aktiv: 'meg' | 'admin'; admin: boolean }) {
  const lenke = (til: string) => (e: Event) => { e.preventDefault(); navigate(til); };
  return (
    <header class="innst-hode">
      <h1 class="sidetittel">Innstillinger</h1>
      {admin && (
        <nav class="innst-faner" role="tablist" aria-label="Innstillinger">
          <a href="/innstillinger" role="tab" aria-selected={aktiv === 'meg'} class={aktiv === 'meg' ? 'pa' : ''} onClick={lenke('/innstillinger')}><Icon name="users" size={16} />Min konto</a>
          <a href="/admin" role="tab" aria-selected={aktiv === 'admin'} class={aktiv === 'admin' ? 'pa' : ''} onClick={lenke('/admin')}><Icon name="admin" size={16} />Administrasjon</a>
        </nav>
      )}
    </header>
  );
}
