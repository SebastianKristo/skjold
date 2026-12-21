import { FlatList, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { router } from 'expo-router';
import { select, setViewerList, useSelection } from '../store';
import { dayKey, monthHeading } from '../format';
import type { Asset } from '../types';
import { useBottomInset } from './layout';
import { AssetImage } from './Thumb';
import { LinearGradientFallback } from './Gradient';
import { Pressable } from './Trykk';
import { Icon } from './Icon';
import { Button, T } from './ui';

export function TomtArkiv() {
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 68, gap: 12 }}>
    <Svg width={200} height={154} viewBox="0 0 210 160">
      <Path fill="#55322c" d="M33 69Q4 21 68 29Q92 -15 128 22Q202 5 175 70Q218 112 161 123Q104 186 57 127Q-6 119 33 69" />
      <Rect x={58} y={31} width={80} height={75} rx={12} fill="#b8baf9" transform="rotate(-13 95 65)" />
      <Circle cx={73} cy={54} r={9} fill="#fff1cd" />
      <Path d="M65 84L92 58L110 72L119 60L138 84" fill="#595793" />
      <Rect x={52} y={85} width={108} height={51} rx={13} fill="#ffb49f" />
      <Rect x={44} y={78} width={124} height={17} rx={6} fill="#ffdbcf" />
      <Rect x={92} y={105} width={28} height={7} rx={4} fill="#713829" />
    </Svg>
    <T weight="bold" size={23}>Arkivet er tomt</T>
    <T size={13} style={{ textAlign: 'center' }}>Bilder du arkiverer, skjules fra tidslinjen.{'\n'}Du finner dem igjen her.</T>
    <Button icon="plus" title="Velg bilder" onPress={() => { router.navigate('/'); select.start(); }} />
  </View>;
}

export function FoldFavoritter({ bilder }: { bilder: Asset[] }) {
  const sel = useSelection();
  const bunn = useBottomInset();
  return <FlatList data={bilder} numColumns={2} keyExtractor={a => a.id} extraData={sel}
    contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: bunn + 100, paddingTop: sel.active ? 12 : 0 }}
    renderItem={({ item }) => {
      const dato = monthHeading(dayKey(item.takenAt).slice(0, 7));
      const valgt = sel.ids.has(item.id);
      return <View style={{ width: '50%', padding: 5 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={dato} accessibilityState={{ selected: valgt }}
          onLongPress={() => sel.active ? select.toggle(item.id) : select.start(item.id)}
          onPress={() => {
            if (sel.active) return select.toggle(item.id);
            setViewerList(bilder);
            router.push(('/bilde/' + encodeURIComponent(item.id)) as never);
          }} style={{ aspectRatio: 1.3, borderRadius: 20, overflow: 'hidden', borderWidth: valgt ? 4 : 0, borderColor: '#b9cdff' }}>
          <AssetImage id={item.id} kind="preview" thumbhash={item.thumbhash} />
          <LinearGradientFallback style={{ position: 'absolute', inset: 0, top: '60%' }} />
          <View style={{ position: 'absolute', left: 14, right: 14, bottom: 12, flexDirection: 'row', alignItems: 'center' }}>
            <T size={13} color="#fff" weight="semibold" style={{ flex: 1 }}>{dato}</T>
            <Icon name={valgt ? 'check' : 'heart'} size={22} color={valgt ? '#b9cdff' : '#ffb49f'} fill={valgt ? undefined : '#ffb49f'} />
          </View>
        </Pressable>
      </View>;
    }} />;
}
