// Formler med knapper (brøk, rot, sum, integral, matriser, greske bokstaver og symboler) og levende forhåndsvisning
// med KaTeX (MIT). Kjemi med mhchem og tall med enhet med siunitx ligger her også.
import React, { useRef, useState } from 'react';
import type { VerktoyProps } from './Verktoy';
import { Tex, settInnVed } from './felles';

type FM = { src: string; etikett: string };
export const nyFormel = (): FM => ({ src: '', etikett: '' });

const GRUPPER: [string, [string, string][]][] = [
  ['Struktur', [
    ['\\frac{a}{b}', '\\frac{□}{□}'], ['x^{n}', '^{□}'], ['x_{i}', '_{□}'], ['\\sqrt{x}', '\\sqrt{□}'], ['\\sqrt[n]{x}', '\\sqrt[□]{□}'],
    ['\\left( x \\right)', '\\left( □ \\right)'], ['\\left[ x \\right]', '\\left[ □ \\right]'], ['\\left| x \\right|', '\\left| □ \\right|'],
    ['\\overline{x}', '\\overline{□}'], ['\\vec{v}', '\\vec{□}'], ['\\hat{x}', '\\hat{□}'], ['\\dot{x}', '\\dot{□}'], ['\\text{abc}', '\\text{□}']
  ]],
  ['Analyse', [
    ['\\sum', '\\sum_{□}^{□}'], ['\\prod', '\\prod_{□}^{□}'], ['\\int', '\\int_{□}^{□} □ \\,\\mathrm{d}x'], ['\\iint', '\\iint_{□} □ \\,\\mathrm{d}A'], ['\\oint', '\\oint_{□} □'],
    ['\\lim', '\\lim_{□ \\to □}'], ['\\frac{\\mathrm{d}}{\\mathrm{d}x}', '\\frac{\\mathrm{d}□}{\\mathrm{d}□}'], ['\\frac{\\partial}{\\partial x}', '\\frac{\\partial □}{\\partial □}'],
    ['\\nabla', '\\nabla '], ['\\infty', '\\infty '], ['\\sin', '\\sin(□)'], ['\\cos', '\\cos(□)'], ['\\ln', '\\ln(□)'], ['e^{x}', 'e^{□}']
  ]],
  ['Matriser', [
    ['\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}', '\\begin{pmatrix} □ & □ \\\\ □ & □ \\end{pmatrix}'],
    ['\\begin{bmatrix}a&b&c\\\\d&e&f\\\\g&h&i\\end{bmatrix}', '\\begin{bmatrix} □ & □ & □ \\\\ □ & □ & □ \\\\ □ & □ & □ \\end{bmatrix}'],
    ['\\begin{vmatrix}a&b\\\\c&d\\end{vmatrix}', '\\begin{vmatrix} □ & □ \\\\ □ & □ \\end{vmatrix}'],
    ['\\begin{pmatrix}x\\\\y\\end{pmatrix}', '\\begin{pmatrix} □ \\\\ □ \\end{pmatrix}'],
    ['\\begin{cases}a\\\\b\\end{cases}', '\\begin{cases} □ & \\text{hvis } □ \\\\ □ & \\text{ellers} \\end{cases}']
  ]],
  ['Greske', 'alpha beta gamma delta epsilon varepsilon zeta eta theta lambda mu nu xi pi rho sigma tau phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Phi Psi Omega'
    .split(' ').map(g => [`\\${g}`, `\\${g} `] as [string, string])],
  ['Symboler', ['\\cdot', '\\times', '\\pm', '\\mp', '\\div', '=', '\\neq', '\\approx', '\\equiv', '\\propto', '<', '>', '\\leq', '\\geq', '\\ll', '\\gg',
    '\\to', '\\Rightarrow', '\\Leftrightarrow', '\\in', '\\notin', '\\subset', '\\cup', '\\cap', '\\forall', '\\exists', '\\angle', '\\perp', '\\parallel', '\\circ', '\\degree', '\\ldots']
    .map(s => [s === '\\degree' ? '^{\\circ}' : s, s === '\\degree' ? '^{\\circ}' : s + ' '] as [string, string])],
  ['Elektro', [
    ['U = R \\cdot I', 'U = R \\cdot I'], ['P = U \\cdot I', 'P = U \\cdot I'], ['\\Omega', '\\Omega '], ['\\mathrm{j}\\omega', '\\mathrm{j}\\omega '],
    ['Z = R + \\mathrm{j}X', 'Z = R + \\mathrm{j}X'], ['\\frac{1}{\\mathrm{j}\\omega C}', '\\frac{1}{\\mathrm{j}\\omega C}'], ['20\\log_{10}', '20\\log_{10}\\left( □ \\right)'],
    ['\\tau = RC', '\\tau = RC'], ['f_{c} = \\frac{1}{2\\pi RC}', 'f_{c} = \\frac{1}{2\\pi RC}'], ['\\angle \\varphi', '\\angle □']
  ]]
];

