import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

// Små vibrasjoner på iPhone og Android (ingenting på web). Feil fra systemet ignoreres.
const on = Platform.OS === 'ios' || Platform.OS === 'android';
const safe = (p: () => Promise<void>) => { if (on) p().catch(() => undefined); };

/** Vanlig knappetrykk: spill/pause, neste, ikonknapper. */
export const tap = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
/** Noe «klikker på plass»: meny åpnes, sang fjernes. */
export const thud = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
/** Valg endres: avkrysning, faner, brytere, chips. */
export const select = () => safe(() => Haptics.selectionAsync());
/** Noe lyktes: lagret, lagt til, sang gjenkjent. */
export const success = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
/** Noe gikk galt. */
export const warn = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
