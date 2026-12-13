import { useState } from 'react';
import { Skjelett, TonInn } from '../../src/bevegelse';
import { RefreshControl, View } from 'react-native';
import { Pressable } from '../../src/components/Trykk';
import { router } from 'expo-router';
import { FilRad, Kort, Side } from '../../src/komponenter';
import { mappe, åpne } from '../../src/kontor';
import { useHent, når } from '../../src/hooks';
import { visSti } from '../../src/logikk/innkommende';
import { Feil, GlassKnapp, Ikon, Laster, T } from '../../src/ui';
import { colors } from '../../src/theme';
import { HOVEDSLAG, VARIANT } from '../../src/variant';
import { hvaTekst } from '../../src/logikk/variant';

/** Drive: mappene dine og filene appen åpner (bilder, video og annet vises ikke her). */
export default function Drive() {
  const [sti, setSti] = useState('/');
  const l = useHent(() => mappe(sti), [sti]);
  const [feil, setFeil] = useState('');
  const opp = () => setSti(sti.slice(0, sti.lastIndexOf('/')) || '/');
  const navn = sti === '/' ? 'Min Drive' : sti.slice(sti.lastIndexOf('/') + 1);
  return (
    <Side
      tittel={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 }}>
          {sti !== '/' ? (
            <Pressable onPress={opp} accessibilityRole="button" accessibilityLabel="Opp en mappe" hitSlop={8}><Ikon navn="tilbake" size={22} /></Pressable>
          ) : null}
          <T size={24} weight="bold" numberOfLines={1} style={{ flexShrink: 1, letterSpacing: -0.6 }}>{navn}</T>
        </View>
      }
      høyre={<GlassKnapp ikon="pluss" etikett="Nytt i denne mappa" onPress={() => router.push({ pathname: '/ny', params: { slag: HOVEDSLAG, mappe: sti } })} />}
      oppdater={<RefreshControl refreshing={false} onRefresh={() => void l.last()} tintColor={colors.accent} />}>
      <T size={12.5} mono color={colors.dim} style={{ marginTop: 4, marginBottom: 14 }}>{visSti(sti)}</T>
      <Feil tekst={feil || l.feil} />
      {l.laster && !l.data ? <Skjelett /> : (
        <Kort>
          {(l.data ?? []).map((e, i, a) => (
            <TonInn key={e.id} i={i}><FilRad navn={e.name} mappe={e.type === 'folder'} under={e.type === 'folder' ? undefined : når(e.mtime)} sist={i === a.length - 1}
              onPress={() => (e.type === 'folder' ? setSti(e.path) : (setFeil(''), void åpne(e).catch((x: Error) => setFeil(x.message))))} /></TonInn>
          ))}
          {l.data && !l.data.length ? <T size={14} color={colors.dim} style={{ padding: 16 }}>Ingen {hvaTekst(VARIANT).replace(' og ', ' eller ')} her.</T> : null}
        </Kort>
      )}
    </Side>
  );
}