export function Formel({ modell, sett }: VerktoyProps<FM>) {
  const [gruppe, setGruppe] = useState(0);
  const felt = useRef<HTMLTextAreaElement>(null);
  return (
    <>
      <div className="sv-forh" style={{ minHeight: 96, fontSize: 20 }} aria-live="polite">
        {modell.src.trim() ? <Tex src={modell.src} blokk /> : <span style={{ color: '#8b8b86', fontSize: 14 }}>Forhåndsvisningen vises her</span>}
      </div>
      <div className="sv-faner" role="tablist">
        {GRUPPER.map(([n], i) => <button key={n} className="sv-fane" role="tab" aria-selected={gruppe === i} onClick={() => setGruppe(i)}>{n}</button>)}
      </div>
      <div className="sv-symboler">
        {GRUPPER[gruppe][1].map(([vis, inn]) => (
          <button key={vis} type="button" className="sv-symbol" title={inn.replace(/□/g, '…')} onMouseDown={e => e.preventDefault()}
            onClick={() => settInnVed(felt.current, modell.src, inn, v => sett({ ...modell, src: v }))}
            style={vis.includes('matrix') || vis.includes('cases') ? { gridColumn: 'span 2', height: 58, fontSize: 11 } : undefined}>
            <Tex src={vis} />
          </button>
        ))}
      </div>
      <label className="sv-felt">LaTeX (du kan også skrive direkte)
        <textarea ref={felt} rows={3} value={modell.src} onChange={e => sett({ ...modell, src: e.target.value })} placeholder="f.eks. U = R \cdot I" spellCheck={false} autoFocus />
      </label>
      <div className="sv-rekke">
        <label className="sv-felt" style={{ flex: '0 1 240px' }}>Etikett (til kryssreferanser)
          <input className="sv-mono" value={modell.etikett} onChange={e => sett({ ...modell, etikett: e.target.value.replace(/\s/g, '') })} placeholder="eq:ohm" />
        </label>
        <span className="sv-hint" style={{ flex: 1 }}>Settes inn som en nummerert likning. Markér noe i feltet og trykk en knapp for å legge det inni (f.eks. √ rundt det markerte).</span>
      </div>
    </>
  );
}

type KM = { formel: string; visning: 'blokk' | 'likning'; etikett?: string };
export const nyKjemi = (): KM => ({ formel: '2H2 + O2 -> 2H2O', visning: 'blokk' });
const KJEMI: [string, string][] = [['→', ' -> '], ['⇌', ' <=> '], ['↑ gass', ' ^ '], ['↓ felling', ' v '], ['(aq)', '(aq)'], ['(s)', '(s)'], ['(l)', '(l)'], ['(g)', '(g)'], ['ion +', '^+'], ['ion −', '^-'], ['2+', '^2+'], ['·', ' * ']];

export function Kjemi({ modell, sett }: VerktoyProps<KM>) {
  const felt = useRef<HTMLInputElement>(null);
  return (
    <>
      <div className="sv-forh" style={{ minHeight: 90, fontSize: 20 }}><Tex src={`\\ce{${modell.formel || ' '}}`} blokk /></div>
      <div className="sv-knapper">
        {KJEMI.map(([v, t]) => <button key={v} className="sv-knapp sv-liten" onMouseDown={e => e.preventDefault()} onClick={() => settInnVed(felt.current, modell.formel, t, f => sett({ ...modell, formel: f }))}>{v}</button>)}
      </div>
      <label className="sv-felt">Formel eller reaksjon (mhchem)
        <input ref={felt} className="sv-mono" value={modell.formel} onChange={e => sett({ ...modell, formel: e.target.value })} placeholder="CH4 + 2O2 -> CO2 + 2H2O" autoFocus />
      </label>
      <div className="sv-knapper">
        <button className="sv-knapp sv-liten" aria-pressed={modell.visning === 'blokk'} onClick={() => sett({ ...modell, visning: 'blokk' })}>Midtstilt</button>
        <button className="sv-knapp sv-liten" aria-pressed={modell.visning === 'likning'} onClick={() => sett({ ...modell, visning: 'likning' })}>Nummerert likning</button>
      </div>
      <div className="sv-hint">Tall etter et grunnstoff blir senket skrift (H2O → H₂O). Ladning skrives med ^ (Ca^2+). Pakken mhchem legges til i preamblen.</div>
    </>
  );
}

