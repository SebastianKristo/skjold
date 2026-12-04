// Utskrift i mobilappene: skriver ut det appvisningen (WebView) viser, med systemets utskriftsvindu.
// Der kan brukeren også lagre som PDF (Android: «Lagre som PDF», iPhone/iPad: del-knappen i forhåndsvisningen).
import { registerPlugin } from '@capacitor/core';
export const Utskrift = registerPlugin('Utskrift');
