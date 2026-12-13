import { Fragment, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from '../components/Trykk';
import {
  AVSNITTSSTILER, erPå, LISTER, nesteStørrelse, ptTekst, skriftFra, stilFra, størrelseFra, størrelseHandling, synligeValg,
  TEKST_STILER, type Handling, type IkonId, type Meny, type Tilstander, type Valg,
} from '../logikk/redigering';
import { colors, currentScheme } from '../theme';
import { T } from '../ui';
import { indreFlate } from './glass';
import { Glidepille } from '../bevegelse';
import { Haptics } from '../haptikk';
import { RIkon } from './ikoner';

// Delene arkene nederst er bygd av (Dokument, Regneark og Presentasjon): kort, rader, knapper, lister og fargerader.
// Samme oppsett i alle tre programmene; bare innholdet er ulikt.

/** Et kort inne i arket (en lysere flate i glasset). */
export function Kort({ children }: { children: ReactNode }) {
  return <View style={{ borderRadius: 24, backgroundColor: indreFlate(), overflow: 'hidden' }}>{children}</View>;
}

export const Linje = ({ inn = 18 }: { inn?: number }) => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.lineStrong, marginLeft: inn, marginRight: 18 }} />;

/** Liten grå overskrift over et kort. */
export const Overskrift = ({ children }: { children: string }) => (
  <T size={14} weight="semibold" color={colors.dim} style={{ marginLeft: 6 }} accessibilityRole="header">{children}</T>
);

