import { MaterialKnapp } from './MaterialKnapper';
import { useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { SymbolView } from 'expo-symbols';
import { api, ApiError } from '../../api';
import { toast } from '../../store';
import { Glass, GlassTrykk } from '../Glass';
import { Pressable } from '../Trykk';
import { Icon } from '../Icon';
import { T } from '../ui';

type Ord = {tekst:string; x:number; y:number; w:number; h:number};
type Svar = {tekst:string; ord:Ord[]; venter?:boolean};

export function Bildetekst({id,ramme,bunn}:{id:string;ramme:{x:number;y:number;w:number;h:number};bunn:number}) {
  const [aktiv,vis] = useState(false);
  const [leser,visLeser] = useState(false);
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
  const kopier=async (tekst:string)=>{
    try {await Clipboard.setStringAsync(tekst);toast('Kopiert');} catch {toast('Kunne ikke kopiere teksten');}
  };
  const y=Math.max(6, Math.min(ramme.y+ramme.h-52,bunn));
  return <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
    {aktiv && data && <View pointerEvents="box-none" style={{position:'absolute',left:ramme.x,top:ramme.y,width:ramme.w,height:ramme.h}}>
      {data.ord.slice(0,400).map((o,i)=><Pressable key={i} accessibilityLabel={'Kopier '+o.tekst} accessibilityRole="button" onPress={()=>kopier(o.tekst)}
        style={{position:'absolute',left:o.x*ramme.w,top:o.y*ramme.h,width:o.w*ramme.w,height:o.h*ramme.h,borderRadius:2,backgroundColor:'rgba(111,177,255,0.42)'}} />)}
    </View>}
    {aktiv && leser && data && <View style={[s.tekst,{height:Math.max(100,y-112),top:96}]}>
      <ScrollView><Text selectable style={{fontSize:17,color:'white',lineHeight:24}}>{data.tekst}</Text></ScrollView>
      <Pressable onPress={()=>visLeser(false)} style={s.knapp}><T color="#fff">Ferdig</T></Pressable>
    </View>}
    <View pointerEvents="box-none" style={[s.rad,{top:y,right:Math.max(12,ramme.x+12),left:Math.max(12,ramme.x+12)}]}>
      {aktiv && (data?.tekst ? <>
        <GlassTrykk onPress={()=>kopier(data.tekst)} innhold={s.knapp}><T weight="semibold" color="#fff">Kopier alt</T></GlassTrykk>
        <GlassTrykk onPress={()=>visLeser(!leser)} innhold={s.knapp}><T weight="semibold" color="#fff">{leser?'Lukk':'Vis tekst'}</T></GlassTrykk>
      </> : <Glass radius={20} style={{flexShrink:1,padding:10}}><T color="#fff" size={13}>{feil || (data?'Ingen tekst funnet':'Leser tekst …')}</T></Glass>)}
      {Platform.OS === 'android' ? (
        <MaterialKnapp ikon="document_scanner" label="Tekst i bildet" valgt={aktiv} onPress={() => { vis(!aktiv); visLeser(false); }} />
      ) : <GlassTrykk style={{width:40,height:40,marginLeft:'auto'}} innhold={s.sirkel} accessibilityRole="button" accessibilityLabel="Tekst i bildet"
        accessibilityState={{selected:aktiv}} onPress={()=>{vis(!aktiv);visLeser(false);}}>
        <View style={[s.sirkel,aktiv && {backgroundColor:'#008aff'}]}>
        {Platform.OS==='ios'?<SymbolView name="text.viewfinder" size={23} tintColor="white" weight="semibold"/>:<Icon name="tekstSkann" size={23} color="#fff"/>}
        </View>
      </GlassTrykk>}
    </View>
  </View>;
}
const s=StyleSheet.create({
  sirkel:{height:40,width:40,borderRadius:20,alignItems:'center',justifyContent:'center'},
  rad:{position:'absolute',flexDirection:'row',alignItems:'center',gap:6},
  knapp:{paddingHorizontal:12,minHeight:40,justifyContent:'center'},
  tekst:{position:'absolute',left:12,right:12,borderRadius:22,backgroundColor:'#161618',padding:16},
});
