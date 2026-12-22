import { useEffect, useRef, useState } from 'react';
import { Modal } from 'react-native';
import { router } from 'expo-router';
import { api } from '../api';
import { shareAssets } from '../actions';
import { setViewerList } from '../store';
import { longDate } from '../format';
import type { Memory } from '../types';
import { bla, type Posisjon } from '../minneSpill';
import { choose, DialogHost, dialogApen } from './Dialog';
import { DelArkVert } from './DelArk';
import { DelFremdrift } from './DelFremdrift';

// Akkordene fra prototypen. Lydmotoren starter først ved et aktivt valg.
function akkord(ctx: AudioContext, bilde: number, sekunder: number) {
  const t = ctx.currentTime;
  const gain = ctx.createGain();
  gain.connect(ctx.destination);
  gain.gain.setValueAtTime(0,t);
  gain.gain.linearRampToValueAtTime(.035,t + .5);
  gain.gain.exponentialRampToValueAtTime(.0001,t + sekunder);
  for (const hz of [[196,247,294],[165,196,247],[131,196,262],[147,220,294]][bilde % 4]) {
    const wave = ctx.createOscillator();
    wave.frequency.value = hz;
    wave.connect(gain);
    wave.start(t);
    wave.stop(t + sekunder);
  }
  return () => gain.disconnect();
}

