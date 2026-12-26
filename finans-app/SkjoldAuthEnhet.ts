import { AppState, Linking, NativeModules, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "./studioAccount";
import {
  InnloggingFeil,
  lagreDomene,
  hentDomene,
  parMedSkjold,
  type DeltLager,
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
      hentLaast: async (utsteder, url, valg) => {
        const { origin, pathname } = new URL(url);
        const hode = (valg.headers ?? {}) as Record<string, string>;
        const svar = await api.laast({
          ...utsteder,
          origin,
          path: pathname,
          ...(valg.method === "POST" ? { body: String(valg.body) } : {}),
          ...(hode.Authorization ? { token: hode.Authorization.replace(/^Bearer /, "") } : {}),
        });
        if (svar === "issuer") throw new InnloggingFeil("feil-kjennemerke");
        const { status, body } = JSON.parse(svar) as { status: number; body: string };
        return { ok: status >= 200 && status < 300, status, json: async () => JSON.parse(body) };
      },
      koble: (tjeneste, tilgang, konto, utsteder) =>
        api.useSkjoldDevice(tjeneste, tilgang, { id: konto }, utsteder).catch((feil) => {
          throw new InnloggingFeil(feil?.message === "issuer" ? "feil-kjennemerke" : "ingen-tilgang");
        }),
    },
    signal,
  );

// Appens eget lager for Skjold-domenet.
const lager: Lager = {
  les: (nokkel) => AsyncStorage.getItem(nokkel),
  skriv: (nokkel, verdi) => AsyncStorage.setItem(nokkel, verdi),
};
// Lageret Skjold-appene deler: nøkkelringgruppen på iPhone og iPad, og den felles
// modulen i mobil-start/sdk/android-login på Android. Finnes ikke på nett.
const delt: DeltLager =
  Platform.OS === "android"
    ? {
        les: async () => NativeModules.SkjoldPasskey.lesDomene(),
        skriv: async (domene) => NativeModules.SkjoldPasskey.lagreDomene(domene),
        leggInn: async (domene) => NativeModules.SkjoldPasskey.leggInnDomene(domene),
      }
    : { les: api.lesFellesDomene, skriv: api.lagreFellesDomene, leggInn: api.lagreFellesDomene };
export const lagretDomene = () => hentDomene(lager, delt);
export const velgDomene = (tekst: string) => lagreDomene(lager, tekst, delt);
