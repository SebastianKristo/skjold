import React,{useState,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import Liste from '../app/app/(main)/(skjold)/skjold';
import Enhet from '../app/app/(main)/(skjold)/skjold-enhet';
import Ny from '../app/app/(main)/(skjold)/skjold-ny';
import {router,side} from './bro';
import {Icon} from '../app/src/components/Icon';
import {colors} from '../app/src/theme';

const sider=[['Stue','S1','s1','speaker'],['Kjøkken','Touch','touch','phone'],['Arbeidsrom','Node','node','radio'],['Alle rom','4 rom','','grid'],['Legg til enhet','Oppsett','ny','plus']];
const sti=id=>id==='ny'?'/skjold-ny':id?'/skjold-enhet?vert='+id+'.example.org:8765':'/skjold';
function App(){
 const [r,sett]=useState(side()),[meny,vis]=useState(null),[bredde,velg]=useState(393),[merknad,skriv]=useState(''),[forslag,legg]=useState([]),[v,setV]=useState(0);
 const valgt=sider.find(x=>r===sti(x[2]))?.[0]||'Oppsett';
 useEffect(()=>{
  const bytt=()=>{sett(side());vis(null);setV(i=>i+1)},ark=e=>vis(e.detail),tast=e=>{if(e.key==='Escape'){if(meny)vis(null);else router.back()}};
  window.addEventListener('side',bytt);window.addEventListener('meny',ark);window.addEventListener('keydown',tast);
  return ()=>{window.removeEventListener('side',bytt);window.removeEventListener('meny',ark);window.removeEventListener('keydown',tast)};
 },[meny]);
 const Side=r.startsWith('/skjold-ny')?Ny:r.startsWith('/skjold-enhet')?Enhet:Liste;
 const noter=()=>{if(!merknad.trim())return;const panel=document.querySelector('[aria-expanded=true]')?.textContent;legg([...forslag,valgt+(panel?' · '+panel:'')+' — '+merknad.trim()]);skriv('')};
 return <main>
  <aside className="venstre">
   <div className="merke"><Icon name="waves" size={25} color="#F0C46A"/> SKJOLD MUSIKK</div>
   <h1>Prøverom</h1><p>Åpne en meny på telefonen. Prøv et valg og skriv ned det du vil endre.</p>
   <h2>Gå til</h2>
   <nav>{sider.map(([navn,type,id,ikon])=><button key={id} aria-pressed={r===sti(id)} onClick={()=>router.start(sti(id))}><Icon name={ikon} size={19} color={r===sti(id)?'#F0C46A':'#b9b5c0'}/>{navn}<small>{type}</small></button>)}</nav>
   <p className="hint">Kun eksempeldata. Ingen lyd eller kontakt med ekte enheter.</p>
  </aside>
  <section id="mobil" style={{'--bredde':bredde+'px'}}>
   <div className="status"><b>9:41</b><i/><span>▂▄▆ ▰</span></div>
   <div id="app"><Side key={r+v}/></div>
   {meny&&<div className="slor" onClick={()=>vis(null)}><article role="dialog" aria-label={meny.title} onClick={e=>e.stopPropagation()}>
    <h3>{meny.title}</h3>{meny.subtitle&&<p>{meny.subtitle}</p>}
    {meny.actions.map((a,i)=><button key={i} className={a.destructive?'fare':''} onClick={()=>{vis(null);a.onPress()}}>{a.text}{a.active?'  ✓':''}</button>)}
    <button onClick={()=>vis(null)}>Avbryt</button>
   </article></div>}
   <div id="melding" hidden/><div className="hjem"/>
  </section>
  <aside className="hoyre">
   <h2>Skjermbredde</h2>
   <div className="bredder">{[375,393,430].map(n=><button key={n} aria-pressed={bredde===n} onClick={()=>velg(n)}>{n} pt</button>)}</div>
   <h2>Designnotater · {valgt}</h2>
   <textarea aria-label="Endringsforslag" value={merknad} onChange={e=>skriv(e.target.value)} placeholder="Flytt for eksempel lydvalgene over kildevelgeren …"/>
   <button className="legg" disabled={!merknad.trim()} onClick={noter}>Legg til forslag</button>
   {forslag.length>0&&<><textarea aria-label="Alle forslag" readOnly onFocus={e=>e.target.select()} value={forslag.join('\n\n')}/><p>Marker og kopier forslagene hit i chatten.</p></>}
   <p>Notatene varer til du lukker eller laster inn siden på nytt.</p>
   <button className="null" onClick={()=>{if(confirm('Nullstille rom og slette notatene?'))location.reload()}}>Nullstill prøveøkten</button>
  </aside>
 </main>
}
createRoot(document.getElementById('root')).render(<App/>);
