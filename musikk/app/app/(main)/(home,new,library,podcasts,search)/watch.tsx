import { lagStil, useFarger } from '../../../src/tema';
import { StyleSheet, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { Screen } from '../../../src/components/Screen';
import { Icon } from '../../../src/components/Icon';
import { Cover, T } from '../../../src/components/ui';
import { pickPlaylist } from '../../../src/pickPlaylist';
import { addToWatch, removeFromWatch, syncWatch, useWatchItems, useWatchStatus } from '../../../src/watch';
import { tap } from '../../../src/haptics';

// Innstillinger → Apple Watch: hva som ligger på klokka (for lytting uten iPhonen).

export default function WatchScreen() {
  const s = useStil();
  const colors = useFarger();
  const items = useWatchItems();
  const st = useWatchStatus();
  const busy = (st.downloading ?? 0) + (st.transferring ?? 0);

  let status: string;
  if (!st.supported) status = 'Denne enheten kan ikke kobles til en Apple Watch.';
  else if (!st.paired) status = 'Ingen Apple Watch er paret med denne iPhonen.';
  else if (!st.installed) status = 'Skjold er ikke installert på klokka ennå. Åpne Watch-appen på iPhonen → Tilgjengelige apper → Skjold → Installer.';
  else status = `${st.onWatch ?? 0} sanger på klokka${busy ? ` · ${busy} overføres` : ''}`;

  return (
    <Screen title="Apple Watch" back onRefresh={() => void syncWatch()}>
      <View style={s.card}>
        <View style={s.watchIcon}><Icon name="phone" size={22} color={colors.bgDeep} /></View>
        <View style={{ flex: 1 }}>
          <T weight="bold" size={16}>{st.installed ? 'Klar for lytting uten iPhone' : 'Apple Watch'}</T>
          <T size={13} color={colors.textDim} style={{ marginTop: 2, lineHeight: 18 }}>{status}</T>
        </View>
      </View>
      <T size={13} color={colors.textDim} style={s.help}>
        Spillelister og album du legger til her, kopieres over til klokka. Der kan du spille dem med Bluetooth-hodetelefoner,
        også uten iPhonen i nærheten. Overføringen skjer i bakgrunnen og går raskest når klokka lader.
      </T>

      <T weight="extrabold" size={20} style={s.h}>På klokka</T>
      {items.length === 0 ? <T color={colors.textDim} style={{ paddingHorizontal: 20, paddingBottom: 8 }}>Ingenting ennå.</T> : null}
      {items.map((it) => (
        <View key={it.id} style={s.row}>
          <Cover coverId={it.coverId} seed={it.id} size={48} rounded={6} />
          <View style={{ flex: 1 }}>
            <T weight="bold" size={15} numberOfLines={1}>{it.name}</T>
            <T size={12} color={colors.textDim}>{it.kind === 'album' ? 'Album' : 'Spilleliste'}</T>
          </View>
          <Pressable onPress={() => { tap(); void removeFromWatch(it.id); }} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Fjern ${it.name} fra klokka`}>
            <Icon name="trash" size={20} color={colors.textDim} />
          </Pressable>
        </View>
      ))}
      <Pressable
        onPress={() => pickPlaylist({ title: 'Legg på Apple Watch', subtitle: 'Velg en spilleliste', onPick: (p) => void addToWatch({ kind: 'playlist', id: p.id, name: p.name, coverId: p.coverId }) })}
        style={({ pressed }) => [s.add, pressed && { opacity: 0.7 }]}
        accessibilityRole="button"
      >
        <Icon name="plus" size={18} />
        <T weight="bold">Legg til spilleliste</T>
      </Pressable>
      <T size={12} color={colors.textFaint} style={s.help}>Album legger du til fra albumsiden: ⋯ → Legg på Apple Watch.</T>
    </Screen>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, margin: 16, padding: 16, borderRadius: 16, backgroundColor: colors.surface2 },
  watchIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  help: { paddingHorizontal: 20, lineHeight: 18 },
  h: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 8 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', marginHorizontal: 20, marginVertical: 12, height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: `rgba(${colors.blekk},0.1)` },
}));
