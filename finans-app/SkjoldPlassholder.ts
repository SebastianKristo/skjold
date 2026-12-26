// PLASSHOLDER
// Alt som venter på servertråden for Skjold Cloud ligger i denne filen, og bare her:
// regelen fra domene til adresser, appens tjenesteadresse og port, Skjold-rutene og
// tjenestenavnet. Resten av innloggingslaget og skjermene leser herfra.
// Når servertråden er klar, rettes verdiene her uten at skjermene røres.
// Følger Skjold-OS/Studio/INNLOGGING.md punkt 11.

// Appens navn hos Skjold OS.
export const tjenestenavn = "finans";
// Navnet i adressen til godkjenningssiden.
const sidenavn = "Finans";
// Delt lager for Skjold-domenet. Verdien er domenet slik brukeren skrev det.
export const domenenokkel = "skjold.installasjon.v1";

// Gruppen de andre Skjold-appene på enheten leser domenet fra, har bare plass til rene
// domenenavn. Adresser med port og IP-adresser blir i appen.
export const kanDeles = (domene: string) => {
  const vert = domene.replace(/^https:\/\//, "");
  return vert.length <= 248 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(vert);
};
// Så lenge appen venter på det delte lageret før det regnes som ukjent.
export const delefrist = 2000;

// Fra Skjold-domenet (https://vert[:port]) til adressene appen bruker.
// Finans bruker domenet uendret for Skjold OS og Skjold Cloud.
export const skjoldOS = (domene: string) => domene;
export const skjoldCloud = (domene: string) => domene;
// Adressen til appens tjeneste kommer i svaret fra paringen (OS-001): local på hjemmenettet,
// external utenfra. Tom tekst betyr at adressen ikke finnes. Appen gjetter ikke på en annen.
// Bare eldre servere mangler feltet. Der svarer tjenesten på samme vert, på fast port.
const tjenesteport = 18586;
export const tjeneste = (domene: string, adresser?: { local?: unknown; external?: unknown } | null) => {
  if (adresser == null) return domene.replace(/:\d+$/, "") + ":" + tjenesteport;
  const { local, external } = adresser;
  return (lokalAdresse(domene) ? local || external : external || local) || "";
};

// Paringen (F1) finnes hos Skjold OS i dag.
export const paring = {
  start: "/api/pair-start",
  hent: "/api/pair-claim",
  godkjenning: (referanse: string) => "/mobil/" + sidenavn + "#pair-" + referanse,
  konto: "/api/me",
  // Paringen utløper etter så mange millisekunder. Appen teller selv.
  frist: 180000,
};

// Kjennemerket til installasjonens egen sertifikatutsteder. Utstederen hentes som PEM.
// info gir samme kjennemerke som feltet trust i svarene fra paringen, og brukes ikke i dag.
export const tillit = { info: "/api/trust", utsteder: "/skjold-ca.crt" };
// Adressene der appen låser seg til utstederen: skjold.local og de private nettene serveren
// kan utstede sertifikat for. Alle andre adresser har vanlig sertifikatkontroll.
export const lokalAdresse = (domene: string) => {
  const vert = domene.toLowerCase().replace(/^https:\/\//, "").replace(/[:/].*$/, "");
  if (vert === "skjold.local") return true;
  const tall = vert.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)?.slice(1).map(Number);
  if (!tall || tall.some((n) => n > 255)) return false;
  const [a, b] = tall;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
};

// Ruter hos Skjold for valgene som skal inn i appen. Tom = funksjonen mangler.
export const ruter: Record<"F2" | "F3" | "F4" | "F6" | "F7" | "F9", string> = {
  F2: "",
  F3: "",
  F4: "",
  F6: "",
  F7: "",
  // DELETE med tilgangen fra paringen. Tilgangen ligger i den innfødte modulen,
  // som i dag logger ut via Finans-serveren. Kalles ikke herfra ennå.
  F9: "/session/" + tjenestenavn,
};

// Rutene den innfødte modulen kaller i dag, til tabellen over funksjonene.
export const idag = {
  F1: "POST <Skjold-domene>" + paring.start + ", godkjenning på /mobil/" + sidenavn + ", POST " + paring.hent,
  F8: "lagret økt i enhetens sikre lager, GET <server>/finans/api/auth/session",
  F9: "POST <server>/finans/api/auth/logout. Planlagt: DELETE <Skjold-domene>" + ruter.F9,
  V1: "GET <Finans-server>/api/discovery, /api/auth/skjold/start, /api/auth/token",
};
