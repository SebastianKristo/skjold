import React, { useState } from 'react';
import { fremdrift, skoledager } from './skole.mjs';

const motiv = [
  [/robot|automatis/i,'#7dc5ac','M22 51h36M29 51v-7h22v7M36 44V33L24 23l7-9 13 13v17M29 14l21-4 3 6-16 5M52 13l8 7m-6 7 6-7 7 5m-13 2 3 4m10-6-2 5M29 19h1m10 11h1'],
  [/fysikk|mekanikk/i,'#ecc069','M12 50h56M16 50V12h48v38M24 12v23m10-23v23m10-23v23m10-23 10 18M19 40a5 5 0 1 0 10 0a5 5 0 1 0-10 0m10 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0m10 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0M62 34a5 5 0 1 0 10 0a5 5 0 1 0-10 0'],
  [/matemat|algebra/i,'#e99e86','M26 8h28v44H26zM31 14h18v9H31zM32 30h1m6 0h1m6 0h1M32 37h1m6 0h1m7 0v7M32 44h8'],
  [/statist|analyse/i,'#b39bea','M16 10v39h49M24 41v-7h6v7m8 0V27h6v14m8 0V20h6v21M23 27l14-10 6 2 13-11m-7 0h7v7'],
  [/data|python|program|sky|intellig/i,'#82b7e5','M14 10h52v33H14zM35 43v7m10-7v7m-16 0h22M31 21l-6 6 6 5m18-11 6 6-6 5m-6-14-6 17'],
  [/elektr|digital|system|signal|kyber/i,'#72c6c8','M23 13h34v34H23zM32 22h16v16H32zM31 7v6m9-6v6m9-6v6M31 47v6m9-6v6m9-6v6M17 21h6m-6 9h6m-6 9h6m34-18h6m-6 9h6m-6 9h6'],
  [/.*/,'#da9fb4','M40 17Q30 10 15 13v33q15-3 25 4 10-7 25-4V13Q50 10 40 17v33M22 22l10 2m-10 6 10 2m16-8 10-2m-10 10 10-2']
];

const iso = d => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const kortDato = d => new Date(d+'T12:00:00').toLocaleDateString('nb-NO',{day:'numeric',month:'short'});
const typer = {alle:'Oversikt', forelesning:'Forelesninger', notat:'Notater', øving:'Øvinger', eksamen:'Eksamener'};

function Kalender({pages, poster, rad}) {
  const [vis, sett] = useState('Åpne');
  const [dato, velg] = useState(() => {
    const iDag = iso(new Date());
    const første = poster.map(k=>pages[k].skole).filter(s=>!s.ferdig && s.frist>=iDag).map(s=>s.frist).sort()[0];
    return første ? new Date(første+'T12:00:00') : new Date();
  });
  const måned = vis === 'Måned', kalender = måned || vis === 'Uke';
  const info = k => pages[k].skole;
  const sortert = [...poster].sort((a,b) => (info(a).frist || '9999').localeCompare(info(b).frist || '9999'));
  const dager = skoledager(dato,måned);
  const flytt = n => velg(new Date(dato.getFullYear(),dato.getMonth()+(måned?n:0),måned?1:dato.getDate()+7*n,12));
  const liste = sortert.filter(k => kalender ? dager.some(d => iso(d)===info(k).frist) : vis==='Alle' || !info(k).ferdig);
  return <section className="sp-plan">
    <h3>Øvinger og eksamener</h3>
    <div className="sp-faner">{['Åpne','Uke','Måned','Alle'].map(t => <button key={t} aria-pressed={vis===t} onClick={() => sett(t)}>{t}</button>)}</div>
    {kalender && <>
      <div className="sk-linje"><b>{måned ? dato.toLocaleDateString('nb-NO',{month:'long',year:'numeric'}) : kortDato(iso(dager[0]))+' – '+kortDato(iso(dager[6]))+' '+dager[6].getFullYear()}</b>
        <div><button aria-label="Forrige" onClick={()=>flytt(-1)}>‹</button><button onClick={()=>velg(new Date())}>I dag</button><button aria-label="Neste" onClick={()=>flytt(1)}>›</button></div>
      </div>
      <div className="sp-dager">
        {['Man','Tir','Ons','Tor','Fre','Lør','Søn'].map(t => <small key={t}>{t}</small>)}
        {dager.map(d => {
          const antall = liste.filter(k => info(k).frist===iso(d)).length;
          return <span key={iso(d)} className={måned && d.getMonth()!==dato.getMonth()?'sp-utenfor':''} aria-current={iso(d)===iso(new Date())?'date':undefined}>{d.getDate()}{antall>0 && <b>{antall}</b>}</span>;
        })}
      </div>
    </>}
    {liste.length ? liste.map(rad) : <p>{kalender ? 'Ingen frister i perioden.' : vis==='Alle' ? 'Ingen øvinger eller eksamener ennå.' : 'Ingen åpne øvinger eller eksamener.'}</p>}
  </section>;
}

