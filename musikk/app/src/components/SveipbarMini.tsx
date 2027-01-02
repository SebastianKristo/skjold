import { lagStil, useFarger } from '../tema';
import { registrerMini } from './miniMaal';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { FJERN_BREDDE, miniSveip } from '../brettLayout';
import { select, tap } from '../haptics';
import { reduceMotion } from '../motion';
import { player } from '../player';
import { Icon } from './Icon';
import { Pressable } from './Trykk';
import { T } from './ui';

const android = Platform.OS === 'android';

export function SveipbarMini({ children, style, spor }: { children: (avbryt: (() => void) | undefined) => ReactNode; style: StyleProp<ViewStyle>; /** Sangen som vises. Ny sang lukker sveipet. */ spor?: string }) {
  const colors = useFarger();
  const fjernTekst = android ? colors.paaFjern : colors.bgDeep;
  const s = useStil();
  const x = useRef(new Animated.Value(0)).current;
  const bredde = useRef(360);
  const aapen = useRef(false);
  const fjerner = useRef(false);
  const [kanTrykke, settKanTrykke] = useState(false);
  useEffect(() => () => x.stopAnimation(), [x]);
  // Ny sang: lukk sveipet uten å bygge raden på nytt, så omslag og tittel ikke blinker.
  useEffect(() => {
    x.stopAnimation();
    x.setValue(0);
    aapen.current = false;
    fjerner.current = false;
    settKanTrykke(false);
  }, [spor, x]);

  const { sveip, fjern, avbryt } = useMemo(() => {
    let varslet = false;
    const fest = (vis: boolean) => {
      aapen.current = vis;
      settKanTrykke(vis);
      const toValue = vis ? -FJERN_BREDDE : 0;
      if (reduceMotion()) x.setValue(toValue);
      else Animated.spring(x, { toValue, speed: 22, bounciness: 0, useNativeDriver: true }).start();
    };
    const fjern = () => {
      if (fjerner.current) return;
      fjerner.current = true;
      settKanTrykke(false);
      const spor = player.current;
      Animated.timing(x, { toValue: -bredde.current - FJERN_BREDDE, duration: reduceMotion() ? 0 : 165, useNativeDriver: true })
        .start(({ finished }) => {
          if (!finished) return;
          fjerner.current = false;
          if (spor !== player.current) return fest(false);
          if (!android) tap();
          player.dismissMiniPlayer();
        });
    };
    const sveip = PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => !fjerner.current && g.numberActiveTouches === 1 &&
        (g.dx < -10 || (aapen.current && g.dx > 10)) && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderGrant: () => { varslet = aapen.current; x.stopAnimation(); },
      onPanResponderMove: (_, g) => {
        x.setValue(Math.min(0, g.dx - (aapen.current ? FJERN_BREDDE : 0)));
        if (!varslet && miniSveip(g.dx, g.dy, bredde.current, false) !== 'lukk') {
          varslet = true;
          select();
        }
      },
      onPanResponderTerminate: () => fest(aapen.current),
      onPanResponderRelease: (_, g) => {
        const valg = miniSveip(g.dx, g.dy, bredde.current, aapen.current);
        if (!varslet && valg !== 'lukk') select();
        if (valg === 'fjern') fjern();
        else fest(valg === 'vis');
      },
    });
    const avbryt = () => {
      if (!aapen.current || fjerner.current) return;
      select();
      fest(false);
    };
    return { sveip, fjern, avbryt };
  }, [x]);

  const synlig = x.interpolate({
    inputRange: [-FJERN_BREDDE, -12, 0], outputRange: [1, 0, 0], extrapolate: 'clamp',
  });
  const skyv = x.interpolate({
    inputRange: [-FJERN_BREDDE, 0], outputRange: [0, FJERN_BREDDE], extrapolate: 'extend',
  });
  return (
    <View ref={registrerMini} collapsable={false} {...sveip.panHandlers} onLayout={e => { bredde.current = e.nativeEvent.layout.width; }}
      style={[style, { overflow: 'hidden' }]}>
      <Animated.View pointerEvents={kanTrykke ? 'auto' : 'none'} accessibilityElementsHidden={!kanTrykke}
        importantForAccessibility={kanTrykke ? 'auto' : 'no-hide-descendants'}
        style={[s.felt, android && s.materialFelt, { opacity: synlig, transform: [{ translateX: skyv }] }]}>
        <Pressable onPress={() => { if (android) tap(); fjern(); }} style={s.knapp} accessibilityRole="button" accessibilityLabel="Stopp avspillingen og tøm køen">
          <Icon name="trash" size={android ? 22 : 19} color={fjernTekst} />
          <T weight="bold" size={android ? 16 : 14} numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }} color={fjernTekst}>Fjern</T>
        </Pressable>
      </Animated.View>
      <Animated.View style={{ flexGrow: 1, transform: [{ translateX: x }] }}>
        {/* Fyll ut de indre hjørnene under sveipet. Den lukkede spilleren beholder formen sin. */}
        {android && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.materialKant, { opacity: synlig }]} />}
        {children(kanTrykke ? avbryt : undefined)}
      </Animated.View>
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  felt: { position: 'absolute', top: 0, bottom: 0, right: 0, width: FJERN_BREDDE + 24,
    borderTopRightRadius: 32, borderBottomRightRadius: 32, backgroundColor: colors.accent, paddingLeft: 24 },
  materialFelt: { width: FJERN_BREDDE - 4, paddingLeft: 0, borderTopLeftRadius: 8, borderBottomLeftRadius: 8,
    backgroundColor: colors.fjernFlate },
  materialKant: { backgroundColor: colors.surface2, borderRadius: 24, borderTopRightRadius: 8, borderBottomRightRadius: 8 },
  knapp: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8 },
}));
