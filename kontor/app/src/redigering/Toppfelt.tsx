import { useRef, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Pressable } from '../components/Trykk';
import type { Slag } from '../logikk/filtyper';
import { erIOS, programfarge } from './ios';
import { toppKnapper, erAv, type ToppKnapp, type Tilstander } from '../logikk/redigering';
import { colors, currentScheme, fonts } from '../theme';
import { FilIkon, T } from '../ui';
import { Glass, GlassGruppe, KapselKnapp, RundGlass } from './glass';
import { RIkon } from './ikoner';

/**
 * Høyden på toppfeltet. `enRad`: navnet og verktøyene står på samme rad (iPad, brede vinduer og iPhone på tvers), så
 * feltet trenger ikke egen rad til navnet.
 */
export const toppfeltHøyde = (enRad: boolean) => (enRad ? 60 : erIOS ? 98 : 74);
/** Står navnet og verktøyene på samme rad? På iPhone på tvers er høyden knapp, så der skjer det før iPad-bredden. */
export const toppfeltEnRad = (bredde: number, bred: boolean) => bred || (erIOS && bredde >= 600);

// Filhandlingene står ved navnet. Redigering har egen rad, med tekst på de viktigste valgene. På iPad og på iPhone på
// tvers (enRad) står alt på én rad, så dokumentet får høyden.
function Telefonlinje({ slag, knapper, tilstander, skriver, navn, onFerdig, onTilbake, onKnapp, åpen, onFil, enRad }:
  Omit<Parameters<typeof Toppfelt>[0], 'søk'> & { slag: Slag; onFil?: () => void }) {
  const farge = programfarge(slag);
  const ark = slag === 'regneark';
  const tilbake = ark && !skriver;
  const handlinger = knapper.filter(k => k.id === 'del' || k.id === 'mer');
  const verktøy = knapper.filter(k => !handlinger.includes(k));
  const knapp = (k: ToppKnapp) => {
    const aktiv = åpen === k.id;
    const av = k.avNår ? erAv(tilstander, k.avNår) : false;
    const tekst = k.id === 'tekst' || k.id === 'format' ? 'Format'
      : k.id === 'sett-inn' ? 'Sett inn' : k.id === 'spill' ? 'Fremvis' : '';
    const blekk = tekst || aktiv ? farge : colors.text;
    return (
      <Pressable key={k.id} accessibilityLabel={k.etikett} accessibilityRole="button"
        disabled={av} accessibilityState={{ disabled: av, selected: aktiv }} onPress={() => onKnapp(k)}
        style={({ pressed }) => ({ minWidth: 44, height: 44, alignItems: 'center', justifyContent: 'center',
          opacity: av ? 0.35 : pressed ? 0.55 : 1 })}>
        <View style={{ flexDirection: 'row', gap: 6, minWidth: 36, height: 36, paddingHorizontal: tekst ? 9 : 0,
          alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: aktiv ? farge + '22' : 'transparent' }}>
          <RIkon navn={k.id === 'tekst' ? 'skrift' : k.ikon} size={22} color={blekk} />
          {!!tekst && <T size={14} weight="semibold" color={blekk} numberOfLines={1}>{tekst}</T>}
        </View>
      </Pressable>
    );
  };
  const tittel = <>
    <FilIkon slag={slag} size={20} />
    <T size={16} weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{navn}</T>
    {onFil && <RIkon navn="neste" size={15} color={farge} />}
  </>;
  const rad = { flex: 1, minWidth: enRad ? 80 : 44, height: 44, flexDirection: 'row', alignItems: 'center', gap: 6 } as const;
  const verktøyrad = (
    <View style={[{ height: 44, backgroundColor: colors.card2, borderRadius: 22, overflow: 'hidden' }, enRad && { flexShrink: 1 }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always"
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-around', alignItems: 'center', paddingHorizontal: 4 }}>
        {verktøy.map(knapp)}
      </ScrollView>
    </View>
  );
  return (
    <View style={{ height: toppfeltHøyde(enRad), backgroundColor: colors.card, paddingHorizontal: enRad ? 16 : 8,
      borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.lineStrong }}>
      <View style={{ flexDirection: 'row', height: enRad ? 59 : 48, alignItems: 'center', gap: enRad ? 8 : 4 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={tilbake ? 'Tilbake' : 'Ferdig'}
          accessibilityHint={skriver ? 'Lukker tastaturet' : 'Lagrer og lukker filen'}
          onPress={skriver ? onFerdig : onTilbake}
          style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.55 : 1 })}>
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: farge + '18', alignItems: 'center', justifyContent: 'center' }}>
            <RIkon navn={tilbake ? 'tilbake' : 'ferdig'} size={22} color={farge} strek={2.3} />
          </View>
        </Pressable>
        {onFil ? (
          <Pressable accessibilityRole="button" accessibilityLabel={navn + ', Fil'} onPress={onFil}
            style={({ pressed }) => [rad, { opacity: pressed ? 0.6 : 1 }]}>{tittel}</Pressable>
        ) : <View accessibilityRole="header" style={rad}>{tittel}</View>}
        {enRad ? verktøyrad : null}
        {handlinger.map(knapp)}
      </View>
      {enRad ? null : verktøyrad}
    </View>
  );
}

