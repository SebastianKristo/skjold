// Felles for velkomsten (Velkomst.jsx), innloggingen (Auth.jsx) og rammen (Onboarding.jsx).
// start: skjermen innloggingen åpner på. åpneSky: «Finn din Skjold Cloud». åpneVelkomst: tilbake til første skjerm.
// harVelkomst: plattformen har velkomsten (appen og smal nettskjerm). Der står «Prøv demo» bare på velkomsten.
import { createContext } from 'react';
export const InngangKontekst = createContext({ start: 'valg', harVelkomst: false, åpneSky: null, åpneVelkomst: null });
