// Skjold Touch: LED-stripen og volumhjulet. Effekten mens den spiller (farge eller animasjon), lysstyrke, fart, og
// retningen på volumsøylen og volumhjulet. Leser og lagrer GET/POST /api/stripe på enheten (pi/skjold_stripe.py).
// Brukes både i appen (Innstillinger → Skjold Touch) og på Touch-skjermen (Innstillinger → Skjold Touch).
import { useEffect, useState } from 'preact/hooks';
import { apiReq, getBase } from '../lib/api';
import { showToast } from '../lib/store';

export interface StripeCfg {
  on: boolean; farge: string; lysstyrke: number; modus: string; fart: number; snu: boolean; hjul_snu: boolean;
  volumsoyle?: boolean; tilkoblet?: boolean; aktiv?: boolean; feil?: string;
}

/** Effektene i samme rekkefølge som i skjold_stripe.MODUSER (uten «av», som er bryteren). */
export const EFFEKTER: [string, string][] = [
  ['rolig', 'Rolig pust'], ['fast', 'Fast farge'], ['regnbue', 'Regnbue'], ['fargeskift', 'Fargeskift'],
  ['bolge', 'Bølge'], ['komet', 'Komet'], ['gnister', 'Gnister']
];
/** Effektene som bruker fargen du velger (regnbue og fargeskift går gjennom alle fargene). */
const MED_FARGE = new Set(['rolig', 'fast', 'bolge', 'komet', 'gnister']);
export const FARGER: [string, string][] = [
  ['#D9A441', 'Skjold-gull'], ['#FFD8A8', 'Varm hvit'], ['#FFFFFF', 'Hvit'], ['#FF3B30', 'Rød'], ['#FF8A00', 'Oransje'],
  ['#34C759', 'Grønn'], ['#2EC4B6', 'Turkis'], ['#2F6BFF', 'Blå'], ['#8E5CFF', 'Lilla'], ['#FF4F9A', 'Rosa']
];

const BOKS = 'display:flex;gap:4px;padding:3px;border-radius:12px;background:#0f0f10;border:1px solid #242426;align-items:center;flex-shrink:0';
const pille = (på: boolean) => `height:34px;padding:0 12px;border-radius:9px;border:none;background:${på ? '#2a2a2c' : 'transparent'};color:${på ? '#f2f2ee' : '#8b8b86'};font-size:12px;font-weight:600;white-space:nowrap;cursor:pointer`;
const STEG = 'width:44px;height:34px;border-radius:9px;border:none;background:transparent;color:#8b8b86;font-size:16px;font-weight:600;cursor:pointer';

function Valg({ list, verdi, sett }: { list: string[]; verdi: number; sett: (i: number) => void }) {
  return <div style={BOKS}>{list.map((o, i) => <button key={o} onClick={() => sett(i)} aria-pressed={i === verdi} style={pille(i === verdi)}>{o}</button>)}</div>;
}
function Steg({ tekst, ned, opp }: { tekst: string; ned: () => void; opp: () => void }) {
  return <div style={BOKS}><button onClick={ned} aria-label="Mindre" style={STEG}>−</button>
    <span style="min-width:64px;height:34px;padding:0 10px;border-radius:9px;background:#2a2a2c;color:#f2f2ee;font-size:12px;font-weight:600;display:flex;align-items:center;justify-content:center;box-sizing:border-box">{tekst}</span>
    <button onClick={opp} aria-label="Mer" style={STEG}>+</button></div>;
}
function Rad({ n, hint, i, children, under }: { n: string; hint?: string; i: number; children?: preact.ComponentChildren; under?: preact.ComponentChildren }) {
  return (
    <div style={`display:flex;flex-direction:column;gap:10px;padding:12px 16px;border-top:1px solid ${i ? '#1f1f21' : 'transparent'}`}>
      <div style="display:flex;align-items:center;gap:14px;min-height:34px">
        <span style="display:flex;flex-direction:column;gap:2px;flex:1;min-width:0"><span style="font-size:14px">{n}</span>{hint && <span style="font-size:11.5px;color:#8b8b86">{hint}</span>}</span>
        {children}
      </div>
      {under}
    </div>);
}

