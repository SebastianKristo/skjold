import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api';

type Ord = {tekst:string; x:number; y:number; w:number; h:number};
type Svar = {tekst:string; ord:Ord[]; venter?:boolean};

export function useBildetekst(id: string, aktiv: boolean) {
  const [data,sett] = useState<Svar>();
  const [feil,settFeil] = useState('');
  useEffect(()=>{
    if (!aktiv || data) return;
    let avbrutt=false;
    let timer:ReturnType<typeof setTimeout>;
    settFeil('');
    const hent = async (forsok:number) => {
      try {
        const svar=await api.req<Svar>('/api/assets/'+encodeURIComponent(id)+'/ocr');
        if (avbrutt) return;
        if (svar.venter) {
          if (forsok<15) timer=setTimeout(()=>hent(forsok+1),2000);
          else settFeil('Bildet står i kø. Prøv igjen senere.');
        } else if (Array.isArray(svar.ord)) sett(svar);
        else settFeil('Oppdater Bilder-serveren for å lese tekst.');
      } catch(e) {
        if (!avbrutt) settFeil(e instanceof ApiError && e.status===404 ? 'Oppdater Bilder-serveren for å lese tekst.' : (e as Error).message);
      }
    };
    void hent(0);
    return ()=>{avbrutt=true;clearTimeout(timer);};
  },[aktiv,id,data]);
  return { data, feil };
}
