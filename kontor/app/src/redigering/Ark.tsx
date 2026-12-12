import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from '../components/Trykk';
import {
  AVSNITTSSTILER, JUSTERING, LISTER, menyFor, nesteStørrelse, ptTekst, SKRIFTER, skriftFra, skriftHandling, stilFra, stilKommando,
  størrelseFra, størrelseHandling, synligeValg, TEKST_STILER, erPå, type ArkId, type Handling, type IkonId, type Tilstander, type Valg,
} from '../logikk/redigering';
import { colors } from '../theme';
import { T } from '../ui';
import { Glass, indreFlate, RundGlass } from './glass';
import { RIkon } from './ikoner';

/**
 * Arkene nederst i Skjold Dokument: en glassflate som flyter over dokumentet, med tittelen i midten og en rund X til
 * høyre (som arkene i iOS 26). «Tekst» har avsnittsstil, skrift, F/K/U/S, størrelse, justering og lister. «Sett inn»
 * har skift, felt, bilde, tabell og lenke. Alt sendes til motoren som vanlige UNO-kommandoer.
 */
export function Ark({ id, tilstander, evne, bunn, maksHøyde, onHandling, onFlere, onLukk }: {
  id: ArkId;
  tilstander: Tilstander;
  evne: { bro: boolean; mobil: boolean };
  /** Avstanden fra bunnen av skjermen. */
  bunn: number;
  maksHøyde: number;
  onHandling: (h: Handling) => void;
  /** «…» i tekstarket: motorens eget formatpanel (alt annet). */
  onFlere?: () => void;
  onLukk: () => void;
}) {
  const [side, setSide] = useState<'hoved' | 'stil' | 'skrift'>('hoved');
  const inn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(inn, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 4 }).start();
  }, []);
  const tittel = id === 'sett-inn' ? 'Sett inn' : side === 'stil' ? 'Avsnittsstil' : side === 'skrift' ? 'Skrift' : 'Tekst';
  const vis = {
    opacity: inn,
    transform: [{ translateY: inn.interpolate({ inputRange: [0, 1], outputRange: [80, 0] }) }],
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Pressable trykk={false} haptikk={false} onPress={onLukk} accessibilityLabel="Lukk arket" style={StyleSheet.absoluteFill} />
      <Animated.View style={[{ position: 'absolute', left: 8, right: 8, bottom: bunn, alignItems: 'center' }, vis]}>
        <Glass rund={36} style={{ width: '100%', maxWidth: 560, maxHeight: maksHøyde }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', height: 64, paddingHorizontal: 12 }}>
            <View style={{ width: 44 }}>
              {side !== 'hoved' ? <RundGlass ikon="tilbake" etikett="Tilbake" onPress={() => setSide('hoved')} size={44} /> : null}
            </View>
            <T size={17} weight="semibold" style={{ flex: 1, textAlign: 'center' }} accessibilityRole="header">{tittel}</T>
            <RundGlass ikon="lukk" etikett="Lukk" onPress={onLukk} size={44} strek={2.2} />
          </View>
          <ScrollView bounces={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 18, gap: 12 }}>
            {id === 'sett-inn' ? (
              <SettInn evne={evne} onHandling={onHandling} />
            ) : side === 'stil' ? (
              <Liste valg={AVSNITTSSTILER.map((s) => ({ id: s.stil, tittel: s.tittel }))} valgt={stilFra(tilstander)}
                onVelg={(stil) => { onHandling({ type: 'uno', kommando: stilKommando(stil) }); setSide('hoved'); }} />
            ) : side === 'skrift' ? (
              <Liste valg={SKRIFTER.map((s) => ({ id: s, tittel: s }))} valgt={skriftFra(tilstander)}
                onVelg={(s) => { onHandling(skriftHandling(s)); setSide('hoved'); }} />
            ) : (
              <Tekst tilstander={tilstander} onHandling={onHandling} onSide={setSide} onFlere={evne.bro ? onFlere : undefined} />
            )}
          </ScrollView>
        </Glass>
      </Animated.View>
    </View>
  );
}