export function Studieplan({pages, emner, iFag, åpne, rad, ny, treff, søk, settSøk, tabell, visTabell}) {
  const [vis, bytt] = useState('alle');
  const poster = emner.flatMap(iFag);
  const fag = emner.filter(treff);
  const andreDatoer = poster.filter(k => {
    const s = pages[k].skole;
    return s.frist && !s.ferdig && ['notat','forelesning'].includes(s.type);
  }).sort((a,b) => pages[a].skole.frist.localeCompare(pages[b].skole.frist));
  const funn = poster.filter(k => (vis==='alle' || pages[k].skole.type===vis) && treff(k));
  return <div className="sp">
    <aside>
      {ny && <><h3>Hurtigvalg</h3><div className="sp-valg">
        {Object.entries({forelesning:'Forelesning',notat:'Notat',øving:'Øving',eksamen:'Eksamen'}).map(([k,t]) => <button key={k} onClick={()=>ny(k)}>＋ {t}</button>)}
      </div></>}
      <nav aria-label="Skolesider">{Object.entries(typer).map(([k,t]) => <button key={k} aria-pressed={k===vis} onClick={()=>{bytt(k);settSøk('');}}>{t}<small>{k==='alle'?emner.length:poster.filter(i=>pages[i].skole.type===k).length}</small></button>)}</nav>
    </aside>
    <div className="sp-hoved">
      <div className="sp-verktøy"><h3>{vis==='alle'?'Fag':typer[vis]}</h3>
        <input type="search" aria-label="Søk i semesteret" placeholder="Søk i semesteret" value={søk} onChange={e=>settSøk(e.target.value)}/>
        {vis==='alle' && <button onClick={()=>visTabell(!tabell)}>{tabell?'Kort':'Tabell'}</button>}
      </div>
      {vis==='alle' && <div className={tabell?'sk-tabell':'sk-kort'}>{fag.map(k => {
        const p=pages[k], s=p.skole, sider=iFag(k), tittel=p.title || 'Uten tittel';
        const [,farge,sti]=motiv.find(([re])=>re.test(tittel));
        const {ferdig,totalt,prosent}=fremdrift(pages,sider);
        const neste=sider.map(i=>pages[i].skole).filter(i=>i.frist && !i.ferdig && ['øving','eksamen'].includes(i.type)).map(i=>i.frist).sort()[0];
        return <button key={k} style={{'--fag':farge}} onClick={()=>åpne(k)}>
          {!tabell && <span className="sp-bilde"><svg aria-hidden="true" viewBox="0 0 80 60" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d={sti}/></svg></span>}
          <b>{s.kode}{/^Valgfritt · /.test(tittel) && <em>Valgfritt</em>}</b>
          <strong>{tittel.replace(/^Valgfritt · /,'')}</strong>
          <small>{[s.poeng && s.poeng+' stp.',s.lærer].filter(Boolean).join(' · ')}</small>
          <small>{totalt ? ferdig+' av '+totalt+' ferdig' : sider.length+(sider.length===1?' side':' sider')}{neste && ' · Frist '+kortDato(neste)}
            {totalt>0 && <progress aria-label="Fremdrift" value={prosent} max="100"/>}</small>
        </button>;
      })}</div>}
      {vis!=='alle'||søk.trim() ? <>{vis==='alle' && <h3>Sidetreff</h3>}{funn.length ? funn.map(rad) : <p>{søk.trim()?'Ingen sidetreff.':'Ingen sider i denne kategorien.'}</p>}</>
        : <><Kalender pages={pages} poster={poster.filter(k=>['øving','eksamen'].includes(pages[k].skole.type))} rad={rad}/>
          {andreDatoer.length>0 && <section className="sp-plan"><h3>Forelesninger og notater med dato</h3>{andreDatoer.map(rad)}</section>}</>}
    </div>
  </div>;
}
