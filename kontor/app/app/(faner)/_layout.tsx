import { Slot } from 'expo-router';
import { NativeTabs } from 'expo-router/unstable-native-tabs';
import { useUtløptØkt } from '../../src/hooks';
import { Skall } from '../../src/komponenter';
import { colors, fonts } from '../../src/theme';
import { SYSTEMFANER } from '../../src/ui';

/**
 * Fanene Hjem, Ny, Åpne og Søk (kontoen ligger bak profilbildet øverst). Delt og Favoritter er valg på Hjem.
 *
 * iPhone med iOS 26: systemets fanelinje (NativeTabs), slik Apple vil ha det. Den er ekte Liquid Glass, krymper når du
 * ruller nedover, og Søk står som en egen rund knapp til høyre (systemets søkefane). Ikonene er Skjolds egne
 * (assets/faner, laget av scripts/faneikoner.mjs) og tegnes som maler, så den valgte fanen blir gull. Innholdet ruller
 * under linja; skjermene får høyden dens med i den nederste kanten (useSafeAreaInsets).
 *
 * Eldre iOS, Android og web: vår egen fanelinje (Skall i src/komponenter.tsx). iPad og brede skjermer: sidestolpen
 * (BredSkall i src/bred.tsx), fordi den har kontoen, Skjold-apper, Hjelp og Innstillinger, som systemets sidestolpe ikke
 * har plass til.
 */
export default function Faner() {
  if (SYSTEMFANER) return <Systemfaner />;
  return <Skall><Slot /></Skall>;
}

function Systemfaner() {
  useUtløptØkt(false);
  return (
    <NativeTabs
      tintColor={colors.accent}
      minimizeBehavior="onScrollDown"
      labelStyle={{ fontFamily: fonts.medium, fontSize: 10.5 }}
    >
      <NativeTabs.Trigger name="index" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Label>Hjem</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={require('../../assets/faner/hjem.png')} renderingMode="template" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="maler" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Label>Ny</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={require('../../assets/faner/nyfil.png')} renderingMode="template" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="drive" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Label>Åpne</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon src={require('../../assets/faner/mappe.png')} renderingMode="template" />
      </NativeTabs.Trigger>
      {/* Systemets søkefane: egen knapp i glass til høyre, med systemets eget søkeikon. Søkefeltet er vårt eget (sok.tsx). */}
      <NativeTabs.Trigger name="sok" role="search" disableAutomaticSearchActivation disableAutomaticContentInsets>
        <NativeTabs.Trigger.Label>Søk</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
