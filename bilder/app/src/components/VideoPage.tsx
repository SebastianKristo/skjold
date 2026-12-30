import { useLocalSearchParams } from 'expo-router';
import { Pressable } from './Trykk';
import { colors } from '../theme';
import { useEffect, useRef, useState } from 'react';
import { Platform, View, TextInput, ScrollView, Text } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { api } from '../api';
import type { Asset } from '../types';
import { AssetImage } from './Thumb';

/** Avstanden fra kantene der videokontrollene (spol, knapper) ligger: der starter ikke sveipet opp/ned. */
export const KONTROLL_TOPP = 100;
export const KONTROLL_BUNN = 160;

/**
 * En video i visningen. Den spiller bare når den er den som vises.
 * Dra opp eller ned midt på videoen lukker visningen eller åpner info. Det tar visningen seg av (gesture-handler
 * på UI-tråden, se app/bilde/[id].tsx); spolelinja og knappene nederst og øverst får være i fred.
 */
type Side = { asset: Asset; width: number; height: number; active: boolean; lav: boolean };

export function VideoPage({ asset, width, height, active, lav }: Side) {
  // Nabosidene trenger bare stillbildet. Behold avspillingsposisjonen når vi blar én side tilbake.
  const [startet, setStartet] = useState(active);
  useEffect(() => { if (active) setStartet(true); }, [active]);
  return (
    <View style={{ width, height, backgroundColor: colors.bg }}>
      <View style={{ position: 'absolute', inset: 0 } as never}>
        <AssetImage id={asset.id} kind={lav ? 'thumb' : 'preview'} thumbhash={asset.thumbhash} fit="contain" />
      </View>
      {(active || startet) && <Spiller asset={asset} width={width} height={height} active={active} />}
    </View>
  );
}

function Spiller({ asset, width, height, active }: Omit<Side, 'lav'>) {
  const src = api.source(api.fileUrl(asset.id, 'video'));
  const player = useVideoPlayer({ uri: src.uri, headers: src.headers }, (p) => { p.loop = false; });
  useEffect(() => {
    if (active) player.play(); else player.pause();
  }, [active, player]);
  const {id,t}=useLocalSearchParams<{id:string;t?:string}>();
  const sek=id===asset.id&&t!=null?Number(t):(asset.treffMs??0)/1000;
  const hoppet=useRef(false);
  const [linjer,sett]=useState<{video_ms:number;tekst:string;kilde:string}[]>([]);
  const [aapen,vis]=useState(false);
  const [ord,sok]=useState('');
  useEffect(()=>{
    if(!active) return;
    let lever=true;
    // På nettet kommer hendelsen før player.status er oppdatert, så statusen må leses fra hendelsen.
    const hopp=(status=player.status)=>{
      if(!hoppet.current&&Number.isFinite(sek)&&sek>0&&status==='readyToPlay'){
        player.currentTime=sek;
        hoppet.current=true;
      }
    };
    const sub=player.addListener('statusChange',e=>hopp(e.status));
    hopp();
    api.req('/api/assets/'+asset.id+'/analyse').then(r=>{if(lever&&Array.isArray(r)) sett(r);}).catch(()=>{});
    return ()=>{lever=false;sub.remove();};
  },[player,asset.id,active,sek]);
  return <><VideoView player={player} surfaceType={Platform.OS === 'android' ? 'textureView' : undefined} style={{ width, height }} contentFit="contain" nativeControls allowsPictureInPicture />
    {active&&linjer.length>0&&<View style={{position:'absolute',top:Math.min(112,height*0.22),right:16,width:aapen?Math.min(width-32,360):undefined,borderRadius:18,backgroundColor:'rgba(18,18,20,0.94)',padding:12}}>
      <Pressable accessibilityRole="button" onPress={()=>vis(!aapen)}><Text style={{color:'white'}}>{aapen?'Lukk tekst':'Videotekst'}</Text></Pressable>
      {aapen&&<>
        <TextInput value={ord} onChangeText={sok} placeholder="Søk i tale og tekst" placeholderTextColor="#ccc" style={{color:'white',paddingVertical:12}} />
        <ScrollView keyboardShouldPersistTaps="handled" style={{maxHeight:height*0.34}}>
          {linjer.filter(l=>l.tekst.toLowerCase().includes(ord.toLowerCase())).map(l=>
            <Pressable accessibilityRole="button" key={l.kilde+l.video_ms} onPress={()=>{player.currentTime=l.video_ms/1000;player.play();vis(false);}} style={{paddingVertical:10}}>
              <Text style={{color:'white'}}>{Math.floor(l.video_ms/60000)}:{String(Math.floor(l.video_ms/1000)%60).padStart(2,'0')} · {l.kilde}  {l.tekst}</Text>
            </Pressable>)}
        </ScrollView>
      </>}
    </View>}
  </>;

}