type EM = { tall: string; enhet: string; tekst: string };
export const nyEnhet = (): EM => ({ tall: '9,81', enhet: '\\metre\\per\\second\\squared', tekst: '' });
const ENHETER: [string, string][] = [
  ['V', '\\volt'], ['A', '\\ampere'], ['Ω', '\\ohm'], ['W', '\\watt'], ['F', '\\farad'], ['H', '\\henry'], ['Hz', '\\hertz'], ['J', '\\joule'], ['C', '\\coulomb'],
  ['m', '\\metre'], ['s', '\\second'], ['kg', '\\kilogram'], ['N', '\\newton'], ['Pa', '\\pascal'], ['K', '\\kelvin'], ['°C', '\\degreeCelsius'], ['dB', '\\decibel'], ['%', '\\percent']
];
const PREFIKS: [string, string][] = [['p', '\\pico'], ['n', '\\nano'], ['µ', '\\micro'], ['m', '\\milli'], ['k', '\\kilo'], ['M', '\\mega'], ['G', '\\giga']];
const visEnhet = (e: string) => e.replace(/\\per/g, '/').replace(/\\squared/g, '²').replace(/\\cubed/g, '³')
  .replace(/\\(pico|nano|micro|milli|kilo|mega|giga)/g, (_, p) => ({ pico: 'p', nano: 'n', micro: 'µ', milli: 'm', kilo: 'k', mega: 'M', giga: 'G' } as any)[p])
  .replace(/\\([a-zA-Z]+)/g, (_, u) => ENHETER.find(x => x[1] === '\\' + u)?.[0] ?? u);

export function Enhet({ modell, sett }: VerktoyProps<EM>) {
  const leggTil = (s: string) => sett({ ...modell, enhet: modell.enhet + s });
  return (
    <>
      <div className="sv-forh" style={{ minHeight: 70, fontSize: 22, fontFamily: 'STIX Two Text, serif' }}>
        {modell.tekst && <span style={{ marginRight: 8 }}>{modell.tekst}</span>}{modell.tall}{modell.tall && ' '}{visEnhet(modell.enhet)}
      </div>
      <div className="sv-rekke">
        <label className="sv-felt" style={{ flex: '0 1 140px' }}>Tall<input className="sv-mono" inputMode="decimal" value={modell.tall} onChange={e => sett({ ...modell, tall: e.target.value })} /></label>
        <label className="sv-felt" style={{ flex: '1 1 220px' }}>Enhet (siunitx)<input className="sv-mono" value={modell.enhet} onChange={e => sett({ ...modell, enhet: e.target.value })} /></label>
        <button className="sv-knapp" onClick={() => sett({ ...modell, enhet: '' })}>Tøm</button>
      </div>
      <div className="sv-knapper" aria-label="Prefiks">{PREFIKS.map(([v, c]) => <button key={c} className="sv-knapp sv-liten" onClick={() => leggTil(c)}>{v}</button>)}</div>
      <div className="sv-knapper" aria-label="Enheter">{ENHETER.map(([v, c]) => <button key={c} className="sv-knapp sv-liten" onClick={() => leggTil(c)}>{v}</button>)}</div>
      <div className="sv-knapper">
        <button className="sv-knapp sv-liten" onClick={() => leggTil('\\per')}>per ( / )</button>
        <button className="sv-knapp sv-liten" onClick={() => leggTil('\\squared')}>²</button>
        <button className="sv-knapp sv-liten" onClick={() => leggTil('\\cubed')}>³</button>
      </div>
      <label className="sv-felt">Tekst foran (valgfritt)<input value={modell.tekst} onChange={e => sett({ ...modell, tekst: e.target.value })} placeholder="Tyngdeakselerasjonen er" /></label>
    </>
  );
}
