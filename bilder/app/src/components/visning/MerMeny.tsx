import { SymbolView, type SFSymbol } from 'expo-symbols';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Platform, Animated, ScrollView, useWindowDimensions, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from '../Trykk';
import { colors } from '../../theme';
import { Glass, hasLiquidGlass } from '../Glass';
import { KURVE_INN, NATIVE, reduserBevegelse, SKALA_FRA, VARIGHET } from '../../bevegelse';
import { Icon, type IconName } from '../Icon';
import { T } from '../ui';

// «…»-menyen i visningen: en glassmeny under knappen øverst til høyre. Øverst en rad med tre store valg
// (Kopier, Dupliser, Skjul), så en liste. Valg med › åpner en undermeny i samme glassflate.

export type MenyValg = { id: string; tittel: string; icon: IconName; under?: MenyValg[]; fare?: boolean; undertekst?: string };

const android = Platform.OS === 'android';
const symboler: Record<string,SFSymbol> = {
  kopier:'doc.on.doc.fill',dupliser:'plus.square.on.square',skjul:'eye.slash.fill',
  lysbilder:'play.rectangle','legg-til':'photo.on.rectangle',endre:'info.circle',album:'rectangle.stack',
  mappe:'lock',dato:'calendar',sted:'mappin', 'del-lenke':'link','last-ned':'arrow.down.circle',
};
function MenyIkon({v,size}:{v:MenyValg;size:number}) {
  const symbol = v.icon === 'eye' ? 'eye.fill' : symboler[v.id];
  const farge = v.fare ? colors.danger : android ? '#ffc0af' : '#fff';
  return Platform.OS==='ios' && symbol ? <SymbolView name={symbol} size={size} weight="semibold" tintColor={farge} /> :
    <Icon name={v.icon} size={size} color={farge} />;
}

