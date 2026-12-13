// Små deler som flere verktøy bruker: KaTeX-forhåndsvisning, innsetting ved markøren og operatorknapper.
import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/contrib/mhchem';

/** LaTeX som KaTeX (feil vises som rød tekst, ikke som unntak). */
export function Tex({ src, blokk = false, style }: { src: string; blokk?: boolean; style?: React.CSSProperties }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(src || '\\;', { throwOnError: false, displayMode: blokk, strict: 'ignore', trust: false });
    } catch {
      return '';
    }
  }, [src, blokk]);
  return <span style={style} dangerouslySetInnerHTML={{ __html: html }} />;
}

/**
 * Setter inn tekst ved markøren i et tekstfelt. «□» i teksten blir plassholdere: den første markeres, så man kan
 * skrive rett inn i den. Returnerer den nye verdien.
 */
export function settInnVed(el: HTMLInputElement | HTMLTextAreaElement | null, verdi: string, tekst: string, sett: (v: string) => void) {
  const start = el?.selectionStart ?? verdi.length, slutt = el?.selectionEnd ?? verdi.length;
  const valgt = verdi.slice(start, slutt);
  // Er noe markert, havner det i første plassholder (f.eks. markér «x» og trykk √ → \sqrt{x}).
  let inn = tekst;
  if (valgt && inn.includes('□')) inn = inn.replace('□', valgt);
  const ny = verdi.slice(0, start) + inn + verdi.slice(slutt);
  sett(ny.replace(/□/g, ' '));
  const p = inn.indexOf('□');
  requestAnimationFrame(() => {
    if (!el) return;
    el.focus();
    if (p >= 0) el.setSelectionRange(start + p, start + p + 1);
    else el.setSelectionRange(start + inn.length, start + inn.length);
  });
}

export const LOGIKK_KNAPPER: [string, string, string][] = [
  ['∧', ' AND ', 'og (AND)'],
  ['∨', ' OR ', 'eller (OR)'],
  ['¬', 'NOT ', 'ikke (NOT)'],
  ['⊕', ' XOR ', 'eksklusiv eller (XOR)'],
  ['→', ' → ', 'implikasjon'],
  ['↔', ' ↔ ', 'ekvivalens'],
  ['( )', '(□)', 'parentes']
];

/** Knapper for de logiske operatorene. Setter inn i feltet som sist hadde fokus. */
export function OperatorKnapper({ felt, verdi, sett }: { felt: React.RefObject<HTMLInputElement>; verdi: string; sett: (v: string) => void }) {
  return (
    <div className="sv-knapper" role="toolbar" aria-label="Operatorer">
      {LOGIKK_KNAPPER.map(([g, t, n]) => (
        <button key={g} type="button" className="sv-knapp sv-liten" title={n} aria-label={n}
          onMouseDown={e => e.preventDefault()} onClick={() => settInnVed(felt.current, verdi, t, sett)}>{g}</button>
      ))}
    </div>
  );
}

/** Feltene som de fleste figurer har: bildetekst og etikett (til \cref). */
export function TekstOgEtikett({ modell, sett, prefiks = 'fig' }: { modell: any; sett: (m: any) => void; prefiks?: string }) {
  return (
    <div className="sv-rekke">
      <label className="sv-felt" style={{ flex: '3 1 220px' }}>Bildetekst
        <input value={modell.tekst || ''} onChange={e => sett({ ...modell, tekst: e.target.value })} placeholder="Tom = uten bildetekst" />
      </label>
      <label className="sv-felt" style={{ flex: '1 1 140px' }}>Etikett (til kryssreferanser)
        <input className="sv-mono" value={modell.etikett || ''} onChange={e => sett({ ...modell, etikett: e.target.value.replace(/\s/g, '') })} placeholder={prefiks + ':navn'} />
      </label>
    </div>
  );
}

export const nyEtikett = (p: string) => `${p}:${Math.random().toString(36).slice(2, 6)}`;
