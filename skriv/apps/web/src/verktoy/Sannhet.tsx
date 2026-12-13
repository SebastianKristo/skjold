// Sannhetstabell: variabler, kolonner med uttrykk (regnes ut) eller verdier fylt inn for hånd.
import React, { useRef, useState } from 'react';
import { regnTabell, lesUttrykk, variabler as uttrykkVariabler, tilLatex } from '@kobling/core/verktoy';
import type { VerktoyProps } from './Verktoy';
import { OperatorKnapper, Tex, TekstOgEtikett, nyEtikett } from './felles';

type Kolonne = { navn: string; uttrykk?: string; verdier?: (0 | 1 | 'X')[] };
type M = { variabler: string[]; kolonner: Kolonne[]; stil: 'logikk' | 'boolsk'; tekst: string; etikett: string };

export const nySannhet = (): M => ({ variabler: ['A', 'B'], kolonner: [{ navn: 'Y', uttrykk: 'A AND B' }], stil: 'logikk', tekst: 'Sannhetstabell.', etikett: nyEtikett('tab') });

const NESTE: Record<string, 0 | 1 | 'X'> = { '0': 1, '1': 'X', X: 0 };

export function Sannhet({ modell, sett }: VerktoyProps<M>) {
  const [fokus, setFokus] = useState(0);
  const felt = useRef<HTMLInputElement>(null);
  const { rader, feil } = regnTabell(modell);
  const n = modell.variabler.length;
  const settKol = (i: number, k: Partial<Kolonne>) => sett({ ...modell, kolonner: modell.kolonner.map((x, j) => (j === i ? { ...x, ...k } : x)) });
  const settVar = (tekst: string) => {
    const v = [...new Set(tekst.split(/[\s,;]+/).map(s => s.trim()).filter(s => /^[A-Za-zÆØÅæøå][\wÆØÅæøå]*$/.test(s)))].slice(0, 8);
    sett({ ...modell, variabler: v });
  };
  const finnVariabler = () => {
    const alle = new Set<string>();
    for (const k of modell.kolonner) if (k.uttrykk) try { uttrykkVariabler(lesUttrykk(k.uttrykk)).forEach(v => alle.add(v)); } catch { /* feilen vises under */ }
    if (alle.size) sett({ ...modell, variabler: [...alle].sort().slice(0, 8) });
  };
  const klikk = (ri: number, ki: number) => {
    const k = modell.kolonner[ki];
    if (k.uttrykk) return;
    const v = [...(k.verdier || Array(1 << n).fill(0))];
    v[ri] = NESTE[String(v[ri] ?? 0)];
    settKol(ki, { verdier: v });
  };
  const aktiv = modell.kolonner[fokus] || modell.kolonner[0];
  return (
    <>
      <div className="sv-rekke">
        <label className="sv-felt" style={{ flex: '2 1 220px' }}>Variabler (inntil 8, skilt med komma)
          <input key={modell.variabler.join()} className="sv-mono" defaultValue={modell.variabler.join(", ")} onBlur={e => settVar(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') settVar((e.target as HTMLInputElement).value); }} />
        </label>
        <button className="sv-knapp" onClick={finnVariabler} title="Hent variablene fra uttrykkene">Finn fra uttrykkene</button>
        <label className="sv-felt" style={{ flex: '1 1 150px' }}>Skrivemåte
          <select value={modell.stil} onChange={e => sett({ ...modell, stil: e.target.value as M['stil'] })}>
            <option value="logikk">Logikk (∧ ∨ ¬)</option>
            <option value="boolsk">Boolsk (· + strek over)</option>
          </select>
        </label>
      </div>
      <div className="sv-kort" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {modell.kolonner.map((k, i) => {
          const f = feil.find(x => x.kolonne === i);
          let tex = '';
          if (k.uttrykk) try { tex = tilLatex(lesUttrykk(k.uttrykk), modell.stil); } catch { /* vises som feil */ }
          return (
            <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div className="sv-rekke" style={{ alignItems: 'center' }}>
                <input className="sv-inn sv-mono" style={{ width: 70 }} aria-label="Navn på kolonnen" value={k.navn} onChange={e => settKol(i, { navn: e.target.value })} />
                <span>=</span>
                {k.uttrykk != null ? (
                  <input ref={fokus === i ? felt : undefined} className="sv-inn sv-mono" style={{ flex: 1, minWidth: 160, borderColor: f ? 'var(--sv-feil)' : undefined }}
                    aria-label="Uttrykk" value={k.uttrykk} onFocus={() => setFokus(i)} onChange={e => settKol(i, { uttrykk: e.target.value })} placeholder="f.eks. (A AND B) OR NOT C" />
                ) : (
                  <span className="sv-hint" style={{ flex: 1 }}>Fylles inn for hånd: klikk rutene i tabellen (0 → 1 → X).</span>
                )}
                <button className="sv-knapp sv-liten" onClick={() => settKol(i, k.uttrykk != null ? { uttrykk: undefined, verdier: rader.map(r => (r.ut[i] as any)) } : { uttrykk: '', verdier: undefined })}>
                  {k.uttrykk != null ? 'Fyll inn selv' : 'Bruk uttrykk'}
                </button>
                {modell.kolonner.length > 1 && <button className="sv-rund" aria-label="Fjern kolonnen" onClick={() => sett({ ...modell, kolonner: modell.kolonner.filter((_, j) => j !== i) })}>−</button>}
              </div>
              {f ? <div className="sv-feil">ⓘ {f.melding}</div> : tex && <div style={{ paddingLeft: 82 }}><Tex src={`${k.navn ? k.navn + ' = ' : ''}${tex}`} /></div>}
            </div>
          );
        })}
        <div className="sv-rekke" style={{ alignItems: 'center' }}>
          {aktiv?.uttrykk != null && <OperatorKnapper felt={felt} verdi={aktiv.uttrykk || ''} sett={v => settKol(modell.kolonner.indexOf(aktiv), { uttrykk: v })} />}
          <span style={{ flex: 1 }} />
          <button className="sv-knapp sv-liten" onClick={() => sett({ ...modell, kolonner: [...modell.kolonner, { navn: String.fromCharCode(89 + (modell.kolonner.length % 2)) + (modell.kolonner.length > 1 ? modell.kolonner.length : ''), uttrykk: '' }] })}>+ Kolonne</button>
        </div>
      </div>
      <div style={{ overflow: 'auto', maxHeight: 340 }}>
        <table className="sv-tab">
          <thead>
            <tr>
              {modell.variabler.map(v => <th key={v}>{v}</th>)}
              {modell.kolonner.map((k, i) => <th key={i} className={i === 0 ? 'sv-skille' : undefined}>{k.navn || '?'}</th>)}
            </tr>
          </thead>
          <tbody>
            {rader.map((r, ri) => (
              <tr key={ri}>
                {r.inn.map((x, j) => <td key={j}>{x}</td>)}
                {r.ut.map((x, ki) => (
                  <td key={ki} className={[ki === 0 ? 'sv-skille' : '', modell.kolonner[ki].uttrykk == null ? 'sv-klikk' : ''].join(' ')}
                    onClick={() => klikk(ri, ki)}><span className={x === 1 ? 'sv-en' : x === 'X' ? 'sv-x' : undefined}>{x}</span></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <TekstOgEtikett modell={modell} sett={sett} prefiks="tab" />
    </>
  );
}