export function MerMeny({ topp, hoyre = 12, rad, valg, onVelg, onLukk }: {
  /** `hoyre`: avstand fra høyre kant (på brede skjermer står menyen til venstre for infopanelet). */
  topp: number; hoyre?: number; rad: MenyValg[]; valg: MenyValg[]; onVelg: (id: string) => void; onLukk: () => void;
}) {
  const [under, setUnder] = useState<MenyValg | null>(null);
  // Menyen vokser fra knappen (øverst til høyre) og toner inn, uten å sprette. På iOS 26 toner glasset selv, og bare
  // innholdet får opasitet (en forelder med opasitet eller skala gjør Liquid Glass flatt).
  const inn = useRef(new Animated.Value(0)).current;
  const { width, height } = useWindowDimensions();
  const { bottom, left } = useSafeAreaInsets();
  useEffect(() => {
    Animated.timing(inn, { toValue: 1, duration: VARIGHET.middels, easing: KURVE_INN, useNativeDriver: NATIVE }).start();
  }, [inn]);
  const velg = (v: MenyValg) => {
    if (v.under) { setUnder(v); return; }
    onLukk();
    onVelg(v.id);
  };
  const liste = under ? under.under ?? [] : valg;
  if (Platform.OS === 'web') {
    const hints: Record<string,string> = {'last-ned':'D',skjul:'A'};
    const tilbake = () => setUnder(under?.id === 'ekstra' ? null : valg.find(v => v.id === 'ekstra') ?? null);
    return <div style={{position:'absolute',inset:0,zIndex:100}} onClick={onLukk}>
      <style>{`
.photoMenu{
 position:absolute;box-sizing:border-box;pointer-events:auto;
 width:min(266px,calc(100% - 16px));max-height:calc(100dvh - 96px);overflow:auto;overscroll-behavior:contain;
 padding:7px 0;border-radius:14px;background:#202124;color:#e8eaed;
 box-shadow:0 4px 10px #0004,0 12px 32px #0005;transform-origin:calc(100% - 30px) top;
}
.photoMenu button{
 display:flex;justify-content:space-between;text-align:left;width:100%;padding:0 16px;
 min-height:46px;font:460 15px BilderFlex,sans-serif;align-items:center;border:0;background:none;color:inherit;cursor:pointer;border-radius:0;outline:none
}
.photoMenu button:is(:hover,:focus-visible){background:#ffffff14;box-shadow:none}
.photoMenu kbd{font:400 12px BilderFlex,sans-serif;color:#bdc1c6}
@media(prefers-reduced-motion:no-preference){
 .photoMenu{animation:menuFromBar .29s cubic-bezier(.18,.85,.24,1)}
 @keyframes menuFromBar{
  from{opacity:0;transform:translateY(-28px) scale(.78,.45);clip-path:inset(0 0 93% 76% round 32px)}
  to{opacity:1;transform:none;clip-path:inset(-40px round 14px)}
 }
}
      `}</style>
      <div className="photoMenu" role="menu" aria-label="Flere valg" style={{top:topp,right:hoyre,maxHeight:height-topp-14}} onClick={e=>e.stopPropagation()}
        onKeyDown={e=>{
          const knapper = Array.from(e.currentTarget.querySelectorAll('button'));
          const i = knapper.indexOf(document.activeElement as HTMLButtonElement);
          const n = knapper.length;
          const neste: Record<string,number> = {ArrowUp:(i+n-1)%n,ArrowDown:(i+1)%n,Home:0,End:n-1};
          if (e.key === 'Tab') onLukk();
          else if (e.key in neste) { e.preventDefault(); knapper[neste[e.key]].focus(); }
        }}>
        {under && <button role="menuitem" autoFocus onClick={tilbake}>← {under.tittel}</button>}
        {liste.map((v,i) => <button role="menuitem" autoFocus={!under && !i} key={v.id} title={v.undertekst} onClick={()=>velg(v)}>
          {v.tittel}<kbd>{v.under ? '›' : hints[v.id]}</kbd>
        </button>)}
      </div>
    </div>;
  }
  const skala = reduserBevegelse() ? 1 : inn.interpolate({ inputRange: [0, 1], outputRange: [SKALA_FRA, 1] });
  const ytre = hasLiquidGlass ? null : { opacity: inn, transform: [{ scale: skala }] };
  return (
    <View accessibilityViewIsModal style={StyleSheet.absoluteFill}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onLukk} accessibilityLabel="Lukk menyen" />
      <Animated.View style={[s.plass, { top: topp, right: hoyre, width: Math.min(Platform.OS === 'ios' ? 250 : 286, width - hoyre - left - 12) }, ytre]}>
        <Menyflate>
          <Animated.View style={{ opacity: hasLiquidGlass ? inn : 1 }}>
          <ScrollView key={under?.id ?? "hoved"} style={{ maxHeight: Math.max(60, height - topp - bottom - 24) }}>
          {under ? (
            <Pressable onPress={() => setUnder(null)} accessibilityRole="button" accessibilityLabel="Tilbake" style={(st) => [s.linje, s.tilbake, st.pressed && s.trykket]}>
              <Icon name="chevronLeft" size={18} color="#fff" strokeWidth={2.2} />
              <T weight="semibold" size={15} color="#fff" style={{ flex: 1 }}>{under.tittel}</T>
            </Pressable>
          ) : (
            <View style={[s.rad, android && { margin: 6, gap: 4, paddingHorizontal: 0, paddingVertical: 0, borderRadius: 20, overflow: 'hidden' }]}>
              {rad.map((v) => (
                <Pressable key={v.id} onPress={() => velg(v)} accessibilityRole="button" accessibilityLabel={v.tittel} style={(st) => [s.flis, android && { backgroundColor: '#57332c', borderRadius: 5, minHeight: 62 }, st.pressed && s.trykket]}>
                  <MenyIkon v={v} size={21} />
                  <T size={12} weight="semibold" color="#fff" numberOfLines={1}>{v.tittel}</T>
                </Pressable>
              ))}
            </View>
          )}
          {!android && <View style={s.skille} />}
          {liste.map((v, i) => (
            <Pressable key={v.id} onPress={() => velg(v)} accessibilityRole="menuitem" accessibilityLabel={v.tittel}
              style={(st) => [s.linje, android && { paddingHorizontal: 16, minHeight: 52 }, !android && !under && (i===0 || i===2) && s.linjeKant, st.pressed && s.trykket, (st as { hovered?: boolean }).hovered && s.trykket]}>
              <MenyIkon v={v} size={20} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={android ? 14 : 16} weight="medium" adjustsFontSizeToFit minimumFontScale={0.8} color={v.fare ? colors.danger : android ? '#ffc0af' : '#fff'} numberOfLines={1}>{v.tittel}</T>
                {v.undertekst ? <T size={12} color="rgba(242,242,238,0.6)" numberOfLines={1}>{v.undertekst}</T> : null}
              </View>
              {v.under ? <Icon name="chevronRight" size={16} color="rgba(242,242,238,0.6)" strokeWidth={2.2} /> : null}
            </Pressable>
          ))}
          </ScrollView>
          </Animated.View>
        </Menyflate>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  plass: { position: 'absolute', transformOrigin: 'top right' } as never,
  flate: { paddingVertical: 8 },
  rad: { flexDirection: 'row', gap: 6, paddingHorizontal: 8, paddingTop: 4, paddingBottom: 6 },
  flis: { flex: 1, height: 60, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 6 },
  skille: { height:StyleSheet.hairlineWidth, backgroundColor:'rgba(255,255,255,0.18)',marginHorizontal:22 },
  linje: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 24, paddingVertical: 8 },
  linjeKant: { minHeight:58, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.12)' },
  tilbake: { gap: 8 },
  trykket: { backgroundColor: 'rgba(255,255,255,0.08)' },
});

function Menyflate({ children }: { children: ReactNode }) {
  if (Platform.OS === 'android') {
    return <View style={[s.flate, { backgroundColor: '#353236', borderRadius: 24, elevation: 8 }]}>{children}</View>;
  }
  return <Glass radius={34} klipp={!hasLiquidGlass} synlig style={s.flate}>{children}</Glass>;
}
