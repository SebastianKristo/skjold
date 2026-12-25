import { AppState, Linking } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "./studioAccount";
import {
  InnloggingFeil,
  lagreDomene,
  lesDomene,
  parMedSkjold,
  type Lager,
  type Paring,
} from "./SkjoldAuth";

// Kobler innloggingslaget til enheten: nett, nettleser og sikker lagring.
// Skjermen gir bare måten koden vises på.
export const par = (
  domene: string,
  skjerm: Pick<Paring, "visKode" | "tilstand">,
  signal: AbortSignal,
) =>
  parMedSkjold(
    domene,
    {
      ...skjerm,
      hent: (url, valg) => fetch(url, valg as RequestInit),
      na: () => Date.now(),
      vent: (ms) => new Promise((ferdig) => setTimeout(ferdig, ms)),
      aktiv: () => AppState.currentState === "active",
      apne: (url) => Linking.openURL(url),
      koble: (tjeneste, tilgang, konto) =>
        api.useSkjoldDevice(tjeneste, tilgang, { id: konto }).catch(() => {
          throw new InnloggingFeil("ingen-tilgang");
        }),
    },
    signal,
  );

// Lageret for Skjold-domenet. I dag appens eget lager på enheten.
// Delt nøkkelring (iPhone, iPad) og delt innloggingsmodul (Android) mangler i Finans.
const lager: Lager = {
  les: (nokkel) => AsyncStorage.getItem(nokkel),
  skriv: (nokkel, verdi) => AsyncStorage.setItem(nokkel, verdi),
};
export const lagretDomene = () => lesDomene(lager);
export const velgDomene = (tekst: string) => lagreDomene(lager, tekst);