/** Én knapp i en rad av like knapper (F, K, U, justering …). */
export function Knapp({ ikon, etikett, aktiv, onPress }: { ikon: IkonId; etikett: string; aktiv?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={etikett} accessibilityState={{ selected: aktiv }}
      style={(s) => [{ flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' }, s.pressed && { opacity: 0.6 }]}>
      <View style={[{ width: 46, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' }, aktiv && { backgroundColor: colors.accentSoft }]}>
        <RIkon navn={ikon} size={22} color={aktiv ? colors.accent : colors.text} />
      </View>
    </Pressable>
  );
}

/** En rad med knapper i et kort. */
export function Knapperad({ knapper, tilstander, onHandling }: {
  knapper: { kommando?: string; handling?: Handling; ikon: IkonId; etikett: string; aktiv?: string | true }[];
  tilstander: Tilstander;
  onHandling: (h: Handling) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', height: 54, alignItems: 'center', paddingHorizontal: 6 }}>
      {knapper.map((k) => {
        const kommando = k.kommando ?? (k.handling?.type === 'uno' ? k.handling.kommando : undefined);
        const aktiv = k.aktiv === true ? kommando : k.aktiv;
        return (
          <Knapp key={k.etikett} ikon={k.ikon} etikett={k.etikett} aktiv={aktiv ? erPå(tilstander, aktiv) : false}
            onPress={() => { const h = k.handling ?? (k.kommando ? { type: 'uno' as const, kommando: k.kommando } : undefined); if (h) onHandling(h); }} />
        );
      })}
    </View>
  );
}

/** En liste å velge fra (stil, skrift), med hake ved det som gjelder nå. */
export function Liste({ valg, valgt, onVelg }: { valg: { id: string; tittel: string }[]; valgt: string | null; onVelg: (id: string) => void }) {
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

/** En rad i et kort: ikon, tittel (og undertekst), › for en underside eller hake for en bryter. */
/** `valgt`: hake til høyre (arket som vises nå). */
export function Rad({ v, på, valgt, onPress, foran }: { v: Valg; på?: boolean; valgt?: boolean; onPress: () => void; foran?: ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={v.undertekst ? `${v.tittel}. ${v.undertekst}` : v.tittel}
      accessibilityState={v.bryter ? { checked: !!på } : valgt !== undefined ? { selected: valgt } : undefined}
      style={(s) => [{ minHeight: 54, paddingVertical: v.undertekst ? 9 : 0, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 18 }, s.pressed && { backgroundColor: colors.accentSoft }]}>
      {foran ?? <RIkon navn={v.ikon} size={23} color={colors.text} />}
      <View style={{ flex: 1 }}>
        <T size={16.5} mono={/^[A-ZÆØÅ]{2,}$/.test(v.tittel)}>{v.tittel}</T>
        {v.undertekst ? <T size={13} color={colors.dim} numberOfLines={1}>{v.undertekst}</T> : null}
      </View>
      {v.undermeny ? <RIkon navn="pil" size={16} color={colors.faint} /> : null}
      {(v.bryter && på) || valgt ? <RIkon navn="ferdig" size={19} color={colors.accent} strek={2.2} /> : null}
    </Pressable>
  );
}

/**
 * Gruppene i en meny som kort med rader (Sett inn, Ark, Lysbilde …). Valg med undermeny åpner en underside i arket
 * (`onUnder`). Valg motoren ikke kan gjøre, er tatt bort.
 */
export function ValgKort({ meny, evne, tilstander, onHandling, onUnder, foran }: {
  meny: Meny;
  evne: { bro: boolean; mobil: boolean };
  tilstander: Tilstander;
  onHandling: (h: Handling) => void;
  onUnder?: (v: Valg) => void;
  foran?: (v: Valg) => ReactNode;
}) {
  return (
    <>
      {synligeValg(meny, evne).map((g, gi) => (
        <Kort key={gi}>
          {g.map((v, i) => (
            <Fragment key={v.id}>
              {i > 0 ? <Linje inn={62} /> : null}
              <Rad v={v} på={v.bryter ? erPå(tilstander, v.bryter) : false} foran={foran?.(v)}
                onPress={() => { if (v.undermeny) onUnder?.(v); else if (v.handling) onHandling(v.handling); }} />
            </Fragment>
          ))}
        </Kort>
      ))}
    </>
  );
}

/** Fargeprøver på rad (tekstfarge, fyll, linje). `null` er «automatisk» eller «ingen» (en strek over). */
export function Fargerad({ farger, etikett, onVelg }: { farger: { id: string; tittel: string; farge: string | null }[]; etikett: string; onVelg: (farge: string | null) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ paddingHorizontal: 14, gap: 10, height: 58, alignItems: 'center' }}>
      {farger.map((f) => (
        <Pressable key={f.id} onPress={() => onVelg(f.farge)} accessibilityRole="button" accessibilityLabel={`${etikett}: ${f.tittel}`} hitSlop={3}
          style={(s) => [{ width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: f.farge ?? 'transparent', alignItems: 'center', justifyContent: 'center' }, s.pressed && { opacity: 0.85 }]}>
          {f.farge ? null : <View style={{ width: 26, height: 2, backgroundColor: colors.danger, transform: [{ rotate: '-45deg' }] }} />}
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** Skrift (›), F/K/U/S og størrelsen med − og +. Samme kort i Dokument, Regneark og Presentasjon. */
export function SkriftKort({ tilstander, onHandling, onSkrift, onFlere }: {
  tilstander: Tilstander; onHandling: (h: Handling) => void; onSkrift: () => void; onFlere?: () => void;
}) {
  const pt = størrelseFra(tilstander);
  const steg = (retning: 1 | -1) => {
    // Kjent størrelse: neste trinn. Ukjent (blandet utvalg): motorens egen «større/mindre».
    if (pt) onHandling(størrelseHandling(nesteStørrelse(pt, retning)));
    else onHandling({ type: 'uno', kommando: retning > 0 ? '.uno:Grow' : '.uno:Shrink' });
  };
  return (
    <Kort>
      <Pressable onPress={onSkrift} accessibilityRole="button" accessibilityLabel={`Skrift: ${skriftFra(tilstander) ?? 'velg'}`}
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
  );
}

/** Avsnittsstilen i Dokument (den hvite kapselen øverst i Tekst-arket). */
export function StilKnapp({ tilstander, onPress }: { tilstander: Tilstander; onPress: () => void }) {
  return (
    <>
      <Overskrift>Avsnittsstil</Overskrift>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Avsnittsstil: ${stilFra(tilstander) ?? 'velg'}`}
        style={(s) => [{ height: 58, borderRadius: 29, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.paper }, s.pressed && { opacity: 0.85 }]}>
        <T size={17} color="#141415" style={{ flex: 1 }} numberOfLines={1}>{stilFra(tilstander) ?? 'Velg stil'}</T>
        <RIkon navn="pil" size={18} color="#8b8b86" />
      </Pressable>
    </>
  );
}

/** Fanene øverst i Format-arket (Tekst / Celle / Tall, Tekst / Form / Lysbilde): en kapsel med det valgte lyst. */
export function Faner<F extends string>({ valg, verdi, onEndre }: { valg: { id: F; tittel: string }[]; verdi: F; onEndre: (f: F) => void }) {
  const valgtFlate = currentScheme() === 'dark' ? 'rgba(255,255,255,0.17)' : '#ffffff';
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', height: 44, borderRadius: 22, padding: 3, backgroundColor: indreFlate() }}>
      {/* Den lyse flaten glir til fanen du velger. */}
      <Glidepille antall={valg.length} valgt={valg.findIndex((v) => v.id === verdi)} innrykk={3} farge={valgtFlate} rund={19} />
      {valg.map((v) => {
        const på = v.id === verdi;
        return (
          <Pressable key={v.id} onPress={() => { if (!på) void Haptics.selectionAsync(); onEndre(v.id); }} accessibilityRole="tab" accessibilityState={{ selected: på }} accessibilityLabel={v.tittel}
            style={(s) => [{ flex: 1, borderRadius: 19, alignItems: 'center', justifyContent: 'center' }, s.pressed && { opacity: 0.7 }]}>
            <T size={14.5} weight={på ? 'semibold' : 'medium'} color={på ? colors.text : colors.dim}>{v.tittel}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Lister og innrykk (Dokument og Presentasjon). */
export const listeKnapper = LISTER.map((l) => ({ kommando: l.kommando, ikon: l.ikon, etikett: l.etikett, aktiv: l.aktiv }));

export { AVSNITTSSTILER };
