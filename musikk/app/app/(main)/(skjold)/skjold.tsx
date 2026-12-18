import { getItem, setItem } from '../../../src/storage';
import { festetRom, veksleFeste } from '../../../src/skjold/romvalg';
import { Romoversikt } from '../../../src/skjold/Romoversikt';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Screen } from '../../../src/components/Screen';
import { Icon } from '../../../src/components/Icon';
import { Button, Empty, Loading, T } from '../../../src/components/ui';
import { api } from '../../../src/api';
import { useQuery } from '../../../src/hooks';
import { toast } from '../../../src/toast';
import { colors, radius } from '../../../src/theme';
import { LAN_SOK, enhetsliste, useHuskedeEndret, type EnhetRad } from '../../../src/skjold/enheter';

// Skjold-fanen: Skjold-enhetene på nettet (og de appen husker), med status, og rommene som spiller sammen.
// Erstatter etter hvert den egne Skjold-appen. Enhetene styres direkte på port 8765, som i Skjold-appen.

const FESTET = 'skjold.festedeRom';

export default function SkjoldFane() {
  const [festet, settFestet] = useState<string[] | null>(null);
  const [lagrer, settLagrer] = useState(false);
  useEffect(() => {
    void getItem(FESTET).then(raw => settFestet(festetRom(raw))).catch(() => toast('Kunne ikke hente festede rom.'));
  }, []);
  const fest = async (id: string) => {
    if (!festet || lagrer) return;
    settLagrer(true);
    try {
      const neste = veksleFeste(festet, id);
      await setItem(FESTET, JSON.stringify(neste));
      settFestet(neste);
    } catch { toast('Kunne ikke lagre festede rom.'); }
    finally { settLagrer(false); }
  };
  const endret = useHuskedeEndret();
  const q = useQuery(() => enhetsliste(), [endret], LAN_SOK);
  // Hent status på nytt når fanen vises, og hvert 10. sekund mens den er åpen.
  useFocusEffect(useCallback(() => {
    if (!LAN_SOK) return;
    const id = setInterval(q.reload, 10_000);
    return () => clearInterval(id);
  }, [q.reload]));

  // Spinneren bare når du drar ned selv, ikke ved den automatiske oppdateringen.
  const [trakk, setTrakk] = useState(false);
  useEffect(() => { if (!q.loading) setTrakk(false); }, [q.loading]);
  const leggTil = () => router.push('/skjold-ny' as never);

  if (!LAN_SOK) {
    return (
      <Screen title="Skjold">
        <View style={s.forklaring}>
          <Icon name="speaker" size={28} color={colors.gold} />
          <T size={18} weight="semibold">Skjold-enhetene styres fra appen</T>
          <T size={14} color={colors.textDim} style={{ lineHeight: 21 }}>
            En nettleser kan ikke lete etter enheter på hjemmenettet, og den får ikke snakke med dem direkte. Bruk Skjold Musikk på
            iPhone, iPad, Android eller Mac for å se og styre Skjold-enhetene dine.
          </T>
          <T size={14} color={colors.textDim} style={{ lineHeight: 21 }}>
            Hver enhet har også sin egen nettside. Bruk enhetens adresse med port 8765 på hjemmenettet.
          </T>
        </View>
      </Screen>
    );
  }

  const rang = (r: EnhetRad) => r.id && festet?.includes(r.id) ? festet.indexOf(r.id) : Infinity;
  const rader = useMemo(() => [...(q.data ?? [])].sort((a, b) => rang(a) - rang(b)), [q.data, festet]);
  return (
    <Screen
      title="Skjold"
      onRefresh={() => { setTrakk(true); q.reload(); }}
      refreshing={trakk}
      items={[{ label: 'Legg til Skjold-enhet', icon: 'plus', sf: 'plus', onPress: leggTil }]}
    >
      {!api.loggedIn ? (
        <View style={{ marginHorizontal: 20, marginVertical: 12, gap: 10 }}>
          <T size={14} color={colors.textDim}>Lokal styring på dette nettet. Logg inn for å åpne musikkbiblioteket.</T>
          <Button title="Til innlogging" variant="secondary" onPress={() => router.dismissTo('/login')} />
        </View>
      ) : null}
      {q.loading && !q.data ? <Loading /> : null}
      {q.data && !rader.length ? (
        <Empty title="Fant ingen Skjold-enheter">
          <T size={14} color={colors.textDim} style={{ textAlign: 'center', lineHeight: 21 }}>
            Telefonen må være på samme nett som enhetene. Har du en ny enhet, sett den opp her.
          </T>
          <Button title="Legg til Skjold-enhet" icon="plus" onPress={leggTil} style={{ marginTop: 16 }} />
        </Empty>
      ) : null}
      {rader.length > 0 && <Romoversikt rader={rader} festet={festet} fest={fest} oppdater={q.reload} />}
      {rader.length ? (
        <View style={{ margin: 16, marginTop: 24 }}>
          <Button title="Legg til Skjold-enhet" icon="plus" variant="secondary" onPress={leggTil} />
        </View>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  forklaring: { margin: 16, padding: 18, gap: 12, borderRadius: radius.lg, backgroundColor: colors.surface2 },
});
