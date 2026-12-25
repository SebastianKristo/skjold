import { AppState, Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import Storage from "@react-native-async-storage/async-storage";
import { lagInnlogging } from "./Innlogging";

// Kobler innloggingslaget til enheten: nettverk, lager og om appen er fremme.
export const innlogging = lagInnlogging({
  fetch: (...a) => fetch(...a),
  lager: {
    hent: (k) => Storage.getItem(k),
    sett: (k, v) => Storage.setItem(k, v),
  },
  // Tilgangen ligger i enhetens nøkkelring. Nettutgaven har ikke noe sikkert lager og må pares på nytt.
  sikker:
    Platform.OS === "web"
      ? undefined
      : {
          hent: (k) => SecureStore.getItemAsync(k),
          sett: (k, v) => SecureStore.setItemAsync(k, v),
          slett: (k) => SecureStore.deleteItemAsync(k),
        },
  aktiv: () => AppState.currentState === "active",
  vent: (ms) => new Promise((r) => setTimeout(r, ms)),
  naa: () => Date.now(),
});