export function MinneSpiller({ liste, start, lukk }: {album?: boolean; liste: Memory[]; start: number; lukk: () => void}) {
  // Behold rekkefølgen selv når en favorittendring oppdaterer biblioteket.
  const minner = useRef(liste.filter(m => m.assets.length)).current;
  const [pos, sett] = useState({minne: Math.max(0,minner.indexOf(liste[start])), bilde:0});
  const [pause, stopp] = useState(false);
  const [oversikt, visAlle] = useState(false);
  const [sek, tid] = useState(6);
  const [lyd, spill] = useState<AudioContext | null>(null);
  const [favoritter, endre] = useState<Record<string,boolean>>({});
  const [feil, meld] = useState('');
  const [klar, lastet] = useState('');
  const [lagrer, lagre] = useState(false);
  const flate = useRef<HTMLElement>(null);
  const markor = useRef<HTMLSpanElement>(null);
  const film = useRef<HTMLVideoElement>(null);
  const startX = useRef<number | null>(null);
  const andel = useRef(0);
  const m = minner[pos.minne];
  const a = m.assets[pos.bilde];
  const fav = favoritter[a.id] ?? a.isFavorite;
  const video = a.type === 'video';
  const vent = pause || oversikt;
  const tittel = (minne:Memory) => minne.yearsAgo ? 'På denne dagen' : minne.title;

  function hopp(ny:Posisjon | null) {
    if (!ny) return lukk();
    andel.current = 0;
    flate.current?.scrollTo(0,0);
    visAlle(false);
    stopp(false);
    meld('');
    sett(ny);
  }
  const bytt = (steg:1|-1, hel=false) => hopp(bla(minner.map(x => x.assets.length),pos,steg,hel));
  const neste = useRef(() => {});
  neste.current = () => bytt(1);
  useEffect(() => () => { void lyd?.close(); },[lyd]);
  useEffect(() => {
    if (!lyd || video || vent || klar !== a.id) return;
    return akkord(lyd,pos.bilde,sek);
  },[lyd,video,vent,klar,a.id,pos,sek]);
  useEffect(() => {
    const el = film.current;
    if (!el) return;
    if (vent) el.pause();
    else void el.play().catch(() => { if (!el.paused || !el.isConnected) return; stopp(true); });
  },[vent,a.id]);
  useEffect(() => {
    const vis = () => { if (markor.current) markor.current.style.transform = 'scaleX(' + andel.current + ')'; };
    vis();
    if (vent || (!video && klar !== a.id)) return;
    let sist = performance.now(), ramme:number;
    function tegn(t:number) {
      if (!document.hidden && !dialogApen()) {
        const el = film.current;
        if (el && el.duration) andel.current = el.currentTime / el.duration;
        else if (!video) andel.current += Math.min(100,t-sist)/(sek*1000);
        vis();
        if (!video && andel.current >= 1) return neste.current();
      }
      sist=t;
      ramme=requestAnimationFrame(tegn);
    }
    ramme=requestAnimationFrame(tegn);
    return () => cancelAnimationFrame(ramme);
  },[vent,video,klar,a.id,pos,sek]);
  useEffect(() => {
    function tast(e:KeyboardEvent) {
      if (dialogApen() || e.defaultPrevented) return;
      if (e.key === 'ArrowRight') bytt(1);
      else if (e.key === 'ArrowLeft') bytt(-1);
      else if (e.key === ' ') stopp(v => !v);
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') rull(e.key === 'ArrowUp');
      else return;
      e.preventDefault();
    }
    window.addEventListener('keydown',tast);
    return () => window.removeEventListener('keydown',tast);
  });
  function rull(opp:boolean) {
    const el=flate.current;
    if (el) el.scrollTo({top:opp ? 0 : el.clientHeight - 64,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant':'smooth'});
  }
  async function favoritt() {
    lagre(true);
    try {
      await api.updateAssets([a.id],{is_favorite:!fav});
      endre(f => ({...f,[a.id]:!fav}));
    } catch { meld('Kunne ikke endre favoritten'); }
    finally { lagre(false); }
  }
  async function meny(varighet:boolean) {
    stopp(true);
    if (varighet) {
      const svar=await choose('Tid per bilde',[3,6,10].map(s => ({label:s+' sekunder',value:String(s)})));
      if (svar) tid(Number(svar));
    } else {
      const svar=await choose('Bildevalg',[{label:'Åpne i bildeviseren',value:'vis'}],[a.fileName,longDate(a.takenAt)].filter(Boolean).join(' · '));
      if (svar) {
        lukk();
        setViewerList(m.assets);
        router.push(('/bilde/'+encodeURIComponent(a.id)) as never);
        return;
      }
    }
    stopp(pause);
  }
  function knapp(ikon:string,tekst:string,handling:()=>void) {
    return <button title={tekst} aria-label={tekst} onClick={handling}><i>{ikon}</i></button>;
  }
  return <Modal transparent onRequestClose={lukk}>
    <div className="bweb">
      <link rel="stylesheet" href="/material/bilder.css" precedence="bilder"/>
      <section ref={flate} className="m3" id="minnespiller" aria-label="Minner" onScroll={e=>visAlle(e.currentTarget.scrollTop >= 10)}>
        <div className="memBar">
          <div>{knapp('close','Lukk minnet',lukk)}<span>{tittel(m)}</span></div>
          <div className="memTransport">
            {knapp(pause?'play_arrow':'pause',pause?'Spill av':'Pause',()=>stopp(!pause))}
            <div className="memTrack">{m.assets.map((b,i)=><button key={b.id} title={'Vis bilde '+(i+1)} onClick={()=>hopp({...pos,bilde:i})}>
              <span ref={i===pos.bilde ? markor : null} style={{transform:i<pos.bilde?'scaleX(1)':'scaleX(0)'}}/>
            </button>)}</div>
            {knapp(lyd?'volume_up':'volume_off',lyd?'Slå av lyd':'Slå på lyd',()=>spill(lyd ? null : new AudioContext()))}
          </div>
          {knapp('settings','Tid per bilde',()=>meny(true))}
        </div>
        <div className="memStage">
          {([-1,1] as const).map(dir=>{
            const nabo=minner[pos.minne+dir];
            const navn=dir>0?'Neste':'Forrige';
            return nabo && <button key={dir} className={'memPreview '+(dir>0?'after':'before')} title={navn+' minne'} onClick={()=>bytt(dir,true)}>
              <img draggable={false} src={api.fileUrl(nabo.assets[0].id,'preview')} alt=""/>
              <span><small>{navn}</small>{tittel(nabo)}</span>
            </button>;
          })}
          <div className="memFrame" onPointerDown={e=>{startX.current=e.clientX;}}
            onPointerUp={e=>{
              if (startX.current == null || (e.target as Element).closest('button')) return;
              const dx=e.clientX-startX.current;
              if(Math.abs(dx)>42) bytt(dx<0 ? 1:-1);
              else stopp(!pause);
            }}>
            {video ? <video key={a.id} ref={film} className="memImage" src={api.fileUrl(a.id,'video')} playsInline muted={!lyd} onEnded={()=>bytt(1)} onError={()=>meld('Kan ikke spille av videoen')}/> :
              <img key={a.id} className="memImage" alt={a.fileName ?? ''} draggable={false} src={api.fileUrl(a.id,'preview')}
                onLoad={()=>lastet(a.id)} onError={()=>{meld('Kunne ikke laste bildet');lastet(a.id);}}/>}
            <div className="memTop"><span>{feil || longDate(a.takenAt)}</span>
              <button disabled={lagrer} title={fav?'Fjern fra favoritter':'Legg til i favoritter'} onClick={favoritt}><i className={fav?'filled':''}>star</i></button>
              {knapp('share','Del bildet',()=>{stopp(true);void shareAssets([a.id]);})}
              {knapp('more_vert','Flere valg',()=>meny(false))}
            </div>
            {(pos.minne>0 || pos.bilde>0) && <button data-a="memory:prev" title="Forrige bilde" onClick={()=>bytt(-1)}><i>chevron_left</i></button>}
            <button data-a="memory:next" title="Neste bilde" onClick={()=>bytt(1)}><i>chevron_right</i></button>
          </div>
        </div>
        <div className="memBottom">{knapp(oversikt?'expand_less':'expand_more',oversikt?'Skjul bilder':'Vis bilder',()=>rull(oversikt))}</div>
        <div className="memOverview"><h2>{tittel(m)}</h2>{m.assets.map((b,i)=><button key={b.id} onClick={()=>hopp({...pos,bilde:i})}>
          <img loading="lazy" src={api.fileUrl(b.id,'thumb')} alt={'Vis bilde '+(i+1)}/>
        </button>)}</div>
      </section>
    </div>
    <DelArkVert lokal/><DelFremdrift lokal/><DialogHost lokal/>
  </Modal>;
}
