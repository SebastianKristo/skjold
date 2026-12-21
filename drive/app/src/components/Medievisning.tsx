import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { api } from '../api';
import { isMine, removeMany, sendTo, toggleStar } from '../actions';
import { kindOf } from '../core/filetype';
import { formatBytes, formatDate } from '../core/format';
import { bildedato, egenMappe, filmstripe } from '../core/medievisning';
import { parentPath } from '../core/paths';
import type { Entry } from '../core/types';
import { useQuery } from '../hooks';
import { localUri } from '../offline';
import { åpneDelArk } from './DelArk';
import { showActions } from './EntrySheet';
import { Glass, hasLiquidGlass } from './Glass';
import { Icon, type IconName } from './Icon';
import { selected } from '../store';
import { Preview } from './Preview';
import { T } from './ui';

type Meta = {
  taken?: string; width?: number; height?: number; make?: string; model?: string; lens?: string;
  aperture?: number; shutter?: string; iso?: number; focalLength?: number; lat?: number; lon?: number;
};

function Knapp({ ikon, navn, trykk, aktiv = false }: {
  ikon: IconName; navn: string; trykk: () => void; aktiv?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={navn} onPress={trykk}
    style={({ pressed }) => [s.knapp, (pressed || aktiv) && s.valgt]}>
    <Icon name={ikon} size={22} color={aktiv ? '#f0c46a' : '#fff'} />
  </Pressable>;
}

function Kapsel({ children }: { children: ReactNode }) {
  return <Glass radius={26} style={[s.rad, !hasLiquidGlass && s.glass]}>
    <View style={s.rad}>{children}</View>
  </Glass>;
}

function Detalj({ ikon, navn, verdi }: { ikon: IconName; navn: string; verdi: string }) {
  return <View style={s.detalj}>
    <Icon name={ikon} size={20} color="#ddd" />
    <View style={{ flex: 1, gap: 5 }}>
      <T size={14} color="#f2f2ee">{navn}</T>
      <T mono size={12} color="#b6b6b1">{verdi}</T>
    </View>
  </View>;
}

function Info({ fil, meta, lukk }: { fil: Entry; meta?: Meta; lukk: () => void }) {
  const kamera = [meta?.make, meta?.model].filter(Boolean).join(' ');
  const opptak = [meta?.aperture && 'ƒ/' + meta.aperture, meta?.shutter && meta.shutter + ' s',
    meta?.focalLength && meta.focalLength + ' mm', meta?.iso && 'ISO ' + meta.iso].filter(Boolean).join(' · ');
  return <ScrollView style={s.info} contentContainerStyle={{ padding: 18, gap: 20 }}>
    <View style={s.mellom}>
      <T weight="semibold" size={18} color="#fff">Info</T>
      <Knapp ikon="close" navn="Lukk info" trykk={lukk} />
    </View>
    <Detalj ikon={kindOf(fil) === 'video' ? 'video' : 'image'} navn={fil.name}
      verdi={[meta?.width && meta.height && meta.width + ' × ' + meta.height, formatBytes(fil.size), localUri(fil) && 'Offline'].filter(Boolean).join(' · ')} />
    {kamera ? <Detalj ikon="camera" navn={kamera} verdi={[opptak, meta?.lens].filter(Boolean).join('\n')} /> : null}
    <Detalj ikon="info" navn={'Endret ' + formatDate(fil.mtime)} verdi={parentPath(fil.path)} />
    {meta?.lat != null && meta.lon != null ? <Detalj ikon="map" navn="Sted" verdi={meta.lat.toFixed(5) + ', ' + meta.lon.toFixed(5)} /> : null}
  </ScrollView>;
}

export function Medievisning({ start, lukk }: { start: Entry; lukk: () => void }) {
  const kant = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const bred = width >= 900;
  const [valg, velg] = useState<Entry | null>(null);
  const valgt = valg ?? start;
  const [info, visInfo] = useState(bred);
  const [rediger, visRedigering] = useState(false);
  const [vinkel, roter] = useState(0);
  const [speil, speilvend] = useState(false);
  const [flate, settFlate] = useState({ width: 0, height: 0 });
  const liste = useQuery(async () => (await api.client.list(parentPath(start.path))).entries,
    [start.id, start.path], egenMappe(start));
  const filer = useMemo(() => filmstripe(start, liste.data ?? []), [start, liste.data]);
  const indeks = filer.findIndex((f) => f.id === valgt.id);
  const fil = indeks >= 0 ? filer[indeks]! : valgt;
  const bilde = kindOf(fil) === 'image';
  const min = isMine(fil) && !fil.id.startsWith('disk:') && (!fil.role || fil.role === 'owner');
  const kanDele = min && !fil.encrypted && !fil.locked;
  const [detaljer, settDetaljer] = useState<{ id: string; data: Meta }>();
  useEffect(() => {
    if (!bilde || fil.encrypted || fil.id.startsWith('disk:')) return;
    let aktiv = true;
    api.client.req<Meta>('/api/files/bildeinfo', { query: { id: fil.id } })
      .then((data) => { if (aktiv) settDetaljer({ id: fil.id, data }); }).catch(() => undefined);
    return () => { aktiv = false; };
  }, [fil.id, fil.etag, bilde, fil.encrypted]);
  const meta = detaljer?.id === fil.id ? detaljer.data : undefined;
  const dato = bildedato(meta?.taken, fil.mtime);
  const stripe = useRef<FlatList<Entry>>(null);
  const visStripe = filer.length > 1 && !rediger && (bred || (!info && height > 440));
  useEffect(() => {
    if (visStripe && indeks >= 0) stripe.current?.scrollToIndex({ index: indeks, viewPosition: 0.5, animated: false });
  }, [indeks, visStripe, width]);
  function bytt(neste: Entry) {
    velg(neste);
    roter(0);
    speilvend(false);
    visRedigering(false);
  }
  const snudd = vinkel % 180 !== 0;
  const tilbake = <Knapp ikon="back" navn="Lukk" trykk={lukk} />;
  const mer = <Knapp ikon="more" navn="Mer" trykk={() => showActions(fil)} />;
  const del = <Knapp ikon="share" navn={kanDele ? 'Del' : 'Send til'} trykk={() => kanDele ? åpneDelArk(fil) : void sendTo(fil)} />;
  const stjerne = min && <Knapp ikon={fil.starred ? 'starFilled' : 'star'} aktiv={fil.starred}
    navn={fil.starred ? 'Fjern stjerne' : 'Stjernemerk'} trykk={() => void toggleStar(fil)} />;
  const slett = min && <Knapp ikon="trash" navn="Flytt til papirkurven" trykk={async () => {
    if (await removeMany([fil])) {
      if (selected.get()?.id === fil.id) selected.set(null);
      lukk();
    }
  }} />;
  const detaljerKnapp = <Knapp ikon="info" navn={info ? 'Skjul info' : 'Vis info'} aktiv={info}
    trykk={() => { visRedigering(false); visInfo(!info); }} />;
  const juster = bilde && <Knapp ikon="sliders" navn="Rediger visning" aktiv={rediger}
    trykk={() => { if (!bred) visInfo(false); visRedigering(!rediger); }} />;
  return <View style={[s.rot, { flexDirection: bred ? 'row' : 'column', paddingTop: kant.top + 6,
    paddingLeft: kant.left, paddingRight: kant.right, paddingBottom: kant.bottom + 6 }]}>
    <View style={{ flex: 1 }}>
      <View style={[s.mellom, { paddingHorizontal: 12 }]}>
        <Kapsel>{tilbake}</Kapsel>
        {bred ? <Kapsel>{del}{juster}{detaljerKnapp}{stjerne}{slett}{mer}</Kapsel> : <>
          <Kapsel>
            <Pressable onPress={() => { visRedigering(false); visInfo(!info); }} accessibilityRole="button"
              accessibilityLabel={'Info om ' + fil.name} style={s.dato}>
              <T color="#fff" weight="semibold" size={13} numberOfLines={1}>
                {dato.toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' })}
              </T>
              <T color="#ddd" size={11}>{dato.toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' })}</T>
            </Pressable>
          </Kapsel>
          <Kapsel>{mer}</Kapsel>
        </>}
      </View>
      <View style={s.scene} onLayout={(ev) => settFlate(ev.nativeEvent.layout)}>
        <View style={{ width: snudd ? flate.height : '100%', height: snudd ? flate.width : '100%',
          transform: [{ scaleX: speil ? -1 : 1 }, { rotate: vinkel + 'deg' }] }}>
          <Preview entry={fil} bla={rediger || vinkel || speil ? undefined : (steg) => {
            const neste = filer[indeks + steg];
            if (indeks >= 0 && neste) bytt(neste);
          }} />
        </View>
        {(bred || height <= 440) && indeks > 0 && <View style={s.venstre}><Kapsel><Knapp ikon="chevronLeft" navn="Forrige" trykk={() => bytt(filer[indeks - 1]!)} /></Kapsel></View>}
        {(bred || height <= 440) && indeks >= 0 && indeks + 1 < filer.length && <View style={s.hoyre}><Kapsel><Knapp ikon="chevronRight" navn="Neste" trykk={() => bytt(filer[indeks + 1]!)} /></Kapsel></View>}
      </View>
      {visStripe && <View style={{ height: 62 }}>
        <FlatList ref={stripe} horizontal data={filer} extraData={fil.id} keyExtractor={(f) => f.id}
          showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, flexGrow: 1, justifyContent: 'center' }}
          getItemLayout={(_, index) => ({ index, length: 54, offset: index * 54 })}
          renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={item.name}
            accessibilityState={{ selected: item.id === fil.id }} onPress={() => bytt(item)}
            style={[s.rute, item.id === fil.id && s.aktiv]}>
            {item.has_thumb ? <Image source={api.thumb({ id: item.id }, 256, item.etag)} style={StyleSheet.absoluteFill} cachePolicy="memory" />
              : <Icon name={kindOf(item) === 'video' ? 'video' : 'image'} color="#eee" />}
          </Pressable>} />
      </View>}
      {rediger ? <View style={{ alignItems: 'center', gap: 6 }}>
        <T size={12} color="#ccc">Bare visningen endres</T>
        <Kapsel>
          <Pressable style={s.tekstknapp} accessibilityRole="button" onPress={() => roter((vinkel + 90) % 360)}><T size={13} color="#fff">Roter</T></Pressable>
          <Pressable style={s.tekstknapp} accessibilityRole="button" onPress={() => speilvend(!speil)}><T size={13} color="#fff">Speilvend</T></Pressable>
          <Pressable style={s.tekstknapp} accessibilityRole="button" onPress={() => { roter(0); speilvend(false); }}><T size={13} color="#fff">Nullstill</T></Pressable>
          <Knapp ikon="close" navn="Lukk redigering" trykk={() => visRedigering(false)} />
        </Kapsel>
      </View> : !bred && !info ? <View style={[s.mellom, { paddingHorizontal: 12 }]}>
        <Kapsel>{del}</Kapsel>
        <Kapsel>{stjerne}{detaljerKnapp}{juster}</Kapsel>
        {slett ? <Kapsel>{slett}</Kapsel> : <View style={{ width: 48 }} />}
      </View> : null}
    </View>
    {info && <View style={bred ? { width: 380 } : { height: height * 0.39 }}>
      <Info fil={fil} meta={meta} lukk={() => visInfo(false)} />
    </View>}
  </View>;
}

const s = StyleSheet.create({
  rot: { flex: 1, backgroundColor: '#000' },
  scene: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginVertical: 6 },
  venstre: { position: 'absolute', left: 12 },
  hoyre: { position: 'absolute', right: 12 },
  mellom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rad: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 2 },
  knapp: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dato: { height: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, maxWidth: 168 },
  tekstknapp: { paddingHorizontal: 9, minHeight: 44, justifyContent: 'center' },
  glass: { backgroundColor: '#1e1e20', borderColor: '#38383b' },
  valgt: { backgroundColor: '#ffffff24' },
  rute: { marginHorizontal: 2, width: 50, height: 50, borderRadius: 10, borderWidth: 2, borderColor: 'transparent',
    overflow: 'hidden', alignItems: 'center', justifyContent: 'center', opacity: 0.7, backgroundColor: '#1b1b1d' },
  aktiv: { borderColor: '#f0c46a', opacity: 1 },
  info: { backgroundColor: '#121213', borderRadius: 18 },
  detalj: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
});
