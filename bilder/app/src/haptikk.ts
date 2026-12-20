import { Platform } from 'react-native';
import * as ExpoHaptics from 'expo-haptics';

// Haptikk i Skjold Bilder. Samme API som expo-haptics (import { Haptics } from '…/haptikk'), men hvert dunk telles,
// så trykkflaten (components/Trykk.tsx) vet om knappen ga sitt eget og ikke legger et ekstra oppå. Ingenting på web.
const på = Platform.OS === 'ios' || Platform.OS === 'android';
let teller = 0;
let sist = 0;
const tell = (f: () => Promise<void>): Promise<void> => {
  teller++;
  sist = Date.now();
  return på ? f().catch(() => undefined) : Promise.resolve();
};

export const Haptics = {
  rulleTikk: () => tell(() => ExpoHaptics.performAndroidHapticsAsync(
    Number(Platform.Version) >= 34 ? ExpoHaptics.AndroidHaptics.Segment_Tick : ExpoHaptics.AndroidHaptics.Clock_Tick,
  )),
  ImpactFeedbackStyle: ExpoHaptics.ImpactFeedbackStyle,
  NotificationFeedbackType: ExpoHaptics.NotificationFeedbackType,
  impactAsync: (s?: ExpoHaptics.ImpactFeedbackStyle) => tell(() => ExpoHaptics.impactAsync(s)),
  notificationAsync: (t?: ExpoHaptics.NotificationFeedbackType) => tell(() => ExpoHaptics.notificationAsync(t)),
  selectionAsync: () => tell(() => ExpoHaptics.selectionAsync()),
};

/** Hvor mange dunk som er sendt så langt. */
export const hapticCount = () => teller;
/** Lett dunk fra trykkflaten, men ikke rett etter et annet dunk. */
export const autoTap = () => { if (Date.now() - sist > 60) void tell(() => ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light)); };
/** Kraftigere dunk (langt trykk). */
export const thud = () => { void tell(() => ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Medium)); };
