import { useState } from 'react';
import { RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../../src/components/Trykk';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../src/api';
import { begynnTekst, Filer, StorKnapp, Søkefelt, Toppflate, useVisning, Verktøykapsel } from '../../src/hjem';
import { maler, ny, nylige, status, åpne } from '../../src/kontor';
import { useHent } from '../../src/hooks';
import { tomMal } from '../../src/logikk/maler';
import { Feil, Initialer, Laster, T } from '../../src/ui';
import { colors, WIDE } from '../../src/theme';
import { ETT_PROGRAM, HOVEDSLAG, VARIANT } from '../../src/variant';

/**
 * Nylige (startskjermen): toppflaten i programmets farge med navnet og to store knapper, «Velg en mal» og
 * «Begynn å skrive» (et tomt dokument rett inn i redigeringen). Under ligger arket med det du sist åpnet, som sider
 * eller som liste, med søk. Profilbildet øverst til venstre åpner kontoen.
 */
export default function Hjem() {
  const inn = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const k = useHent(status);
  const n = useHent(nylige);
  useHent(() => maler(HOVEDSLAG));
  const [visning, setVisning] = useVisning();
  const [søker, setSøker] = useState(false);
  const [søk, setSøk] = useState('');
  const [feil, setFeil] = useState('');
  const [lager, setLager] = useState(false);
  const prøv = (fn: () => Promise<unknown>) => { setFeil(''); fn().catch((e: Error) => setFeil(e.message)); };
  const navn = api.user?.name || api.user?.username || '';
  const bred = width >= WIDE;
  const side = bred ? 32 : 18;
  const filer = (n.data ?? []).filter((f) => !søk || f.name.toLowerCase().includes(søk.toLowerCase())).slice(0, 30);

  const begynn = async () => {
    if (lager) return;
    setLager(true);
    try { await ny(tomMal(HOVEDSLAG), '/'); void n.last(); } catch (e) { setFeil((e as Error).message); } finally { setLager(false); }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentInsetAdjustmentBehavior="never"
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => { void k.last(); void n.last(); }} tintColor="#fff" />}
      contentContainerStyle={{ paddingBottom: inn.bottom + 110 }}>
      <Toppflate høyde={inn.top + (bred ? 380 : 430)}>
        <View style={{ paddingTop: inn.top + 10, paddingHorizontal: side, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 48 }}>
            <Pressable onPress={() => router.push('/meg')} accessibilityRole="button" accessibilityLabel={`Konto${navn ? `: ${navn}` : ''}`}
              style={(p) => [{ borderRadius: 24, padding: 2, backgroundColor: 'rgba(255,255,255,0.35)' }, p.pressed && { opacity: 0.8 }]}>
              <Initialer navn={navn || '?'} size={40} />
            </Pressable>
            <T size={11.5} mono color="rgba(255,255,255,0.85)" style={{ letterSpacing: 3 }}>SKJOLD</T>
          </View>
          <T size={bred ? 64 : 58} weight="extrabold" color="#fff" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}
            style={{ marginTop: bred ? 54 : 70, letterSpacing: -2, textShadowColor: 'rgba(0,0,0,0.12)', textShadowRadius: 12 }}>
            {VARIANT.ord}
          </T>
          <T size={15} color="rgba(255,255,255,0.88)" style={{ marginTop: 2 }}>{navn ? `Hei, ${navn.split(' ')[0]}` : VARIANT.tittel}</T>
          <View style={{ gap: 14, marginTop: 30, marginBottom: 56 }}>
            <StorKnapp tittel="Velg en mal" ikon="mal" onPress={() => router.push({ pathname: '/ny', params: { slag: HOVEDSLAG } })} />
            <StorKnapp tittel={lager ? 'Lager …' : begynnTekst()} ikon="blyant" onPress={() => void begynn()} />
          </View>
        </View>
      </Toppflate>

      <View style={{ marginTop: -30, borderTopLeftRadius: 32, borderTopRightRadius: 32, backgroundColor: colors.bg, paddingTop: 22, minHeight: 420 }}>
        <View style={{ paddingHorizontal: side, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
          {k.data && !k.data.aktiv ? (
            <View style={{ marginBottom: 16, padding: 16, borderRadius: 18, backgroundColor: colors.accentSoft, gap: 6 }}>
              <T size={15} weight="semibold">Skjold Kontor er ikke satt opp på serveren</T>
              <T size={13.5} color={colors.dim}>Be den som har satt opp Skjold Drive om å koble til Skjold Kontor (Administrasjon → Skjold Kontor).</T>
            </View>
          ) : null}
          <Feil tekst={feil || k.feil || n.feil} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
            <T size={24} weight="bold" accessibilityRole="header" style={{ letterSpacing: -0.6 }}>Nylige</T>
            <Verktøykapsel knapper={[
              { ikon: visning === 'rutenett' ? 'liste' : 'rutenett', etikett: visning === 'rutenett' ? 'Vis som liste' : 'Vis som sider', onPress: () => setVisning(visning === 'rutenett' ? 'liste' : 'rutenett') },
              { ikon: 'søk', etikett: 'Søk', aktiv: søker, onPress: () => { setSøker(!søker); setSøk(''); } },
            ]} />
          </View>
          {søker ? <Søkefelt verdi={søk} onEndre={setSøk} /> : null}
          {n.laster && !n.data ? <View style={{ height: 160 }}><Laster /></View> : (
            <Filer filer={filer} visning={visning} dato={(f) => (f as { apnet_at?: number | null }).apnet_at ?? f.mtime}
              under={(f) => (f.owner ? `Delt av ${f.owner.name}` : f.path.split('/').slice(1, -1).join(' › ') || 'Min Drive')}
              onÅpne={(f) => prøv(() => åpne(f))}
              tom={søk ? `Ingen treff på «${søk}».` : ETT_PROGRAM ? `${VARIANT.ord === 'Dokument' ? 'Dokumentene' : VARIANT.ord === 'Regneark' ? 'Regnearkene' : 'Presentasjonene'} du åpner, kommer her.` : 'Dokumentene du åpner, kommer her.'} />
          )}
        </View>
      </View>
    </ScrollView>
  );
}
