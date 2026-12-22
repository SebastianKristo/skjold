import { Platform } from 'react-native';
import * as Expo from 'expo-haptics';

const A = Expo.AndroidHaptics;
const android = Platform.OS === 'android';
const sdk = android ? Number(Platform.Version) : 0;
const valg = sdk >= 34 ? A.Segment_Tick : A.Clock_Tick;
let teller = 0;
let sist = -Infinity;

// Tell også undertrykte signaler så Trykk ikke legger et ekstra klikk oppå.
async function send(effekt: Expo.AndroidHaptics, ios?: () => Promise<void>) {
  if (!android && (Platform.OS !== 'ios' || !ios)) return;
  teller++;
  const nå = Date.now();
  if (android && nå >= sist && nå - sist < 42) return;
  sist = nå;
  try {
    if (android) await Expo.performAndroidHapticsAsync(effekt);
    else await ios?.();
  } catch { /* Haptikk er valgfritt. */ }
}

export const Haptics = {
  ImpactFeedbackStyle: Expo.ImpactFeedbackStyle,
  NotificationFeedbackType: Expo.NotificationFeedbackType,
  impactAsync: (s?: Expo.ImpactFeedbackStyle) => send(A.Context_Click, () => Expo.impactAsync(s)),
  notificationAsync: (t = Expo.NotificationFeedbackType.Success) => {
    const effekt = t === Expo.NotificationFeedbackType.Error ? (sdk >= 30 ? A.Reject : A.Long_Press)
      : t === Expo.NotificationFeedbackType.Success && sdk >= 30 ? A.Confirm : A.Context_Click;
    return send(effekt, () => Expo.notificationAsync(t));
  },
  rulleTikk: () => send(valg),
  selectionAsync: () => send(valg, Expo.selectionAsync),
};

export const hapticCount = () => teller;
export function autoTap(fane = false) {
  if (android) {
    if (fane) void send(valg);
  } else if (Date.now() - sist > 60) {
    void send(A.Virtual_Key, () => Expo.impactAsync(Expo.ImpactFeedbackStyle.Light));
  }
}
export const holdFeedback = () => void send(A.Long_Press, () => Expo.impactAsync(Expo.ImpactFeedbackStyle.Medium));
export const dragStart = () => void send(sdk >= 34 ? A.Drag_Start : A.Long_Press);
export const gestureTick = () => void send(valg);
export const toggleFeedback = (på: boolean) => void send(sdk >= 34 ? (på ? A.Toggle_On : A.Toggle_Off) : valg);