/** Et kort inne i arket (en lysere flate i glasset). */
function Kort({ children }: { children: ReactNode }) {
  return <View style={{ borderRadius: 24, backgroundColor: indreFlate(), overflow: 'hidden' }}>{children}</View>;
}

const Linje = () => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.lineStrong, marginLeft: 18, marginRight: 18 }} />;

function Tekst({ tilstander, onHandling, onSide, onFlere }: {
  tilstander: Tilstander; onHandling: (h: Handling) => void; onSide: (s: 'stil' | 'skrift') => void; onFlere?: () => void;
}) {
  const pt = størrelseFra(tilstander);
  const steg = (retning: 1 | -1) => {
    // Kjent størrelse: neste trinn. Ukjent (blandet utvalg): motorens egen «større/mindre».
    if (pt) onHandling(størrelseHandling(nesteStørrelse(pt, retning)));
    else onHandling({ type: 'uno', kommando: retning > 0 ? '.uno:Grow' : '.uno:Shrink' });
  };
  return (
    <>
      <T size={14} weight="semibold" color={colors.dim} style={{ marginLeft: 6 }}>Avsnittsstil</T>
      <Pressable onPress={() => onSide('stil')} accessibilityRole="button" accessibilityLabel={`Avsnittsstil: ${stilFra(tilstander) ?? 'velg'}`}
        style={(s) => [{ height: 58, borderRadius: 29, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.paper }, s.pressed && { opacity: 0.85 }]}>
        <T size={17} color="#141415" style={{ flex: 1 }} numberOfLines={1}>{stilFra(tilstander) ?? 'Velg stil'}</T>
        <RIkon navn="pil" size={18} color="#8b8b86" />
      </Pressable>
      <Kort>
        <Pressable onPress={() => onSide('skrift')} accessibilityRole="button" accessibilityLabel={`Skrift: ${skriftFra(tilstander) ?? 'velg'}`}
          style={(s) => [{ height: 54, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 8 }, s.pressed && { opacity: 0.7 }]}>
          <T size={16} style={{ flex: 1 }}>Skrift</T>
          <T size={15} color={colors.dim} numberOfLines={1} style={{ maxWidth: '60%' }}>{skriftFra(tilstander) ?? '—'}</T>
          <RIkon navn="pil" size={16} color={colors.faint} />
        </Pressable>
        <Linje />
        <View style={{ flexDirection: 'row', height: 54, alignItems: 'center', paddingHorizontal: 6 }}>
          {TEKST_STILER.map((k) => (
            <Knapp key={k.id} ikon={k.ikon} etikett={k.etikett} aktiv={k.aktiv ? erPå(tilstander, k.aktiv) : false} onPress={() => k.handling && onHandling(k.handling)} />
          ))}
          {onFlere ? <Knapp ikon="mer" etikett="Flere tekstvalg" onPress={onFlere} /> : null}
        </View>
        <Linje />
        <View style={{ flexDirection: 'row', height: 58, alignItems: 'center', paddingLeft: 18, paddingRight: 10, gap: 10 }}>
          <T size={16} style={{ flex: 1 }}>Størrelse</T>
          <View style={{ height: 38, minWidth: 74, paddingHorizontal: 12, borderRadius: 19, backgroundColor: indreFlate(), alignItems: 'center', justifyContent: 'center' }}>
            <T size={15} mono accessibilityLabel={pt ? `${pt} punkt` : 'Ukjent størrelse'}>{pt ? ptTekst(pt) : '—'}</T>
          </View>
          <View style={{ flexDirection: 'row', height: 38, borderRadius: 19, backgroundColor: indreFlate(), alignItems: 'center' }}>
            <Pressable onPress={() => steg(-1)} accessibilityRole="button" accessibilityLabel="Mindre tekst" hitSlop={4} style={(s) => [{ width: 50, height: 38, alignItems: 'center', justifyContent: 'center' }, s.pressed && { opacity: 0.6 }]}>
              <T size={20} weight="semibold">−</T>
            </Pressable>
            <View style={{ width: StyleSheet.hairlineWidth, height: 20, backgroundColor: colors.lineStrong }} />
            <Pressable onPress={() => steg(1)} accessibilityRole="button" accessibilityLabel="Større tekst" hitSlop={4} style={(s) => [{ width: 50, height: 38, alignItems: 'center', justifyContent: 'center' }, s.pressed && { opacity: 0.6 }]}>
              <T size={20} weight="semibold">+</T>
            </Pressable>
          </View>
        </View>
      </Kort>
      <Kort>
        <View style={{ flexDirection: 'row', height: 54, alignItems: 'center', paddingHorizontal: 6 }}>
          {JUSTERING.map((j) => (
            <Knapp key={j.kommando} ikon={j.ikon} etikett={j.etikett} aktiv={erPå(tilstander, j.kommando)} onPress={() => onHandling({ type: 'uno', kommando: j.kommando })} />
          ))}
        </View>
        <Linje />
        <View style={{ flexDirection: 'row', height: 54, alignItems: 'center', paddingHorizontal: 6 }}>
          {LISTER.map((l) => (
            <Knapp key={l.kommando} ikon={l.ikon} etikett={l.etikett} aktiv={l.aktiv ? erPå(tilstander, l.kommando) : false} onPress={() => onHandling({ type: 'uno', kommando: l.kommando })} />
          ))}
        </View>
      </Kort>
    </>
  );
}

