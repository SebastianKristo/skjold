import { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { bucketLabel, plural } from '../format';
import { kartbilde, kartRader } from '../kartSteder';
import { useFarger } from '../Palett';
import type { Asset, Marker } from '../types';
import { FastScroller } from './FastScroller';
import { Thumb } from './Thumb';
import { IconButton, T } from './ui';

const maaned = (key: string) => key ? bucketLabel(key) : 'Uten dato';

export function KartpanelWeb({ bilder, bredde, gruppe, lukk, vis }: {
  bilder: Marker[]; bredde: number; gruppe: boolean; lukk: () => void;
  vis: (bilde: Asset, utvalg: Marker[]) => void;
}) {
  const tema = useFarger();
  const liste = useRef<HTMLDivElement>(null);
  const [h, settH] = useState(0);
  const [y, settY] = useState(0);
  const side = Math.max(1, Math.floor((bredde - 76) / 3));
  const { rader, merker, total, sortert } = useMemo(() => {
    const data = kartRader(bilder, side);
    return { ...data, sortert: data.rader.flatMap(rad => rad.bilder) };
  }, [bilder, side]);
  const marks = useMemo(() => merker.map(m => ({
    ...m, label: maaned(m.key), year: m.key.slice(0, 4) || '–',
  })), [merker]);
  // Fast rullehøyde hindrer at nettleseren flytter oss tilbake ved store årshopp.
  // Finn første synlige rad og tegn litt ekstra på begge sider av utsnittet.
  let fra = 0, til = rader.length;
  while (fra < til) {
    const midt = Math.floor((fra + til) / 2);
    if (rader[midt].y + rader[midt].hoyde <= y) fra = midt + 1;
    else til = midt;
  }
  const utsnitt = rader.slice(Math.max(0, fra - 3), fra + Math.ceil(h / side) + 4);
  return <View style={{ flex: 1, backgroundColor: tema.bg }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8,
      height: 62, borderBottomWidth: 1, borderColor: tema.line }}>
      <T weight="bold" size={18} color={tema.text} style={{ flex: 1 }}>{gruppe ? 'På dette stedet' : 'I området'}</T>
      <View style={{ backgroundColor: tema.card, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 18 }}>
        <T size={12} weight="semibold" color={tema.text}>{plural(bilder.length, 'bilde', 'bilder')}</T>
      </View>
      <IconButton icon="close" label="Lukk" color={tema.text} onPress={lukk} />
    </View>
    <View style={{ flex: 1 }} onLayout={e => settH(e.nativeEvent.layout.height)}>
      <div ref={liste} style={{ position: 'absolute', inset: 0, overflowY: 'auto', scrollbarWidth: 'none',
        overflowAnchor: 'none', overscrollBehavior: 'contain' }} onScroll={e => settY(e.currentTarget.scrollTop)}>
        {!total && <T color={tema.dim} style={{ textAlign: 'center', marginTop: 28 }}>Ingen bilder i dette området</T>}
        <div style={{ height: total, position: 'relative' }}>
        {utsnitt.map(item => <View key={item.bilder[0].id} style={{ position: 'absolute', top: item.y,
          left: 12, width: side * 3, height: item.hoyde }}>
          {item.maaned !== undefined && <View style={{ height: 44, paddingHorizontal: 3, flexDirection: 'row',
            alignItems: 'center', justifyContent: 'space-between' }}>
            <T weight="semibold" color={tema.text}>{maaned(item.maaned)}</T>
            <T size={12} color={tema.dim}>{item.antall}</T>
          </View>}
          <View style={{ flexDirection: 'row' }}>
            {item.bilder.map(m => <Thumb key={m.id} asset={kartbilde(m)} size={side} gap={4} onPress={a => vis(a, sortert)} />)}
          </View>
        </View>)}
        </div>
      </div>
      {h >= 116 && total > h && <FastScroller rail marks={marks} viewportHeight={h} contentHeight={total}
        topInset={0} bottomInset={0} scrollY={y} onSeek={offset => liste.current?.scrollTo({ top: offset })} />}
    </View>
  </View>;
}
