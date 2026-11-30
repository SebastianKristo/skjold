import { Platform } from 'react-native';
import { Slot } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { Skall } from '../../src/komponenter';
import { colors, currentScheme } from '../../src/theme';

/**
 * Fanene Hjem, Drive og Meg. På iPhone og iPad: systemets fanelinje (NativeTabs), som iOS 26 tegner i Liquid Glass og
 * krymper når du ruller (som i Skjold Bilder og Skjold Drive). På Android og web: bunnmeny, og skinne på brede skjermer.
 */
export default function Faner() {
  if (Platform.OS === 'ios') {
    return (
      <NativeTabs minimizeBehavior="onScrollDown" tintColor={colors.accent} unstable_nativeProps={{ colorScheme: currentScheme() }}>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Icon sf="house.fill" />
          <NativeTabs.Trigger.Label>Hjem</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="drive">
          <NativeTabs.Trigger.Icon sf="folder.fill" />
          <NativeTabs.Trigger.Label>Drive</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="meg">
          <NativeTabs.Trigger.Icon sf="person.crop.circle.fill" />
          <NativeTabs.Trigger.Label>Meg</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    );
  }
  return <Skall><Slot /></Skall>;
}
