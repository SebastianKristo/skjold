import { utganger } from './bibliotek.mjs';
let utgang = null;
const lyttere = new Set();
const velgUtgang = o => { utgang = o; for (const fn of lyttere) fn(); };
export const player = { setOutput: velgUtgang, cancelOutput: () => velgUtgang(null) };
export const usePlayerValue = velg => {
  const output = React.useSyncExternalStore(fn => { lyttere.add(fn); return () => lyttere.delete(fn); }, () => utgang);
  return velg({ output, queue: [], index: 0, connecting: false, connectError: null });
};
// Nettleserversjonen erstatter bare plattformtjenestene og navigasjonen.
import React from 'react';
import { View,Image,StyleSheet } from 'react-native';
export { Image };
export const api={loggedIn:true, outputs: async () => ({ outputs: utganger })}, offline={localCover:()=>null},logoSvg=()=>'',isLiquidGlassAvailable=()=>false;
export const tap=()=>{},warn=tap,select=tap,success=tap,autoTap=tap,hapticCount=()=>0,thud=tap;
export const ActivityAction={},startActivityAsync=async()=>{};
export const GlassContainer=View,GlassView=View,BlurView=({style})=><View pointerEvents="none" style={style}/>;
export const LinearGradient=({colors,style,children})=><View style={[style,{backgroundImage:'linear-gradient(125deg,'+colors.join(',')+')'}]}>{children}</View>;
const minne=new Map();
export const getItem=async k=>minne.get(k)??null,setItem=async(k,v)=>minne.set(k,v);
let sider=['/skjold','/skjold-enhet?vert=s1.example.org:8765'];
export const router={
  dismissTo(p){sider=[p];vis()},
  push(p){sider.push(p);vis()},
  replace(p){sider[sider.length-1]=p;vis()},
  back(){if(sider.length>1)sider.pop();vis()},
  canGoBack:()=>sider.length>1,
  start(p){sider=p==='/skjold'?[p]:['/skjold',p];vis()},
};
export const useFocusEffect=fn=>React.useEffect(fn,[fn]);
export const side=()=>sider.at(-1);
export const useLocalSearchParams=()=>Object.fromEntries(new URLSearchParams(side().split('?')[1]||''));
function vis(){window.dispatchEvent(new Event('side'))}
export function Screen({title,back,children,items,hideHeader,scrollEnabled=true}){
  return <>{!hideHeader && <header>{back?<button aria-label="Tilbake" onClick={router.back}>‹</button>:<b/>}<strong>{title}</strong>
  {items?.length?<button aria-label="Legg til" onClick={items[0].onPress}>＋</button>:<b/>}</header>}
  <div id="innhold" style={scrollEnabled?undefined:{overflowY:"hidden"}}><View>{children}</View></div></>;
}
let timer;
export function toast(msg){
  const el=document.querySelector('#melding');el.textContent=msg;el.hidden=false;clearTimeout(timer);timer=setTimeout(()=>el.hidden=true,2600);
}
export function showMenu(menu){window.dispatchEvent(new CustomEvent('meny',{detail:menu}))}
export const SafeAreaView=View;

export const useSafeAreaInsets = () => ({ top: 0, bottom: 20, left: 0, right: 0 });
