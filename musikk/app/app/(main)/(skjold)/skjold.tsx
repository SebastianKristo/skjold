import { AndreSpillere } from '../../../src/skjold/AndreSpillere';
import { getItem, setItem } from '../../../src/storage';
import { festetRom, veksleFeste } from '../../../src/skjold/romvalg';
import { Romoversikt } from '../../../src/skjold/Romoversikt';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Glass } from '../../../src/components/Glass';
import { Screen } from '../../../src/components/Screen';
import { Icon } from '../../../src/components/Icon';
import { Button, Empty, IconButton, Loading, T } from '../../../src/components/ui';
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

  const rang = (r: EnhetRad) => r.id && festet?.includes(r.id) ? festet.indexOf(r.id) : Infinity;
  const rader = useMemo(() => [...(q.data ?? [])].sort((a, b) => rang(a) - rang(b)), [q.data, festet]);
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
        <AndreSpillere />
      </Screen>
    );
  }

  return (
    <Screen
      hideHeader
      onRefresh={() => { setTrakk(true); q.reload(); }}
      refreshing={trakk}
    >
      <View style={s.topp}>
        <T weight="extrabold" size={30} style={{ flex: 1, letterSpacing: -0.9 }}>Skjold</T>
        <Glass interactive radius={22} style={{ width: 44, height: 44 }}>
          <IconButton icon="plus" size={30} label="Legg til Skjold-enhet" onPress={leggTil} />
        </Glass>
      </View>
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
            Telefonen må være på samme nett som enhetene. Trykk på pluss øverst for å sette opp en ny enhet.
          </T>
        </Empty>
      ) : null}
      {rader.length > 0 && <Romoversikt rader={rader} festet={festet} fest={fest} oppdater={q.reload} />}
      <AndreSpillere oppdatert={q.data} />
    </Screen>
  );
}

const s = StyleSheet.create({
  topp: { width: '92%', maxWidth: 720, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', marginTop: 6, marginBottom: 12 },
  forklaring: { margin: 16, padding: 18, gap: 12, borderRadius: radius.lg, backgroundColor: colors.surface2 },
});