export function StripeValg({ tittel = true, lokal = false }: { tittel?: boolean; lokal?: boolean }) {
  const [c, setC] = useState<StripeCfg | null>(null);
  const [feil, setFeil] = useState('');
  // På Touch følger getBase() valgt rom. Stripen sitter alltid på selve skjermen.
  const base = lokal ? '' : getBase();
  const [forsøk, prøv] = useState(0);
  const [lagrer, vent] = useState(false);
  useEffect(() => {
    let aktiv = true;
    setC(null);
    setFeil('');
    apiReq<StripeCfg>('/api/stripe', undefined, base)
      .then((ny) => { if (aktiv) setC(ny); })
      .catch(() => { if (aktiv) setFeil('Fikk ikke kontakt med LED-stripen.'); });
    return () => { aktiv = false; };
  }, [base, forsøk]);
  const sett = (endring: Partial<StripeCfg>) => {
    if (!c || lagrer) return;
    vent(true);
    setFeil('');
    apiReq<StripeCfg>('/api/stripe', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(endring)
    }, base).then(setC).catch(() => {
      setFeil('Fikk ikke lagret. Prøv igjen.');
      showToast('Fikk ikke lagret LED-stripen');
    }).finally(() => vent(false));
  };
  if (!c) return <div role="status">{feil || 'Henter LED-innstillinger …'}
    {feil && <button style={pille(true)} onClick={() => prøv(forsøk + 1)}>Prøv igjen</button>}</div>;
  const inaktiv = c.aktiv === false;
  const på = c.on && c.modus !== 'av';
  const modus = c.modus === 'av' ? 'rolig' : c.modus;
  const ei = Math.max(0, EFFEKTER.findIndex(([k]) => k === modus));
  let i = 0;
  return (
    <div style="display:flex;flex-direction:column;gap:8px">
      {tittel && <span style="font-size:15px;font-weight:600;margin-top:6px">LED-stripe og volumhjul</span>}
      {feil && <span role="alert">{feil}</span>}
      {inaktiv && <span role="status" style="font-size:14px;line-height:1.5;color:#f0c46a">
        {c.feil || 'Maskinvarestyring er slått av. Valgene lagres, men styrer først lyset når maskinvaren er aktivert på Touch.'}
      </span>}
      <fieldset disabled={lagrer} style="margin:0;padding:0;min-width:0;display:flex;flex-direction:column;border-radius:14px;border:1px solid #242426;background:#141415">
        <Rad i={i++} n="LED-stripe" hint={inaktiv ? 'Innstillinger for denne enheten' : c.tilkoblet === false ? 'Stripen svarer ikke' + (c.feil ? ` (${c.feil})` : '') : 'Lyser mens musikken spiller'}>
          <Valg list={['Av', 'På']} verdi={på ? 1 : 0} sett={(v) => sett(v ? { on: true, modus } : { on: false })} />
        </Rad>
        {på && <>
          {typeof c.volumsoyle === 'boolean' && <Rad i={i++} n="Vis volum" hint="Vis en kort lyssøyle ved volumendring">
            <Valg list={['Av', 'På']} verdi={c.volumsoyle ? 1 : 0} sett={(v) => sett({ volumsoyle: v === 1 })} />
          </Rad>}
          <Rad i={i++} n="Effekt" hint="Mens musikken spiller" under={
            <div style="display:flex;flex-wrap:wrap;gap:6px">{EFFEKTER.map(([k, navn], j) => (
              <button key={k} onClick={() => sett({ modus: k })} aria-pressed={j === ei}
                style={`height:36px;padding:0 14px;border-radius:18px;border:1px solid ${j === ei ? '#f0c46a' : '#2e2e30'};background:${j === ei ? 'rgba(240,196,106,.14)' : '#1b1b1c'};color:${j === ei ? '#f0c46a' : '#f2f2ee'};font-size:12.5px;font-weight:600;cursor:pointer`}>{navn}</button>))}
            </div>} />
          {MED_FARGE.has(modus) && <Rad i={i++} n="Farge" hint={FARGER.find(([h]) => h === c.farge.toUpperCase())?.[1] ?? c.farge} under={
            <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">{FARGER.map(([h, navn]) => (
              <button key={h} onClick={() => sett({ farge: h })} aria-label={navn} aria-pressed={c.farge.toUpperCase() === h}
                style={`width:34px;height:34px;border-radius:17px;background:${h};cursor:pointer;border:${c.farge.toUpperCase() === h ? '3px solid #f2f2ee' : '1px solid #3a3a3c'};box-shadow:${c.farge.toUpperCase() === h ? '0 0 0 2px #0b0b0c inset' : 'none'}`} />))}
              <label style="position:relative;width:34px;height:34px;border-radius:17px;border:1px dashed #5a5a5c;display:flex;align-items:center;justify-content:center;color:#8b8b86;font-size:18px;cursor:pointer" aria-label="Egen farge">+
                <input type="color" value={c.farge} onChange={(e) => sett({ farge: (e.target as HTMLInputElement).value })} style="position:absolute;inset:0;opacity:0;cursor:pointer" /></label>
            </div>} />}
          <Rad i={i++} n="Lysstyrke">
            <Steg tekst={c.lysstyrke + ' %'} ned={() => sett({ lysstyrke: Math.max(10, c.lysstyrke - 10) })} opp={() => sett({ lysstyrke: Math.min(100, c.lysstyrke + 10) })} />
          </Rad>
          {modus !== 'fast' && <Rad i={i++} n="Fart" hint="Hvor fort effekten beveger seg">
            <Steg tekst={String(c.fart ?? 5)} ned={() => sett({ fart: Math.max(1, (c.fart ?? 5) - 1) })} opp={() => sett({ fart: Math.min(10, (c.fart ?? 5) + 1) })} />
          </Rad>}
        </>}
        <Rad i={i++} n="Snu volumsøylen" hint="Når søylen fyller seg fra feil ende av stripen">
          <Valg list={['Av', 'På']} verdi={c.snu ? 1 : 0} sett={(v) => sett({ snu: v === 1 })} />
        </Rad>
        <Rad i={i++} n="Snu volumhjulet" hint="Når volumet går ned når du vrir med klokka">
          <Valg list={['Av', 'På']} verdi={c.hjul_snu ? 1 : 0} sett={(v) => sett({ hjul_snu: v === 1 })} />
        </Rad>
      </fieldset>
    </div>);
}