function Knapp({ ikon, etikett, aktiv, onPress }: { ikon: IkonId; etikett: string; aktiv?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={etikett} accessibilityState={{ selected: aktiv }}
      style={(s) => [{ flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' }, s.pressed && { opacity: 0.6 }]}>
      <View style={[{ width: 46, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' }, aktiv && { backgroundColor: colors.accentSoft }]}>
        <RIkon navn={ikon} size={22} color={aktiv ? colors.accent : colors.text} />
      </View>
    </Pressable>
  );
}

function Liste({ valg, valgt, onVelg }: { valg: { id: string; tittel: string }[]; valgt: string | null; onVelg: (id: string) => void }) {
  return (
    <Kort>
      {valg.map((v, i) => (
        <Fragment key={v.id}>
          {i > 0 ? <Linje /> : null}
          <Pressable onPress={() => onVelg(v.id)} accessibilityRole="button" accessibilityLabel={v.tittel} accessibilityState={{ selected: valgt === v.tittel || valgt === v.id }}
            style={(s) => [{ height: 52, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center' }, s.pressed && { backgroundColor: colors.accentSoft }]}>
            <T size={16} style={{ flex: 1 }} numberOfLines={1}>{v.tittel}</T>
            {valgt === v.tittel || valgt === v.id ? <RIkon navn="ferdig" size={19} color={colors.accent} strek={2.2} /> : null}
          </Pressable>
        </Fragment>
      ))}
    </Kort>
  );
}

function SettInn({ evne, onHandling }: { evne: { bro: boolean; mobil: boolean }; onHandling: (h: Handling) => void }) {
  const grupper = synligeValg(menyFor('innsett', 'dokument'), evne);
  return (
    <>
      {grupper.map((g, gi) => (
        <Kort key={gi}>
          {g.map((v: Valg, i) => (
            <Fragment key={v.id}>
              {i > 0 ? <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.lineStrong, marginLeft: 62, marginRight: 18 }} /> : null}
              <Pressable onPress={() => v.handling && onHandling(v.handling)} accessibilityRole="button" accessibilityLabel={v.tittel}
                style={(s) => [{ height: 54, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 18 }, s.pressed && { backgroundColor: colors.accentSoft }]}>
                <RIkon navn={v.ikon} size={23} color={colors.text} />
                <T size={16.5} style={{ flex: 1 }}>{v.tittel}</T>
              </Pressable>
            </Fragment>
          ))}
        </Kort>
      ))}
    </>
  );
}
