import { DomeneKnapp } from '../src/Installasjon';
import { DemoMeny } from '../src/DemoMeny';
import { fjordLayout } from '../src/oppsett/fjordLayout';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FjordBakgrunn, FjordPanel, FjordValg } from '../src/components/Fjord';
import { Pressable } from '../src/components/Trykk';
import { R, RKnapp, RT, SkjoldMerke, Toppknapp } from '../src/oppsett/radar';

export default function Welcome() {
  const [meny, setMeny] = useState(false);
  const inn = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const { brett, delt, kant, mellom, kolonne, polstring } = fjordLayout(width, height, fontScale, Platform.OS === 'ios' && Platform.isPad);
  const tittel = meny ? 33 : delt ? Math.min(53, Math.floor(kolonne / (7.5 * fontScale))) : brett ? 48 : 39;
  const liten = height - inn.top - inn.bottom < 630 || width < 360;
  const loggInn = (metode?: string) => router.push({ pathname: '/login', params: { skjold: '1', metode } });

  return (
    <View style={s.side}>
      <StatusBar style="light" />
      <FjordBakgrunn delt={delt} />
      <View style={[s.topp, { marginTop: inn.top + (brett ? 16 : 8), paddingHorizontal: kant }]}>
        <View style={s.merke} accessible accessibilityLabel="Skjold">
          <SkjoldMerke size={brett ? 26 : 22} color="#101114" midt={R.gull} />
          <RT vekt="bold" size={brett ? 18 : 16} style={{ letterSpacing: 2 }}>SKJOLD</RT>
        </View>
        <Toppknapp ikon={meny ? 'lukk' : 'meny'} etikett={meny ? 'Lukk meny' : 'Meny'} onPress={() => setMeny(!meny)} />
      </View>
      <ScrollView key={meny ? 'valg' : 'start'} contentContainerStyle={[s.rull, {
        paddingHorizontal: kant, paddingBottom: inn.bottom + (brett ? Math.min(90, height * 0.08) : liten ? 8 : 20),
        alignItems: brett && !delt && !polstring ? 'flex-start' : 'center',
        justifyContent: polstring && delt ? 'center' : 'flex-end',
      }]} alwaysBounceVertical={false} contentInsetAdjustmentBehavior="never">
        <View style={delt ? { flexDirection: 'row', width: '100%', maxWidth: 1200, gap: mellom,
          justifyContent: 'space-between', alignItems: 'center' } : [s.panel, brett && { maxWidth: 490 }]}>
          <View style={delt && { width: kolonne }}>
            <RT vekt="bold" size={liten && !brett ? 33 : tittel} style={{
              lineHeight: liten && !brett ? 38 : Math.ceil(tittel * 1.13), letterSpacing: -1.65,
            }}>{meny ? 'Innlogging' : 'Velkommen til\nSkjold Drive'}</RT>
            <RT size={brett ? 17 : liten ? 14 : 15} color="#d9e2e4" style={{ marginTop: 14,
              marginBottom: delt ? 0 : liten ? 18 : 28, lineHeight: brett ? 26 : 22 }}>
              {meny ? 'Koble til din egen Drive-server, eller logg inn med Skjold.' : 'Én konto for alle Skjold-tjenestene.'}
            </RT>
          </View>
          <View style={delt && { width: kolonne }}>
            <FjordPanel polstring={polstring}>
              <View style={meny && { gap: 12 }}>
                <RKnapp aksent={R.gull} variant="skjold" tittel="Logg inn med Skjold" onPress={() => loggInn()} />
                {meny ? <>
                  <><DemoMeny direkte /><DomeneKnapp /></>
                  <RKnapp aksent={R.gull} variant="sekundaer" tittel="Kom i gang med egen server" onPress={() => router.push('/login')} />
                  <Pressable accessibilityRole="button" onPress={() => loggInn('reset')} style={s.lenke}>
                    <RT vekt="semibold" color={R.gull}>Glemt passordet?</RT>
                  </Pressable>
                </> : <FjordValg velg={loggInn} />}
              </View>
            </FjordPanel>
          </View>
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
