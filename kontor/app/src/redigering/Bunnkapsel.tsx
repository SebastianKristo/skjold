import { useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from '../components/Trykk';
import { Glid } from '../bevegelse';
import { bunnForklaring, delTekst, erPå, type BunnKnapp, type Tilstander } from '../logikk/redigering';
import { colors, currentScheme } from '../theme';
import { T } from '../ui';
import { Glass, indreFlate } from './glass';
import { RIkon } from './ikoner';
import type { Deler } from './Ark';

export const BUNNKAPSEL_HØYDE = 46;

/**
 * Den flytende glasskapselen nederst på iPhone.
 *  - Presentasjon (ca. 366 pt): Nytt lysbilde, Oppsett, Bilde, Kamera, Ny kommentar, Tekstboks, Tabell, Figur og
 *    Sett inn. Ruller sidelengs når de ikke får plass.
 *  - Regneark (ca. 310 pt): arket («Ark1») | Søk | Filter | Fyllfarge | «…». Trykk på arket bytter til fanene: en stripe
 *    med arkene (det valgte lyst med gull tekst) og +. Langt trykk på en fane: Ark-arket (nytt navn, dupliser, slett).
 * Knapper motoren ikke kan bruke her, er dempet; et trykk forklarer hvorfor (`onDempet`).
 */
export function Bunnkapsel({ knapper, tilstander, evne, deler, faner, maksBredde, åpen, onKnapp, onDempet, onGåTil, onNyttArk, onArkValg }: {
  knapper: BunnKnapp[];
  tilstander: Tilstander;
  evne: { bro: boolean; mobil: boolean };
  /** Arkene i regnearket (navnene og det valgte), når motoren melder dem. */
  deler: Deler | null;
  /** Regneark: vis fanene i stedet for verktøyene. */
  faner: boolean;
  maksBredde: number;
  /** Knappen som har menyen sin åpen. */
  åpen?: string | null;
  onKnapp: (k: BunnKnapp) => void;
  onDempet: (forklaring: string) => void;
  onGåTil: (nr: number) => void;
  onNyttArk: () => void;
  onArkValg: () => void;
}) {
  const regneark = knapper[0]?.id === 'ark';
  const harByttet = useRef(false);
  if (faner) harByttet.current = true;
  // Fanene glir inn fra høyre, og verktøyene tilbake fra venstre.
  if (regneark && faner) return <Glid key="faner" retning={1}><Fanestripe deler={deler} maksBredde={maksBredde} onTilbake={() => onKnapp(knapper[0]!)} onGåTil={onGåTil} onNy={onNyttArk} onValg={onArkValg} /></Glid>;

  const knapp = (k: BunnKnapp) => {
    const forklaring = bunnForklaring(k, evne);
    const aktiv = åpen === k.id || (k.aktiv ? erPå(tilstander, k.aktiv) : false);
    return (
      <Pressable key={k.id} onPress={() => (forklaring ? onDempet(forklaring) : onKnapp(k))} accessibilityRole="button" accessibilityLabel={k.etikett}
        accessibilityHint={forklaring ?? undefined} accessibilityState={{ selected: aktiv, disabled: Boolean(forklaring) }} hitSlop={2}
        style={(s) => [{ width: 44, height: BUNNKAPSEL_HØYDE, alignItems: 'center', justifyContent: 'center', opacity: forklaring ? 0.35 : 1 }, s.pressed && { opacity: 0.6 }]}>
        <View style={[{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' }, aktiv && { backgroundColor: colors.accentSoft }]}>
          <RIkon navn={k.ikon} size={22} color={aktiv ? colors.accent : colors.text} />
        </View>
      </Pressable>
    );
  };

  if (regneark) {
    const [ark, ...resten] = knapper;
    return (
      <Glid key="verktøy" retning={-1} stille={!harByttet.current}>
      <Glass interaktiv rund={BUNNKAPSEL_HØYDE / 2} style={{ height: BUNNKAPSEL_HØYDE, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, alignSelf: 'center', maxWidth: maksBredde }}>
        <Pressable onPress={() => onKnapp(ark!)} accessibilityRole="button" accessibilityLabel={`Ark: ${delTekst('regneark', deler)}`} accessibilityHint="Viser arkfanene"
          style={(s) => [{ height: BUNNKAPSEL_HØYDE, flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 10, paddingRight: 12, maxWidth: 140 }, s.pressed && { opacity: 0.6 }]}>
          <RIkon navn="ark" size={21} color={colors.text} />
          <T size={15} weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>{delTekst('regneark', deler)}</T>
        </Pressable>
        <View style={{ width: StyleSheet.hairlineWidth, height: 24, backgroundColor: colors.lineStrong, marginRight: 4 }} />
        {resten.map(knapp)}
      </Glass>
      </Glid>
    );
  }
  return (
    <Glass interaktiv rund={BUNNKAPSEL_HØYDE / 2} style={{ height: BUNNKAPSEL_HØYDE, width: Math.min(366, maksBredde), alignSelf: 'center' }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 6, alignItems: 'center', flexGrow: 1, justifyContent: 'space-between' }}>
        {knapper.map(knapp)}
      </ScrollView>
    </Glass>
  );
}

/** Arkfanene i regnearket: ark-knappen (tilbake til verktøyene), fanene og +. */
function Fanestripe({ deler, maksBredde, onTilbake, onGåTil, onNy, onValg }: {
  deler: Deler | null; maksBredde: number; onTilbake: () => void; onGåTil: (nr: number) => void; onNy: () => void; onValg: () => void;
}) {
  const valgtFlate = currentScheme() === 'dark' ? '#f2f2ee' : '#ffffff';
  const navn = deler && deler.antall ? Array.from({ length: deler.antall }, (_, i) => deler.navn[i]?.trim() || `Ark${i + 1}`) : [];
  return (
    <Glass interaktiv rund={BUNNKAPSEL_HØYDE / 2} style={{ height: BUNNKAPSEL_HØYDE, width: maksBredde, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 }}>
      <Pressable onPress={onTilbake} accessibilityRole="button" accessibilityLabel="Tilbake til verktøyene" accessibilityState={{ selected: true }}
        style={(s) => [{ width: 44, height: BUNNKAPSEL_HØYDE, alignItems: 'center', justifyContent: 'center' }, s.pressed && { opacity: 0.6 }]}>
        <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft }}>
          <RIkon navn="ark" size={21} color={colors.accent} />
        </View>
      </Pressable>
      {navn.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ alignItems: 'center', gap: 4, paddingHorizontal: 4 }}>
          {navn.map((n, i) => {
            const valgt = deler?.valgt === i;
            return (
              <Pressable key={`${i}-${n}`} onPress={() => onGåTil(i)} onLongPress={() => { onGåTil(i); onValg(); }}
                accessibilityRole="tab" accessibilityLabel={n} accessibilityState={{ selected: valgt }} accessibilityHint="Hold inne for nytt navn, dupliser og slett"
                style={(s) => [{ height: 34, paddingHorizontal: 14, borderRadius: 17, justifyContent: 'center', backgroundColor: valgt ? valgtFlate : 'transparent' }, s.pressed && !valgt && { backgroundColor: indreFlate() }]}>
                <T size={14.5} weight="semibold" numberOfLines={1} color={valgt ? '#9a6f1f' : colors.text}>{n}</T>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <T size={13} color={colors.dim} style={{ flex: 1, marginHorizontal: 8 }} numberOfLines={2}>Arkene står nederst i regnearket.</T>
      )}
      <View style={{ width: StyleSheet.hairlineWidth, height: 24, backgroundColor: colors.lineStrong }} />
      <Pressable onPress={onNy} accessibilityRole="button" accessibilityLabel="Nytt ark" hitSlop={2}
        style={(s) => [{ width: 44, height: BUNNKAPSEL_HØYDE, alignItems: 'center', justifyContent: 'center' }, s.pressed && { opacity: 0.6 }]}>
        <RIkon navn="sett-inn" size={22} color={colors.text} strek={2} />
      </Pressable>
    </Glass>
  );
}
