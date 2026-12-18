import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Screen } from '../../../src/components/Screen';
import { Icon } from '../../../src/components/Icon';
import { Button, Chip, Empty, IconButton, Loading, Row, T } from '../../../src/components/ui';
import { api } from '../../../src/api';
import { useQuery } from '../../../src/hooks';
import { toast } from '../../../src/toast';
import { success, warn } from '../../../src/haptics';
import { produktNavn } from '../../../src/cast/lanLogikk';
import { colors, fonts, radius } from '../../../src/theme';
import { LAN_SOK, enhet, enhetsliste, lyrionKommandoer, synkGrupper, useHuskedeEndret, type EnhetRad } from '../../../src/skjold/enheter';
import { forlatGruppe, spillerNa, synkKommandoer, type Gruppe } from '../../../src/skjold/logikk';
import { Merkelapp, Seksjon, StatusPrikk, produktIkon } from '../../../src/skjold/ui';

// Skjold-fanen: Skjold-enhetene på nettet (og de appen husker), med status, og rommene som spiller sammen.
// Erstatter etter hvert den egne Skjold-appen. Enhetene styres direkte på port 8765, som i Skjold-appen.

export default function SkjoldFane() {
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

  const rader = q.data ?? [];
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
      {rader.length ? (
        <View style={{ marginTop: 8 }}>
          <View style={{ paddingHorizontal: 20, paddingBottom: 8 }}><Merkelapp>Enheter</Merkelapp></View>
          {rader.map((r) => <EnhetKort key={r.vert} r={r} onEndret={q.reload} />)}
        </View>
      ) : null}
      {rader.length > 1 ? <Grupper rader={rader} /> : null}
      {rader.length ? (
        <View style={{ margin: 16, marginTop: 24 }}>
          <Button title="Legg til Skjold-enhet" icon="plus" variant="secondary" onPress={leggTil} />
        </View>
      ) : null}
    </Screen>
  );
}

function EnhetKort({ r, onEndret }: { r: EnhetRad; onEndret: () => void }) {
  const st = r.status;
  const apne = () => router.push(`/skjold-enhet?vert=${encodeURIComponent(r.vert)}` as never);
  const spillPause = () => void enhet.send(r.vert, '/api/transport', { action: 'playpause' }).then(onEndret).catch((e) => toast((e as Error).message));
  const under = st ? spillerNa(st) : r.funnet ? 'Svarer ikke' : 'Ikke på dette nettet';
  return (
    <Row onPress={apne} style={s.enhet} accessibilityLabel={`${r.navn}, ${under}`}>
      <View style={s.ikon}>
        {st?.omslag ? <Image source={{ uri: st.omslag }} style={s.omslag} /> : <Icon name={produktIkon(r.produkt)} size={22} color={st ? colors.gold : colors.textFaint} />}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <StatusPrikk pa={Boolean(st)} />
          <T size={16} weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{r.navn}</T>
        </View>
        <T size={13} color={colors.textDim} numberOfLines={1}>{under}</T>
        <T size={11} numberOfLines={1} style={{ fontFamily: fonts.mono, color: colors.textFaint }}>
          {produktNavn(r.produkt)}{st ? ` · volum ${st.volum}` : ''}
        </T>
      </View>
      {st?.pa ? <IconButton icon={st.spiller ? 'pause' : 'play'} label={st.spiller ? 'Pause' : 'Spill'} onPress={spillPause} /> : null}
      <Icon name="chevronRight" size={18} color={colors.textFaint} />
    </Row>
  );
}

/** Rommene som spiller sammen (synk i Lyrion), som Rom-fanen i Skjold-appen. */
function Grupper({ rader }: { rader: EnhetRad[] }) {
  // Enheter som er Lyrion-spillere, per Lyrion-server.
  const perServer = useMemo(() => {
    const m = new Map<string, EnhetRad[]>();
    for (const r of rader) {
      const st = r.status;
      if (!st?.lyrionServer || !st.lyrionSpiller) continue;
      m.set(st.lyrionServer, [...(m.get(st.lyrionServer) ?? []), r]);
    }
    return [...m.entries()].filter(([, l]) => l.length > 1);
  }, [rader]);
  if (!perServer.length) return null;
  return <>{perServer.map(([server, liste]) => <GrupperPaServer key={server} server={server} liste={liste} />)}</>;
}

function GrupperPaServer({ server, liste }: { server: string; liste: EnhetRad[] }) {
  const g = useQuery(() => synkGrupper(server), [server]);
  const [valgt, setValgt] = useState<string[]>([]);
  const [opptatt, setOpptatt] = useState(false);
  useEffect(() => { setValgt([]); }, [server]);
  const navn = (id: string) => liste.find((r) => r.status?.lyrionSpiller === id)?.navn ?? id;
  const grupper: Gruppe[] = g.data ?? [];

  const kjor = async (cmds: [string, string[]][], ok: string) => {
    setOpptatt(true);
    try {
      await lyrionKommandoer(server, cmds);
      success();
      toast(ok);
      setValgt([]);
    } catch {
      warn();
      toast('Fikk ikke kontakt med Lyrion.');
    } finally {
      setOpptatt(false);
      g.reload();
    }
  };
  const veksle = (id: string) => setValgt((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]));

  return (
    <Seksjon tittel="Rom som spiller sammen">
      {g.error ? <T size={13} color={colors.textDim}>Fikk ikke kontakt med Lyrion.</T> : null}
      {grupper.length ? grupper.map((gr) => (
        <View key={gr.medlemmer.join(',')} style={s.gruppe}>
          <View style={{ flex: 1 }}>
            <T size={15} weight="semibold">{gr.medlemmer.map(navn).join(' + ')}</T>
            <T size={12} color={colors.textDim}>Spiller det samme, i takt</T>
          </View>
          <Button title="Del opp" variant="ghost" disabled={opptatt} onPress={() => void kjor(gr.medlemmer.map(forlatGruppe), 'Rommene spiller hver for seg')} />
        </View>
      )) : !g.loading ? <T size={13} color={colors.textDim}>Ingen rom spiller sammen nå.</T> : null}
      <T size={13} color={colors.textDim}>Velg rom som skal spille sammen. Det første du velger, bestemmer musikken.</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {liste.map((r) => {
          const id = r.status!.lyrionSpiller;
          const nr = valgt.indexOf(id);
          return <Chip key={id} label={nr >= 0 ? `${nr + 1}. ${r.navn}` : r.navn} active={nr >= 0} onPress={() => veksle(id)} />;
        })}
      </View>
      <Button
        title="Spill sammen"
        icon="speaker"
        disabled={valgt.length < 2 || opptatt}
        loading={opptatt}
        onPress={() => void kjor(synkKommandoer(grupper, valgt), 'Rommene spiller sammen')}
      />
    </Seksjon>
  );
}

const s = StyleSheet.create({
  forklaring: { margin: 16, padding: 18, gap: 12, borderRadius: radius.lg, backgroundColor: colors.surface2 },
  enhet: { marginHorizontal: 8, borderRadius: radius.md, paddingVertical: 10 },
  ikon: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.surface3, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  omslag: { width: 48, height: 48 },
  gruppe: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
