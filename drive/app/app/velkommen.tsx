import { FjordValg } from '../src/components/Fjord';
import { View } from 'react-native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { R, RIkon, RKnapp, RT, RadarSkjerm, type RIkonNavn } from '../src/oppsett/radar';

const AKSENT = '#e0705a';

const POINTS: [RIkonNavn, string][] = [['server', 'Filene dine, på din egen server'], ['lock', 'Del med en lenke, ingen andre ser filene'], ['home', 'Raskt hjemme, og like trygt ute']];

/** Velkomstskjermen før innlogging, i radar-stilen: Skjold-merket i pulserende sirkler, så «Kom i gang». */
export default function Welcome() {
  return (
    <>
      <StatusBar style="light" />
      <RadarSkjerm aksent={AKSENT} stor>
        <View style={{ gap: 20 }}>
          <View>
            <RT vekt="extrabold" size={38} style={{ letterSpacing: -1.4, lineHeight: 43 }}>{'Velkommen til\nSkjold Drive'}</RT>
            <RT size={16} color={R.dempet} style={{ marginTop: 10, lineHeight: 23 }}>Last opp fra telefonen, del med en lenke og ha det viktigste med deg.</RT>
          </View>
          <View style={{ gap: 10 }}>
            {POINTS.map(([ic, t]) => (
              <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: 'rgba(224,112,90,0.16)', alignItems: 'center', justifyContent: 'center' }}><RIkon navn={ic} size={17} color={AKSENT} /></View>
                <RT size={14.5} style={{ flex: 1 }}>{t}</RT>
              </View>
            ))}
          </View>
          <View style={{ gap: 12, marginTop: 4 }}>
            <RKnapp aksent={AKSENT} tittel="Kom i gang" onPress={() => router.push('/login')} />
            <RKnapp aksent={AKSENT} variant="skjold" tittel="Logg inn med Skjold" onPress={() => router.push({ pathname: '/login', params: { skjold: '1' } })} />
              <FjordValg velg={metode => router.push({ pathname: '/login', params: { skjold: '1', metode } })} />
          </View>
          <RT size={12} color={R.svak} style={{ textAlign: 'center' }}>Skjold Drive · selvhostet · MIT-lisens</RT>
        </View>
      </RadarSkjerm>
    </>
  );
}
