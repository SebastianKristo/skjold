// PLASSHOLDER. Følger Skjold-OS/Studio/INNLOGGING.md punkt 11.
// Alt her venter på servertråden: hvordan adressene regnes ut fra Skjold-domenet,
// Glimts port, rutene hos Skjold og tjenestenavnet. Resten av innloggingslaget og
// skjermene leser bare herfra, så en endring gjøres i denne filen alene.
// En tom rute betyr at funksjonen mangler.

// Tjenestenavnet Glimt har hos Skjold OS.
export const TJENESTE = "glimt";

// Adressen til Skjold OS fra domenet brukeren skrev. Skrev brukeren Glimts port,
// byttes den til porten Skjold OS svarer på. Avgjøres av servertråden.
export const skjoldOS = (domene: string) =>
  "https://" + domene.replace(/:18686$/, ":8443");
// Glimt har ingen egen adresse for Skjold Cloud. Den er samme sted som Skjold OS.
export const skjoldCloud = skjoldOS;
// Glimts tjenesteadresse: samme vert som Skjold OS, med Glimts faste port.
export const tjeneste = (os: string) => os.replace(/:\d+$/, "") + ":18686";

export const ruter = {
  // F1: paring. Finnes hos Skjold OS i dag.
  parStart: "/api/pair-start",
  parHent: "/api/pair-claim",
  godkjenn: "/mobil/" + TJENESTE + "#pair-",
  // F8: kontroll av lagret tilgang.
  okt: "/session/" + TJENESTE,
  // F9: trekk tilgangen tilbake hos Skjold OS og på Glimt-tjenesten.
  F9: "/session/" + TJENESTE,
  F9Tjeneste: "/studio/logout",
  // Venter på ruter hos Skjold.
  F2: "",
  F3: "",
  F4: "",
  F6: "",
  F7: "",
};
