import { useRef, type ComponentRef } from 'react';
import { TextInput, View } from 'react-native';
import { Pressable } from '../components/Trykk';
import { erAv, type ToppKnapp, type Tilstander } from '../logikk/redigering';
import { colors, currentScheme, fonts } from '../theme';
import { T } from '../ui';
import { Glass, GlassGruppe, KapselKnapp, RundGlass } from './glass';
import { RIkon } from './ikoner';

export const TOPPFELT_HØYDE = 60;

/**
 * Toppfeltet over dokumentet: til venstre en rund glassknapp med hake («Ferdig»). Mens du skriver lukker den
 * tastaturet (haken er gull); ellers lagrer og lukker den dokumentet. Til høyre én glasskapsel med knappene til
 * programmet (Dokument: Angre, Tekst, Sett inn, Søk, Del og «…»; Regneark: Angre, Format, Sett inn, Søk, Del og «…»;
 * Presentasjon: Angre, Format, Sett inn, Spill av, Del og «…»). På brede skjermer (iPad) står navnet i midten.
 * Når du søker, blir feltet et søkefelt i glass med forrige/neste og en rund X.
 * Glasset ligger i én GlassGruppe (GlassContainer på iOS 26), og feltet har ingen tett bakgrunn bak seg. «Ferdig» er
 * hovedhandlingen og har glass tonet i gull.
 */
export function Toppfelt({ knapper, tilstander, skriver, navn, bred, onFerdig, onTilbake, onKnapp, åpen, søk }: {
  knapper: ToppKnapp[];
  tilstander: Tilstander;
  skriver: boolean;
  navn: string;
  bred: boolean;
  onFerdig: () => void;
  onTilbake: () => void;
  onKnapp: (k: ToppKnapp) => void;
  /** Knappen som har menyen eller arket sitt åpent (vises som aktiv). */
  åpen?: string | null;
  /** Søkefeltet, når det er åpent («Søk i regnearket» osv. i `plassholder`). */
  søk?: { tekst: string; plassholder?: string; onEndre: (t: string) => void; onSøk: (bakover: boolean) => void; onLukk: () => void } | null;
}) {
  if (søk) return <Søkefelt {...søk} />;
  return (
    <GlassGruppe spacing={8} style={{ height: TOPPFELT_HØYDE, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 10 }}>
      {skriver ? (
        <RundGlass ikon="ferdig" etikett="Ferdig" hint="Lukker tastaturet" onPress={onFerdig} size={46} hoved strek={2.4} />
      ) : (
        <RundGlass ikon="ferdig" etikett="Ferdig" hint="Lagrer og lukker dokumentet" onPress={onTilbake} size={46} hoved strek={2.2} />
      )}
      <View style={{ flex: 1, alignItems: 'center' }}>
        {bred ? <T size={15} weight="semibold" numberOfLines={1} style={{ maxWidth: '90%' }} accessibilityRole="header">{navn}</T> : null}
      </View>
      <Glass interaktiv rund={23} style={{ flexDirection: 'row', paddingHorizontal: 3, height: 46, alignItems: 'center' }}>
        {knapper.map((k) => (
          <KapselKnapp key={k.id} ikon={k.ikon} etikett={k.etikett} onPress={() => onKnapp(k)}
            av={k.avNår ? erAv(tilstander, k.avNår) : false} aktiv={åpen === k.id} />
        ))}
      </Glass>
    </GlassGruppe>
  );
}

function Søkefelt({ tekst, plassholder = 'Søk i dokumentet', onEndre, onSøk, onLukk }: { tekst: string; plassholder?: string; onEndre: (t: string) => void; onSøk: (bakover: boolean) => void; onLukk: () => void }) {
  const felt = useRef<ComponentRef<typeof TextInput>>(null);
  return (
    <GlassGruppe spacing={6} style={{ height: TOPPFELT_HØYDE, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 }}>
      <Glass interaktiv rund={23} style={{ flex: 1, height: 46, flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 6, gap: 8 }}>
        <RIkon navn="finn" size={19} color={colors.dim} />
        <TextInput ref={felt} value={tekst} onChangeText={onEndre} autoFocus placeholder={plassholder} placeholderTextColor={colors.faint}
          returnKeyType="search" onSubmitEditing={() => { onSøk(false); felt.current?.focus(); }} blurOnSubmit={false} keyboardAppearance={currentScheme()}
          autoCorrect={false} autoCapitalize="none" accessibilityLabel={plassholder}
          style={{ flex: 1, height: '100%', fontFamily: fonts.regular, fontSize: 16, color: colors.text }} />
        {tekst ? (
          <Pressable onPress={() => onEndre('')} accessibilityRole="button" accessibilityLabel="Tøm søket" hitSlop={8}
            style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: colors.card3, alignItems: 'center', justifyContent: 'center' }}>
            <RIkon navn="lukk" size={14} color={colors.dim} strek={2.2} />
          </Pressable>
        ) : null}
      </Glass>
      <Glass interaktiv rund={23} style={{ flexDirection: 'row', height: 46, alignItems: 'center', paddingHorizontal: 2 }}>
        <KapselKnapp ikon="forrige" etikett="Forrige treff" onPress={() => onSøk(true)} av={!tekst} bredde={40} />
        <KapselKnapp ikon="neste" etikett="Neste treff" onPress={() => onSøk(false)} av={!tekst} bredde={40} />
      </Glass>
      <RundGlass ikon="lukk" etikett="Lukk søket" onPress={onLukk} size={46} strek={2.2} />
    </GlassGruppe>
  );
}
