import { Platform } from "react-native";
import * as Haptics from "expo-haptics";

// Samme haptikk som Skjold Musikk (musikk/app/src/haptics.ts), tilpasset Finans.
// Android bruker telefonens egne effekter og følger systeminnstillingene. Ingen vibrasjonsmønstre.
const A = Haptics.AndroidHaptics;
const android = Platform.OS === "android";
const sdk = android ? Number(Platform.Version) : 0;
let teller = 0;
let sist = -Infinity;

function send(effect: Haptics.AndroidHaptics, ios?: () => Promise<void>) {
  if (!android && (Platform.OS !== "ios" || !ios)) return;
  teller++;
  const now = Date.now();
  // Ett signal om gangen, også når to hendelser kommer samtidig.
  if (now >= sist && now - sist < 42) return;
  sist = now;
  const result = android ? Haptics.performAndroidHapticsAsync(effect) : ios!();
  result.catch(() => undefined);
}

const light = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
const medium = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
const notify = (type: Haptics.NotificationFeedbackType) => () => Haptics.notificationAsync(type);
const tick = sdk >= 34 ? A.Segment_Tick : A.Clock_Tick;

/** Et valg, eller en terskel som er passert. */
export const select = () => send(tick, Haptics.selectionAsync);
/** Verdier som ruller forbi, for eksempel årshjulet. */
export const scrollTick = () => send(sdk >= 34 ? A.Segment_Frequent_Tick : A.Clock_Tick, Haptics.selectionAsync);
export const holdFeedback = () => send(A.Long_Press, medium);
export const dragStart = () => send(sdk >= 34 ? A.Drag_Start : A.Long_Press, light);
export const gestureEnd = () => send(sdk >= 30 ? A.Gesture_End : A.Context_Click);
export const toggleFeedback = (on: boolean) => send(sdk >= 34 ? (on ? A.Toggle_On : A.Toggle_Off) : tick, light);
export const success = () => send(sdk >= 30 ? A.Confirm : A.Context_Click, notify(Haptics.NotificationFeedbackType.Success));
export const warn = () => send(sdk >= 30 ? A.Reject : A.Long_Press, notify(Haptics.NotificationFeedbackType.Error));

export type Haptikk = "valg" | "bryter" | "ingen";

/**
 * Trykk på en knapp. Bare valg og brytere gir respons. Vanlige knapper og sideåpninger er stille,
 * og det samme er et valg som allerede er valgt. Sender handlingen sin egen respons, gjelder den.
 */
export function trykk(on: () => void, selected?: boolean, type: Haptikk = "valg") {
  const before = teller;
  on();
  if (teller !== before || selected === undefined || type === "ingen") return;
  if (type === "bryter") toggleFeedback(!selected);
  else if (!selected) select();
}

/** Feilmeldinger etter en handling. En tom tekst nullstiller uten respons. */
export const medFeil = (show: (text: string) => void) => (text: string) => {
  if (text) warn();
  show(text);
};
