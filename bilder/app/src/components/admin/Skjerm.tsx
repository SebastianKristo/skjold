import { Skykopi } from './Skykopi';
import { useState, type ReactNode } from 'react';
import { ScrollView, View, type LayoutChangeEvent } from 'react-native';
import { router } from 'expo-router';
import { api } from '../../api';
import { hentOversikt } from '../../admin';
import { useApiVersion, useInterval, useQuery } from '../../hooks';
import { Empty, Header } from '../ui';
import { useBottomInset } from '../layout';
import { Brukere } from './Brukere';
import { Jobber } from './Jobber';
import { Lagring } from './Lagring';
import { Oversikt } from './Oversikt';
import { Tilkoblinger } from './Tilkoblinger';

/** Fra denne bredden på innholdet får Administrasjon to kolonner (som i Skjold Drive). */
const TO_KOLONNER = 980;

/** Ramme for alle sidene i Administrasjon: bare for administratorer, topptekst, rulling og bredden på innholdet. */
export function AdminSide({ tittel, kicker, maxWidth = 1240, children, hoyre }: { hoyre?: ReactNode; tittel: string; kicker?: string; maxWidth?: number; children: (w: number) => ReactNode }) {
  useApiVersion();
  const bottom = useBottomInset();
  const [w, setW] = useState(0);
  if (!api.isAdmin) {
    return <View style={{ flex: 1 }}><Header back title={tittel} /><Empty icon="lock" title="Bare for administratorer" /></View>;
  }
  return (
    <View style={{ flex: 1 }}>
      <Header back title={tittel} kicker={kicker} right={hoyre} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: bottom + 32 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth, paddingHorizontal: 16 }} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width - 32)}>
          {w > 0 ? children(w) : null}
        </View>
      </ScrollView>
    </View>
  );
}

/**
 * Administrasjon (samme oppsett som i Skjold Drive): fire statusfliser øverst, så Brukere og Jobber til venstre og
 * Tilkoblinger og Lagring til høyre på brede skjermer. På telefon står alt i én kolonne.
 */
export function AdminSkjerm() {
  const o = useQuery(() => hentOversikt(), []);
  useInterval(() => o.reload(), 10_000);

  return (
    <AdminSide tittel="Administrasjon" kicker={o.data?.version ? `Skjold Bilder ${o.data.version}` : undefined}>
      {(w) => {
        const to = w >= TO_KOLONNER;
        const venstre = to ? (w - 16) * 0.58 : w;
        const hoyre = to ? (w - 16) * 0.42 : w;
        // Flisene åpner sin egen side (der står det samme, uten resten rundt).
        const ga = (hvor: 'jobber' | 'cloud' | 'ml' | 'lagring') => {
          if (hvor === 'jobber') router.push('/admin/jobber' as never);
          else if (hvor === 'cloud' || hvor === 'ml') router.push(`/admin/cloud?apne=${hvor}` as never);
        };
        const brukere = <Brukere bred={venstre >= 620} onEndret={o.reload} />;
        const jobber = <Jobber bred={venstre >= 640} />;
        const tilkoblinger = <Tilkoblinger data={o.data} onEndret={o.reload} />;
        const lagring = <><Lagring data={o.data} onEndret={o.reload} /><Skykopi /></>;
        return (
          <View style={{ gap: 16 }}>
            <Oversikt data={o.data} ga={ga} smal={w < 600} />
            {to ? (
              <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
                <View style={{ width: venstre, gap: 16 }}>{brukere}{jobber}</View>
                <View style={{ width: hoyre, gap: 16 }}>{tilkoblinger}{lagring}</View>
              </View>
            ) : (
              <View style={{ gap: 16 }}>
                {brukere}
                {tilkoblinger}
                {jobber}
                {lagring}
              </View>
            )}
          </View>
        );
      }}
    </AdminSide>
  );
}
