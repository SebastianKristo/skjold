import React, { useEffect, useRef, useState } from 'react';
import { endreFlere, kanVelges, marker, omfang } from './flervalg.mjs';

export function useFlervalg({data, setData, åpne, setExp, aktiv, hjem, varsel, synlig, mobil}) {
  const [valg, velg] = useState(null);
  const [handling, vis] = useState('');
  const [søk, søkEtter] = useState('');
  const anker = useRef(null), dialog = useRef(null);
  const lukk = () => { velg(null); vis(''); anker.current = null; };
  useEffect(() => { lukk(); },[synlig, mobil]);
  useEffect(() => {
    if (!valg || handling) return;
    const avbryt = e => { if (e.key === 'Escape') lukk(); };
    window.addEventListener('keydown',avbryt);
    return () => window.removeEventListener('keydown',avbryt);
  },[valg,handling]);
  useEffect(() => {
    if (handling) { søkEtter(''); dialog.current?.showModal(); }
  },[handling]);

  const klikk = (e,id) => {
    const leggTil = e.metaKey || e.ctrlKey;
    if (!synlig || !kanVelges(data.pages[id])) return åpne(id,leggTil ? 'tab' : undefined);
    const rad = e.currentTarget;
    if (!valg && !e.shiftKey && !leggTil) { anker.current = rad; return åpne(id); }
    const rader = [...rad.closest('.sidebar').querySelectorAll('[data-valgrad]')];
    const fra = e.shiftKey ? rader.indexOf(anker.current) : -1;
    if (fra < 0) anker.current = rad;
    velg(marker(valg || new Set(),id,rader.map(r => r.dataset.valgrad),fra,rader.indexOf(rad),leggTil));
  };
  if (!valg) return {klikk, start:id => velg(new Set([id])), knapp:<button className="fv-start nodrag" onClick={() => velg(new Set())}>Velg</button>};
  const { alle, røtter } = omfang(data.pages,valg);
  const antall = [...valg].filter(k => alle.has(k)).length;
  const tekst = alle.size === 1 ? '1 side' : alle.size + ' sider';
  const utfør = mål => {
    const nå = Date.now();
    setData(d => endreFlere(d,valg,mål,nå));
    if (mål) setExp(e => ({...e,[mål]:true}));
    if (mål === undefined && alle.has(aktiv)) hjem();
    varsel(tekst + (mål === undefined ? ' flyttet til papirkurven' : ' flyttet'));
    lukk();
  };
  const tittel = id => data.pages[id].title || 'Uten tittel';
  const slett = handling === 'Slett';
  return { klikk, valg,
    tilbake: () => handling ? vis('') : lukk(),
    veksle: id => velg(v => marker(v,id)),
    knapp:<button className="fv-start nodrag" onClick={lukk}>Avbryt</button>,
    linje:<div className={'fv-linje' + (mobil ? ' fv-mobil' : '')}>
      {mobil && <button onClick={lukk}>Avbryt</button>}
      <strong aria-live="polite">{antall} valgt</strong>
      <button disabled={!antall} onClick={() => vis('Flytt')}>Flytt</button>
      <button disabled={!antall} onClick={() => vis('Slett')}>Slett</button>
    </div>,
    vindu:handling && <dialog className={'fv-dialog' + (mobil ? ' fv-telefon' : '')} ref={dialog} onCancel={() => vis('')} aria-label={handling + ' sider'}>
      <h3>{slett ? 'Flytt til papirkurven?' : 'Flytt til'}</h3>
      <p>{tekst}{alle.size > røtter.length ? ' inkludert undersider' : ''}</p>
      {slett ? <><ul>{røtter.map(k => <li key={k}>{tittel(k)}</li>)}</ul><p>Du kan gjenopprette sidene i 30 dager.</p></> :
        <><input type="search" placeholder="Søk etter en side" aria-label="Søk etter en side" value={søk} onChange={e => søkEtter(e.target.value)}/>
          <div className="fv-mål"><button onClick={() => utfør(null)}>Privat · Toppnivå</button>
          {Object.entries(data.pages).filter(([k,p]) => kanVelges(p) && !p.db && !alle.has(k) && tittel(k).toLowerCase().includes(søk.toLowerCase())).map(([k,p]) =>
            <button key={k} onClick={() => utfør(k)}>{tittel(k)}{data.pages[p.parent] && <small> · {tittel(p.parent)}</small>}</button>)}</div></>}
      <footer><button onClick={() => vis('')}>Avbryt</button>{slett && <button onClick={() => utfør(undefined)}>Flytt til papirkurven</button>}</footer>
    </dialog> };
}
