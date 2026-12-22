import {useEffect,useRef,useState} from 'react';
import {isCapacitor,Utskrift} from './native.js';
import {widgetData,widgetMål} from './widget.mjs';

function øktId(konto) {
  if (!konto || !isCapacitor()) return '';
  try {
    const key='notat:widget:'+konto;
    const id=localStorage.getItem(key) || crypto.randomUUID();
    localStorage.setItem(key,id);
    return id;
  } catch { return ''; }
}

export function useWidget(data,sync,vis,utfør) {
  const konto=sync.auth.token && sync.auth.konto;
  const [scope] = useState(()=>øktId(konto));
  const sist=useRef('');
  const handling=useRef();
  handling.current=url=>{
    const mål=widgetMål(url,konto && scope,data.pages,vis);
    if (mål) utfør(mål);
  };
  const offline=sync.status==='frakoblet';
  useEffect(()=>{
    if (!isCapacitor()) return;
    const send=()=>{
      const json=JSON.stringify(widgetData(data,konto && scope,vis,offline));
      if (sist.current===json) return;
      sist.current=json;
      Utskrift.widget({json}).catch(()=>{if(sist.current===json) sist.current='';});
    };
    if (!konto || !vis || !sist.current) { send(); return; }
    const timer=setTimeout(send,650);
    const skjult=()=>{ if(document.hidden) send(); };
    document.addEventListener('visibilitychange',skjult);
    return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',skjult);};
  },[konto,scope,vis,offline,data.pages,data.recent]);
  useEffect(()=>{
    if (!isCapacitor()) return;
    const motta=e=>handling.current(e.detail);
    window.addEventListener('notat-widget',motta);
    return ()=>window.removeEventListener('notat-widget',motta);
  },[]);
}
