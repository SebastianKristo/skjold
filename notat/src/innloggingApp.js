// Kobler innloggingslaget (innlogging.mjs) til nettleseren og appen. Ingen logikk her, bare hva laget får bruke.
import { lagInnlogging, demoInngang } from './innlogging.mjs';
import { platform, loggInnINettleser, nyInnlogging, finnViaSkjold, APP_SCHEME } from './native.js';
import { finnTjenesteUrl, finnRedirect, tolkFinnSvar } from './finnTjeneste.mjs';
import { chooseServer, lagreAdresser, erLokal, sokEtterNotat } from './server.js';

const plattform = window.Capacitor;
export const iAppen = !!plattform?.isNativePlatform?.();
const finnes = navn => !!plattform?.isPluginAvailable?.(navn);

// Lageret som deles mellom Skjold-appene på enheten (delt nøkkelring på iPhone og iPad, den delte
// innloggingsmodulen på Android), så Skjold-domenet bare skrives én gang. Tillegget «SkjoldDomene» legges inn når
// appen bygges og eies ikke av Notat. I dag har det bare «velg», som viser en egen dialog når ingenting er lagret.
// Appen kaller derfor «les» og «skriv» (samme nøkkel, skjold.installasjon.v1), og bruker bare sitt eget lager til
// tillegget har dem.
const delt = iAppen && finnes('SkjoldDomene') ? {
  les: async () => (await plattform.nativePromise('SkjoldDomene', 'les', {}))?.domene || '',
  skriv: domene => plattform.nativePromise('SkjoldDomene', 'skriv', { domene })
} : null;
// Enhetens sikre lager for tilgangen fra paringen (nøkkelring eller Keystore). Tillegget «SkjoldTilgang» finnes
// ikke ennå. Uten det holdes tilgangen bare i minnet, som før, og enheten må godkjennes på nytt ved oppstart.
const sikker = iAppen && finnes('SkjoldTilgang') ? {
  les: async () => (await plattform.nativePromise('SkjoldTilgang', 'les', {}))?.verdi || '',
  skriv: verdi => plattform.nativePromise('SkjoldTilgang', 'skriv', { verdi }),
  slett: () => plattform.nativePromise('SkjoldTilgang', 'slett', {})
} : null;

export const innlogging = lagInnlogging({
  plattform, iAppen, lager: localStorage, delt, sikker,
  hent: (...a) => fetch(...a),
  erSkjult: () => document.hidden,
  tidsavbrudd: ms => AbortSignal.timeout?.(ms),
  get ios() { return platform() === 'ios'; },
  vindu: { loggInn: loggInnINettleser, finn: finnViaSkjold, nyInnlogging, åpne: url => import('@capacitor/browser').then(({ Browser }) => Browser.open({ url })) },
  finn: { url: finnTjenesteUrl, redirect: finnRedirect, tolk: tolkFinnSvar, skjema: APP_SCHEME },
  server: { lagreAdresser, velg: chooseServer, erLokal, søk: sokEtterNotat }
});
// Hvor «Prøv demo» står: 'første-skjerm' (iPhone og iPad), 'ingen' (Android) eller 'som-før' (nett og Mac).
export const demo = () => demoInngang(platform());
// startØkt i App.jsx og sync.js leser enhetstilgangen herfra, som før.
window.studioDevice = innlogging.enhet;
