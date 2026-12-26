import { erIOS, programfarge } from './ios';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Animated, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Pressable } from '../components/Trykk';
import { tonInn, tonUt, useReduserBevegelse, VARIGHET } from '../bevegelse';
import { Haptics } from '../haptikk';
import { bryterPå, menyFor, menyTittel, synligeValg, type MenyId, type Tilstander, type Valg } from '../logikk/redigering';
import type { Slag } from '../logikk/filtyper';
import { colors } from '../theme';
import { FilIkon, T } from '../ui';
import { FlatKnapp, Glass } from './glass';
import { RIkon } from './ikoner';

export interface MenyHode {
  navn: string;
  undertittel: string;
  miniatyr: { uri: string; headers?: Record<string, string> } | null;
  onDel?: () => void;
}

/**
 * Glassmenyen som glir ut fra knappen den hører til (øverst til høyre, eller over formatlinja). «…»-menyen har en
 * tittelrad med miniatyren, navnet, typen og Del. Valg med › åpner en undermeny i samme flate, med en tilbakerad.
 * Bevegelse: vokser fra 0,96 ut fra hjørnet ved knappen (docs/bevegelse.md), og krymper tilbake dit når den lukkes.
 */
export function Meny({ slag, start, evne, tilstander, lokalt, zoom, plass, bredde, maksHøyde, hode, lukker, onValg, onZoom, onLukk }: {
  slag: Slag;
  start: MenyId;
  evne: { bro: boolean; mobil: boolean; lagring?: boolean };
  tilstander: Tilstander;
  lokalt: Record<string, boolean>;
  zoom: number;
  /** Avstanden fra kanten: topp (under toppfeltet) eller bunn (over formatlinja). */
  plass: { topp?: number; bunn?: number; høyre?: number; venstre?: number };
  bredde: number;
  maksHøyde: number;
  hode?: MenyHode;
  /** Menyen er lukket og er på vei ut. */
  lukker?: boolean;
  onValg: (v: Valg) => void;
  onZoom: (retning: number) => void;
  onLukk: () => void;
}) {
  const [stabel, setStabel] = useState<MenyId[]>([start]);
  const nå = stabel[stabel.length - 1]!;
  const grupper = synligeValg(menyFor(nå, slag), evne);
  const reduser = useReduserBevegelse();
  const inn = useRef(new Animated.Value(0)).current;
  useEffect(() => { (lukker ? tonUt : tonInn)(inn, VARIGHET.middels).start(); }, [lukker]);
  const fraToppen = plass.topp !== undefined;
  // Ankeret er hjørnet nærmest knappen menyen kom fra.
  const anker = `${fraToppen ? 'top' : 'bottom'} ${plass.venstre !== undefined ? 'left' : 'right'}`;
  const vis = {
    opacity: inn,
    transform: reduser ? [] : [
      { translateY: inn.interpolate({ inputRange: [0, 1], outputRange: [fraToppen ? -6 : 6, 0] }) },
      { scale: inn.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
    ],
  };
  // Undermenyene glir inn fra høyre, og tilbake fra venstre.
  const sideInn = useRef(new Animated.Value(1)).current;
  const retning = useRef(1);
  const bytt = (ny: MenyId[], r: number) => {
    retning.current = r;
    sideInn.setValue(0);
    setStabel(ny);
    tonInn(sideInn, VARIGHET.middels).start();
  };
  const sideVis = reduser ? { opacity: sideInn } : {
    opacity: sideInn,
    transform: [{ translateX: sideInn.interpolate({ inputRange: [0, 1], outputRange: [20 * retning.current, 0] }) }],
  };

  const trykk = (v: Valg) => {
    if (v.undermeny) { bytt([...stabel, v.undermeny], 1); return; }
    if (v.bryter) void Haptics.selectionAsync();
    onValg(v);
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={lukker ? 'none' : 'box-none'}>
      <Pressable trykk={false} haptikk={false} onPress={onLukk} accessibilityLabel="Lukk menyen" style={StyleSheet.absoluteFill} />
      <Animated.View style={[{ position: 'absolute', width: bredde, transformOrigin: anker }, plass.venstre !== undefined ? { left: plass.venstre } : { right: plass.høyre ?? 12 }, fraToppen ? { top: plass.topp } : { bottom: plass.bunn }, vis]}>
        <Glass tett={erIOS} rund={24} style={{ maxHeight: maksHøyde }}>
          <ScrollView bounces={false} contentContainerStyle={{ paddingVertical: 6 }}>
            <Animated.View style={sideVis}>
            {stabel.length > 1 ? (
              <Rad tone={programfarge(slag)} ikon="tilbake" tittel={menyTittel(nå, slag)} onPress={() => bytt(stabel.slice(0, -1), -1)} fet />
            ) : nå === 'mer' && hode ? (
              <Hode hode={hode} slag={slag} />
            ) : null}
            {grupper.map((g, i) => (
              <Fragment key={i}>
                {i > 0 || stabel.length > 1 || (nå === 'mer' && hode) ? <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.lineStrong, marginVertical: 5, marginHorizontal: 14 }} /> : null}
                {g.map((v) => v.zoom ? (
                  <ZoomRad key={v.id} tittel={erIOS ? "Zoom" : v.tittel} zoom={zoom} onZoom={onZoom} />
                ) : (
                  <Rad tone={programfarge(slag)} key={v.id} ikon={v.ikon} tittel={v.tittel} onPress={() => trykk(v)} videre={Boolean(v.undermeny)}
                    hake={v.bryter ? bryterPå(v, tilstander, lokalt) : undefined} somBryter={v.somBryter} farge={v.farge} />
                ))}
              </Fragment>
            ))}
            </Animated.View>
          </ScrollView>
        </Glass>
      </Animated.View>
    </View>
  );
}

