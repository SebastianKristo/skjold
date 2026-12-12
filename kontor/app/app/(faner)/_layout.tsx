import { Platform } from 'react-native';
import { Slot } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { Skall } from '../../src/komponenter';
import { colors, currentScheme } from '../../src/theme';

/**
 * Fanene Nylige, Delt og Bla gjennom (kontoen ligger bak profilbildet på Nylige). På iPhone og iPad: systemets fanelinje (NativeTabs), som iOS 26 tegner i Liquid Glass og
 * krymper når du ruller (som i Skjold Bilder og Skjold Drive). Nylige har ikke automatisk innrykk øverst: fargeflaten går helt opp
 * bak statuslinjen, og skjermen legger selv inn plassen til statuslinjen. På Android og web: bunnmeny, og skinne på brede skjermer.
 */
export default function Faner() {
  if (Platform.OS === 'ios') {
    return (
      // sidebarAdaptable: fanelinja kan bli sidepanel der det er plass (iPad, Mac, brettbar iPhone utbrettet), som Apple
      // anbefaler. Systemet bytter selv når vinduet endrer bredde, uten å miste sidene du har åpne.
      <NativeTabs minimizeBehavior="onScrollDown" sidebarAdaptable tintColor={colors.accent} unstable_nativeProps={{ colorScheme: currentScheme() }}>
        <NativeTabs.Trigger name="index" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf="clock.fill" />
          <NativeTabs.Trigger.Label>Nylige</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="delt">
          <NativeTabs.Trigger.Icon sf="person.2.fill" />
          <NativeTabs.Trigger.Label>Delt</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="drive">
          <NativeTabs.Trigger.Icon sf="folder.fill" />
          <NativeTabs.Trigger.Label>Bla gjennom</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    );
  }
  return <Skall><Slot /></Skall>;
}
