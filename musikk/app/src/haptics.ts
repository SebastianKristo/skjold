import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

// Små vibrasjoner på iPhone og Android (ingenting på web). Feil fra systemet ignoreres.
const on = Platform.OS === 'ios' || Platform.OS === 'android';
let teller = 0;
let sist = 0;
const safe = (p: () => Promise<void>) => { teller++; sist = Date.now(); if (on) p().catch(() => undefined); };
/** Hvor mange dunk som er sendt (Trykk.tsx ser om knappen ga sitt eget dunk). */
export const hapticCount = () => teller;
/** Lett dunk fra trykkflaten, men ikke rett etter et annet dunk. */
export const autoTap = () => { if (Date.now() - sist > 60) safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)); };

/** Vanlig knappetrykk: spill/pause, neste, ikonknapper. */
export const tap = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
/** Noe «klikker på plass»: meny åpnes, sang fjernes. */
export const thud = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
/** Valg endres: avkrysning, faner, brytere, chips. */
export const select = () => safe(() => Haptics.selectionAsync());
/** Noe lyktes: lagret, lagt til, sang gjenkjent. */
export const success = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
/** Noe fjernes (sveip for å slette, ta ut av køen). */
export const warning = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
/** Noe gikk galt. */
export const warn = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