function Hode({ hode, slag }: { hode: MenyHode; slag: Slag }) {
  const [feil, setFeil] = useState(false);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 8 }}>
      <View style={{ width: 40, height: 52, borderRadius: 6, backgroundColor: colors.paper, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.lineStrong }}>
        {hode.miniatyr && !feil ? (
          <Image source={hode.miniatyr} style={{ width: '100%', height: '100%' }} contentFit="cover" onError={() => setFeil(true)} accessibilityIgnoresInvertColors />
        ) : (
          <FilIkon slag={slag} size={30} />
        )}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T size={15.5} weight="semibold" numberOfLines={1}>{hode.navn}</T>
        <T size={12.5} color={colors.dim} numberOfLines={1}>{hode.undertittel}</T>
      </View>
      {hode.onDel ? <FlatKnapp ikon="del" etikett="Del" onPress={hode.onDel} size={44} /> : null}
    </View>
  );
}

function Rad({ tone, ikon, tittel, onPress, videre, hake, somBryter, farge, fet }: {
  tone: string; ikon: Valg['ikon']; tittel: string; onPress: () => void; videre?: boolean; hake?: boolean; somBryter?: boolean; farge?: string; fet?: boolean;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole={hake === undefined ? 'menuitem' : 'switch'} accessibilityLabel={tittel}
      accessibilityState={hake === undefined ? undefined : { checked: hake }}
      style={(s) => [{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, marginHorizontal: 6, borderRadius: 14 }, s.pressed && { backgroundColor: colors.accentSoft }]}>
      {farge ? (
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: farge, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.lineStrong }} />
      ) : (
        <RIkon navn={ikon} size={21} color={erIOS ? tone : fet ? colors.accent : colors.dim} />
      )}
      <T size={15.5} weight={fet ? 'semibold' : 'regular'} style={{ flex: 1 }} numberOfLines={2}>{tittel}</T>
      {videre ? <RIkon navn="pil" size={16} color={colors.faint} /> : null}
      {somBryter ? <Bryter på={Boolean(hake)} /> : hake ? <RIkon navn="ferdig" size={19} color={colors.accent} strek={2.2} /> : null}
    </Pressable>
  );
}

/** Av/på-bryteren i menyen (gull når den er på). Hele raden er trykkflaten. */
function Bryter({ på }: { på: boolean }) {
  return (
    <View style={{ width: 46, height: 28, borderRadius: 14, padding: 3, backgroundColor: på ? colors.accent : colors.card3, alignItems: på ? 'flex-end' : 'flex-start', justifyContent: 'center' }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: på ? colors.onAccent : colors.text }} />
    </View>
  );
}

function ZoomRad({ tittel, zoom, onZoom }: { tittel: string; zoom: number; onZoom: (r: number) => void }) {
  const knapp = (tegn: string, etikett: string, r: number) => (
    <Pressable onPress={() => onZoom(r)} accessibilityRole="button" accessibilityLabel={etikett} hitSlop={4}
      style={(s) => [{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card3, alignItems: 'center', justifyContent: 'center' }, s.pressed && { opacity: 0.7 }]}>
      <T size={18} weight="semibold">{tegn}</T>
    </Pressable>
  );
  return (
    <View style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, marginHorizontal: 6 }}>
      <RIkon navn="tekst" size={21} color={colors.dim} />
      <T size={15.5} style={{ flex: 1 }} numberOfLines={1}>{tittel}</T>
      {knapp('−', 'Mindre', -1)}
      <Pressable onPress={() => onZoom(0)} accessibilityRole="button" accessibilityLabel="Tilbake til vanlig størrelse" style={{ minWidth: 48, height: 44, justifyContent: 'center', alignItems: 'center' }}>
        <T size={13} mono color={colors.dim}>{zoom > 0 ? `${zoom} %` : '—'}</T>
      </Pressable>
      {knapp('+', 'Større', 1)}
    </View>
  );
}
