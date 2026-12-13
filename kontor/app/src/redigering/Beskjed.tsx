import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated } from 'react-native';
import { T } from '../ui';
import { tonInn, tonUt, useReduserBevegelse, VARIGHET } from '../bevegelse';
import { Glass } from './glass';

/** Kort beskjed i glass øverst til høyre, under toppfeltet («Skjermvisning er på.»). Toner inn, og bort av seg selv. */
export function Beskjed({ tekst, nøkkel, topp }: { tekst: string; nøkkel: number; topp: number }) {
  const synlig = useRef(new Animated.Value(0)).current;
  const [vist, setVist] = useState('');
  const reduser = useReduserBevegelse();
  useEffect(() => {
    if (!tekst) return;
    setVist(tekst);
    AccessibilityInfo.announceForAccessibility(tekst);
    synlig.setValue(0);
    Animated.sequence([
      tonInn(synlig, VARIGHET.middels),
      Animated.delay(2200),
      tonUt(synlig, VARIGHET.middels),
    ]).start(({ finished }) => { if (finished) setVist(''); });
  }, [nøkkel]);
  if (!vist) return null;
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', top: topp, right: 12, maxWidth: 300, opacity: synlig, transform: reduser ? [] : [{ translateY: synlig.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }, { scale: synlig.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }}>
      <Glass rund={18} style={{ paddingHorizontal: 16, paddingVertical: 10 }}>
        <T size={14} weight="medium">{vist}</T>
      </Glass>
    </Animated.View>
  );
}
