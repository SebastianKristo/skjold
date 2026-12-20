import { useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FjordBakgrunn, FjordValg } from '../src/components/Fjord';
import { Pressable } from '../src/components/Trykk';
import { R, RKnapp, RT, SkjoldMerke, Toppknapp } from '../src/oppsett/radar';

export default function Welcome() {
  const [meny, setMeny] = useState(false);
  const inn = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const liten = height - inn.top - inn.bottom < 630 || width < 360;
  const loggInn = (metode?: string) => router.push({ pathname: '/login', params: { skjold: '1', metode } });

  return (
    <View style={s.side}>
      <StatusBar style="light" />
      <FjordBakgrunn />
      <View style={[s.topp, { marginTop: inn.top + 8 }]}>
        <View style={s.merke} accessible accessibilityLabel="Skjold">
          <SkjoldMerke size={22} color="#101114" midt={R.gull} />
          <RT vekt="bold" size={16} style={{ letterSpacing: 2 }}>SKJOLD</RT>
        </View>
        <Toppknapp ikon={meny ? 'lukk' : 'meny'} etikett={meny ? 'Lukk meny' : 'Meny'} onPress={() => setMeny(!meny)} />
      </View>
      <ScrollView key={meny ? 'valg' : 'start'} contentContainerStyle={[s.rull, { paddingBottom: inn.bottom + (liten ? 8 : 20) }]}
        alwaysBounceVertical={false} contentInsetAdjustmentBehavior="never">
        <View style={s.panel}>
          {meny ? (
            <View style={{ gap: 12 }}>
              <RT vekt="bold" size={30}>Innlogging</RT>
              <RT color="#d3dddf" style={{ lineHeight: 22, marginBottom: 8 }}>Koble til din egen Drive-server, eller logg inn med Skjold.</RT>
              <RKnapp aksent={R.gull} variant="skjold" tittel="Logg inn med Skjold" onPress={() => loggInn()} />
              <RKnapp aksent={R.gull} variant="sekundaer" tittel="Kom i gang med egen server" onPress={() => router.push('/login')} />
              <Pressable accessibilityRole="button" onPress={() => loggInn('reset')} style={s.lenke}>
                <RT vekt="semibold" color={R.gull}>Glemt passordet?</RT>
              </Pressable>
            </View>
          ) : (
            <>
              <RT vekt="bold" size={liten ? 33 : 39} style={{ lineHeight: liten ? 38 : 44, letterSpacing: -1.65 }}>{'Velkommen til\nSkjold Drive'}</RT>
              <RT size={liten ? 14 : 15} color="#d9e2e4" style={{ marginTop: 14, marginBottom: liten ? 18 : 28, lineHeight: 22 }}>Én konto for alle Skjold-tjenestene.</RT>
              <RKnapp aksent={R.gull} variant="skjold" tittel="Logg inn med Skjold" onPress={() => loggInn()} />
              <FjordValg velg={loggInn} />
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  side: { flex: 1, backgroundColor: '#021316' },
  topp: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22 },
  merke: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rull: { flexGrow: 1, justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: 23, paddingTop: 12 },
  panel: { width: '100%', maxWidth: 440 },
  lenke: { alignItems: 'center', justifyContent: 'center', minHeight: 48 },
});
