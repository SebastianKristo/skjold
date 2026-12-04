import { ScrollView, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WelcomeArt } from '../src/components/Art';
import { DriveMark, SkjoldMark, Wordmark } from '../src/components/Brand';
import { Icon, type IconName } from '../src/components/Icon';
import { T } from '../src/components/ui';
import { colors } from '../src/theme';

const POINTS: [IconName, string][] = [['folder', 'Mapper i farger, prosjekter og etiketter'], ['scan', 'Skann dokumenter rett til Drive'], ['offline', 'Det viktigste offline, også uten nett']];

/** Velkomstskjermen før innlogging: «Filene dine, på din egen server». */
export default function Welcome() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width >= 820;
  const art = Math.min(wide ? 420 : width - 48, height * 0.42, 420);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <LinearGradient colors={['rgba(224,112,90,0.30)', 'rgba(176,74,154,0.10)', colors.bg]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: height * 0.7 }} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24, paddingHorizontal: 24 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Wordmark size={18} />
        </View>
        <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: wide ? 64 : 8, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
          <View style={{ alignItems: 'center', marginTop: wide ? 0 : 18 }}>
            <WelcomeArt size={art} />
          </View>
          <View style={{ width: wide ? 440 : '100%', maxWidth: 480 }}>
            <T size={wide ? 44 : 34} weight="bold" style={{ letterSpacing: wide ? -1.6 : -1.2, lineHeight: wide ? 50 : 39 }}>Filene dine, på din egen server.</T>
            <T size={15} color={colors.dim} style={{ marginTop: 12, lineHeight: 22 }}>
              Last opp fra telefonen, del med en lenke og ha det viktigste med deg. Ingen andre ser filene dine.
            </T>
            {wide ? (
              <View style={{ marginTop: 22, gap: 10 }}>
                {POINTS.map(([ic, t]) => (
                  <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name={ic} size={17} color={colors.accentText} /></View>
                    <T size={14}>{t}</T>
                  </View>
                ))}
              </View>
            ) : null}
            <View style={{ gap: 12, marginTop: 28 }}>
              <Pressable onPress={() => router.push({ pathname: '/login', params: { skjold: '1' } })} accessibilityRole="button" accessibilityLabel="Logg inn med Skjold"
                style={(p) => [{ height: 54, borderRadius: 27, backgroundColor: colors.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }, p.pressed && { opacity: 0.85 }]}>
                <SkjoldMark size={15} color={colors.onPill} accent={colors.accent} />
                <T size={16} weight="semibold" color={colors.onPill}>Logg inn med Skjold</T>
              </Pressable>
              <Pressable onPress={() => router.push('/login')} accessibilityRole="button" accessibilityLabel="Bruk serveradresse"
                style={(p) => [{ height: 54, borderRadius: 27, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }, p.pressed && { opacity: 0.8 }]}>
                <Icon name="server" size={19} color={colors.text} />
                <T size={16} weight="semibold">Bruk serveradresse</T>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 22, justifyContent: wide ? 'flex-start' : 'center' }}>
              <DriveMark size={18} />
              <T size={12} color={colors.faint}>Skjold Drive · selvhostet · MIT-lisens</T>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
