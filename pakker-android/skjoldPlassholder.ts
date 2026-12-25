// PLASSHOLDER. Everything here waits for the server thread of Skjold OS:
// how addresses follow from the Skjold domain, the port of the app service,
// the routes and the service name. See Skjold-OS/Studio/INNLOGGING.md,
// point 11. The rest of the sign-in layer and the screens read addresses and
// routes from this file only, so a change from the server is made here.
// An empty route means the function is listed as "mangler".

// Service name sent to Skjold OS when pairing.
export const tjeneste = "pakker";

// Skjold OS: the domain as the user wrote it.
export const skjoldOS = (domene: string) => "https://" + domene;
// Skjold Cloud: this app has no separate address for it today.
export const skjoldCloud = skjoldOS;
// The app service: same host, fixed port.
export const tjenesteport = 18787;
export const apptjeneste = (domene: string) =>
  "https://" + domene.replace(/:\d+$/, "") + ":" + tjenesteport;

export const ruter = {
  // F1, pairing. On Skjold OS.
  F1: {
    start: "/api/pair-start",
    godkjenn: (ref: string) => "/mobil/Pakker#pair-" + ref,
    hent: "/api/pair-claim",
  },
  // Not offered by Skjold OS yet.
  F2: "",
  F3: "",
  F4: "",
  F6: "",
  F7: "",
  // F9. On Skjold OS, then on the app service.
  F9: { metode: "DELETE", sti: "/session/" + tjeneste },
  F9tjeneste: "/studio/logout",
  // Profile of the signed-in account. On the app service.
  profil: "/studio/me",
};