// Filnavnet har egen rad på telefon slik at alle verktøyene får full trykkflate.
export function Toppfelt({ knapper, tilstander, skriver, navn, enRad, onFerdig, onTilbake, onKnapp, åpen, søk }: {
  knapper: ToppKnapp[];
  tilstander: Tilstander;
  skriver: boolean;
  navn: string;
  /** Navnet og verktøyene på samme rad (iPad, brede vinduer og iPhone på tvers). */
  enRad: boolean;
  onFerdig: () => void;
  onTilbake: () => void;
  onKnapp: (k: ToppKnapp) => void;
  /** Knappen som har menyen eller arket sitt åpent (vises som aktiv). */
  åpen?: string | null;
  /** Søkefeltet, når det er åpent («Søk i regnearket» osv. i `plassholder`). */
  søk?: { tekst: string; plassholder?: string; onEndre: (t: string) => void; onSøk: (bakover: boolean) => void; onLukk: () => void } | null;
}) {
  if (søk) return <Søkefelt {...søk} enRad={enRad} />;
  if (erIOS) {
    const slag = knapper.some(k => k.id === 'spill') ? 'presentasjon' : knapper.some(k => k.id === 'tekst') ? 'dokument' : 'regneark';
    return <Telefonlinje {...{ slag, knapper, tilstander, skriver, navn, onFerdig, onTilbake, onKnapp, åpen, enRad }} />;
  }
  const bred = enRad;
  return (
    <View style={{ height: toppfeltHøyde(enRad), backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.lineStrong, justifyContent: 'center' }}>
      {!bred && <T size={14} weight="semibold" accessibilityRole="header" numberOfLines={1} style={{ textAlign: 'center', paddingHorizontal: 16 }}>{navn}</T>}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, height: 46 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Ferdig" accessibilityHint={skriver ? 'Lukker tastaturet' : 'Lagrer og lukker filen'}
          onPress={skriver ? onFerdig : onTilbake}
          style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <RIkon navn="ferdig" size={24} color={colors.accentDeep} strek={2.4} />
        </Pressable>
        {bred && <T size={16} weight="semibold" accessibilityRole="header" numberOfLines={1} style={{ flex: 1, marginHorizontal: 12 }}>{navn}</T>}
        <View style={{ height: 22, width: 1, backgroundColor: colors.lineStrong }} />
        <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false}
          style={{ flexGrow: bred ? 0 : 1, flexShrink: 1 }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'space-around' }}>
          {knapper.map((k) => (
            <KapselKnapp key={k.id} ikon={k.ikon} etikett={k.etikett} onPress={() => onKnapp(k)}
              av={k.avNår ? erAv(tilstander, k.avNår) : false} aktiv={åpen === k.id} />
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

function Søkefelt({ tekst, plassholder = 'Søk i dokumentet', onEndre, onSøk, onLukk, enRad }: { enRad: boolean; tekst: string; plassholder?: string; onEndre: (t: string) => void; onSøk: (bakover: boolean) => void; onLukk: () => void }) {
  const felt = useRef<ComponentRef<typeof TextInput>>(null);
  return (
    <GlassGruppe spacing={6} style={{ height: toppfeltHøyde(enRad), flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 }}>
      <Glass interaktiv rund={23} style={{ flex: 1, height: 46, flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 6, gap: 8 }}>
        <RIkon navn="finn" size={19} color={colors.dim} />
        <TextInput ref={felt} value={tekst} onChangeText={onEndre} autoFocus placeholder={plassholder} placeholderTextColor={colors.faint}
          returnKeyType="search" onSubmitEditing={() => { onSøk(false); felt.current?.focus(); }} blurOnSubmit={false} keyboardAppearance={currentScheme()}
          autoCorrect={false} autoCapitalize="none" accessibilityLabel={plassholder}
          style={{ flex: 1, height: '100%', fontFamily: fonts.regular, fontSize: 16, color: colors.text }} />
        {tekst ? (
          <Pressable onPress={() => onEndre('')} accessibilityRole="button" accessibilityLabel="Tøm søket" hitSlop={8}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <RIkon navn="lukk" size={14} color={colors.dim} strek={2.2} />
          </Pressable>
        ) : null}
      </Glass>
      <Glass interaktiv rund={23} style={{ flexDirection: 'row', height: 46, alignItems: 'center', paddingHorizontal: 2 }}>
        <KapselKnapp ikon="forrige" etikett="Forrige treff" onPress={() => onSøk(true)} av={!tekst} bredde={44} />
        <KapselKnapp ikon="neste" etikett="Neste treff" onPress={() => onSøk(false)} av={!tekst} bredde={44} />
      </Glass>
      <RundGlass ikon="lukk" etikett="Lukk søket" onPress={onLukk} size={46} strek={2.2} />
    </GlassGruppe>
  );
}

// Regneark har Fil-meny på navnet og egne verktøy nederst.
export function ToppfeltTelefon({ slag, knapper, tilstander, skriver, navn, onFerdig, onTilbake, onKnapp, onFil, åpen, enRad }: {
  slag: 'regneark' | 'presentasjon';
  knapper: ToppKnapp[];
  tilstander: Tilstander;
  skriver: boolean;
  navn: string;
  onFerdig: () => void;
  onTilbake: () => void;
  onKnapp: (k: ToppKnapp) => void;
  onFil: () => void;
  enRad: boolean;
  åpen?: string | null;
}) {
  if (erIOS) {
    // Gjenbruk operasjonene fra det brede toppfeltet. Fil og Del beholder telefonens handlinger.
    const verktøy = slag === 'regneark'
      ? [...toppKnapper(slag).filter(k => k.id !== 'del' && k.id !== 'mer' && k.id !== 'finn'), ...knapper]
      : knapper;
    return <Telefonlinje {...{ slag, tilstander, skriver, navn, onFerdig, onTilbake, onKnapp, åpen, enRad }}
      knapper={verktøy} onFil={slag === 'regneark' ? onFil : undefined} />;
  }
  if (slag === 'presentasjon') {
    return <Toppfelt {...{ knapper, tilstander, skriver, navn, onFerdig, onTilbake, onKnapp, åpen, enRad }} />;
  }
  return (
    <View style={{ height: toppfeltHøyde(false), flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, gap: 6,
      backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.lineStrong }}>
      <Pressable accessibilityRole="button" accessibilityLabel={skriver ? 'Ferdig' : 'Tilbake'}
        accessibilityHint={skriver ? 'Lukker tastaturet' : 'Lagrer og lukker regnearket'}
        onPress={skriver ? onFerdig : onTilbake}
        style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
        <RIkon navn={skriver ? 'ferdig' : 'tilbake'} size={24} color={skriver ? colors.accentDeep : colors.text} strek={2.2} />
      </Pressable>
      <Pressable onPress={onFil} accessibilityRole="button" accessibilityLabel={`${navn}. Fil`} accessibilityHint="Åpner Fil-arket"
        style={(s) => [{ flex: 1, minWidth: 44, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 }, s.pressed && { opacity: 0.7 }]}>
        <T size={16} weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{navn}</T>
        <RIkon navn="neste" size={16} color={colors.text} />
      </Pressable>
      {knapper.map((k) => (
        <KapselKnapp key={k.id} ikon={k.ikon} etikett={k.etikett} onPress={() => onKnapp(k)}
          av={k.avNår ? erAv(tilstander, k.avNår) : false} aktiv={åpen === k.id} />
      ))}
    </View>
  );
}
