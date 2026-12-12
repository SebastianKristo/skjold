import { Platform } from 'react-native';
import { Slot } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { Skall } from '../../src/komponenter';
import { colors, currentScheme } from '../../src/theme';

/**
 * Fanene Hjem, Ny og Åpne, og Søk som en egen rund knapp til høyre (kontoen ligger bak profilbildet øverst). Delt og
 * Favoritter er valg på Hjem. På iPhone og iPad: systemets fanelinje (NativeTabs), som iOS 26 tegner i Liquid Glass
 * og krymper når du ruller. Søk har rollen «search», så iOS 26 legger den i sin egen glassknapp ved siden av linja.
 * Ingen av fanene har automatisk innrykk øverst: gløden går helt opp bak statuslinjen, og skjermene legger selv inn
 * plassen. På Android og web: bunnmeny, og skinne på brede skjermer.
 */
export default function Faner() {
  if (Platform.OS === 'ios') {
    return (
      // sidebarAdaptable: fanelinja kan bli sidepanel der det er plass (iPad, Mac, brettbar iPhone utbrettet), som Apple
      // anbefaler. Systemet bytter selv når vinduet endrer bredde, uten å miste sidene du har åpne.
      <NativeTabs minimizeBehavior="onScrollDown" sidebarAdaptable tintColor={colors.accent} unstable_nativeProps={{ colorScheme: currentScheme() }}>
        <NativeTabs.Trigger name="index" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf="house.fill" />
          <NativeTabs.Trigger.Label>Hjem</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="maler" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf="plus.circle.fill" />
          <NativeTabs.Trigger.Label>Ny</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="drive">
          <NativeTabs.Trigger.Icon sf="folder.fill" />
          <NativeTabs.Trigger.Label>Åpne</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="sok" role="search" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf="magnifyingglass" />
          <NativeTabs.Trigger.Label>Søk</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    );
  }
  return <Skall><Slot /></Skall>;
}
