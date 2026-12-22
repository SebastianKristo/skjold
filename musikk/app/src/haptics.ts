import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

const A = Haptics.AndroidHaptics;
const android = Platform.OS === 'android';
const sdk = android ? Number(Platform.Version) : 0;
let teller = 0;
let sist = -Infinity;

// Bruk telefonens egne effekter og systeminnstillinger. Ingen vibrasjonsmønstre på Android.
function send(effect: Haptics.AndroidHaptics, ios?: () => Promise<void>) {
  if (!android && (Platform.OS !== 'ios' || !ios)) return;
  teller++;
  const now = Date.now();
  if (android && now >= sist && now - sist < 42) return;
  sist = now;
  const result = android ? Haptics.performAndroidHapticsAsync(effect) : ios!();
  result.catch(() => undefined);
}

export const hapticCount = () => teller;
const light = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
const medium = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
const tick = sdk >= 34 ? A.Segment_Tick : A.Clock_Tick;

// Android gir respons på kontroller og valg, men ikke på hver åpning av en side.
export function autoTap(tab = false) {
  if (android) { if (tab) select(); }
  else if (Date.now() - sist > 60) tap();
}
export const tap = () => send(A.Virtual_Key, light);
export const thud = () => send(A.Context_Click, medium);
export const holdFeedback = () => send(A.Long_Press, medium);
export const select = () => send(tick, Haptics.selectionAsync);
export const scrollTick = () => send(sdk >= 34 ? A.Segment_Frequent_Tick : A.Clock_Tick, Haptics.selectionAsync);
export const dragStart = () => send(sdk >= 34 ? A.Drag_Start : A.Long_Press, medium);
export const toggleFeedback = (on: boolean) => send(sdk >= 34 ? (on ? A.Toggle_On : A.Toggle_Off) : tick, light);
export const success = () => send(sdk >= 30 ? A.Confirm : A.Context_Click, () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
export const warning = () => send(A.Context_Click, () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
export const warn = () => send(sdk >= 30 ? A.Reject : A.Long_Press, () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
export const gestureEnd = () => send(sdk >= 30 ? A.Gesture_End : A.Context_Click);
export const gestureTick = () => send(tick);
