// Innloggingslaget for Skjold Finans. Følger Skjold-OS/Studio/INNLOGGING.md.
// Alle kall mot Skjold og mot Finans-serveren går gjennom denne filen.
// Her finnes ingen farger, tekster eller oppsett. Skjermene eier dem.
// Koder, bevis og tilgang logges aldri.
export const kontrakt = "0.4";

import {
  delefrist,
  domenenokkel,
  idag,
  kanDeles,
  lokalAdresse,
  paring,
  ruter,
  skjoldOS,
  tjeneste as tjenesteadresse,
  tillit,
  tjenestenavn as app,
} from "./SkjoldPlassholder.ts";
import { kortKjennemerke, utstederFraPem, type Utsteder } from "./kjennemerke.ts";

export type Tilstand =
  | "ingen-server"
  | "klar"
  | "venter"
  | "krever-engangskode"
  | "innlogget"
  | "utlogget";
// De ni første er kontraktens feil. Resten er appens egne tillegg.
export const feilkoder = [
  "avslatt",
  "utlopt",
  "feil-kode",
  "ingen-kontakt",
  "ingen-tilgang",
  "for-mange",
  "ugyldig-adresse",
  "ugyldig-svar",
  "lagring-feilet",
  "ikke-stottet",
  "slatt-av",
  "ikke-pa-enheten",
  "feil-kjennemerke",
  "ingen-tjeneste",
] as const;
export type Feilkode = (typeof feilkoder)[number];
export class InnloggingFeil extends Error {
  kode: Feilkode;
  constructor(kode: Feilkode) {
    super(kode);
    this.kode = kode;
  }
}

export type Plass = "app" | "systemvindu" | "mangler" | "gjelder-ikke";
// Hvor hver funksjon i kontrakten ligger i Finans i dag, og hvilken rute den kaller.
// Tom plassholder betyr at funksjonen mangler.
const venter = (id: keyof typeof ruter) => ({ plass: "mangler" as Plass, rute: ruter[id] });
export const funksjoner: Record<string, { plass: Plass; rute: string }> = {
  F1: { plass: "systemvindu", rute: idag.F1 },
  F2: venter("F2"),
  F3: venter("F3"),
  F4: venter("F4"),
  F5: { plass: "app", rute: "hentDomene() og lagreDomene(), delt nøkkel " + domenenokkel },
  F6: venter("F6"),
  F7: venter("F7"),
  F8: { plass: "app", rute: idag.F8 },
  F9: { plass: "app", rute: idag.F9 },
  V1: { plass: "systemvindu", rute: idag.V1 },
  V2: { plass: "gjelder-ikke", rute: "" },
  V3: { plass: "app", rute: "ingen kall, lokale demodata" },
};

function adresse(tekst: string) {
  const verdi = tekst.trim();
  if (!/^(?:https:\/\/)?[a-z0-9.-]+(?::[0-9]{1,5})?\/?$/i.test(verdi))
    throw new InnloggingFeil("ugyldig-adresse");
  let url: URL;
  try {
    url = new URL(/^https:/i.test(verdi) ? verdi : "https://" + verdi);
  } catch {
    throw new InnloggingFeil("ugyldig-adresse");
  }
  if (!url.hostname || url.port === "0") throw new InnloggingFeil("ugyldig-adresse");
  return url.origin;
}
// F5: domenet til Skjold OS-installasjonen brukeren hører til. Ingen fast adresse.
export const skjoldDomene = adresse;
// Skjold-domenet lagres ett sted og skrives én gang. Bare domenet deles mellom
// Skjold-appene, aldri tilgang, økter eller passord.
export type Lager = {
  les(nokkel: string): Promise<string | null>;
  skriv(nokkel: string, verdi: string): Promise<void>;
};
// Gir lagret domene med https:// foran, eller tom tekst når ingenting er lagret.
export async function lesDomene(lager: Lager): Promise<string> {
  try {
    const lagret = await lager.les(domenenokkel);
    if (lagret) return skjoldDomene(lagret);
  } catch {}
  return "";
}
// Lageret Skjold-appene på enheten deler. Bare domenet ligger der.
export type DeltLager = {
  // Tom tekst: ingen app på enheten kjenner domenet.
  les(): Promise<string>;
  // Det brukeren skriver. false: verdien kan ikke deles, og appen beholder den selv.
  skriv(domene: string): Promise<boolean>;
  // Det appen hadde fra før. Skal aldri vinne over et domene brukeren har skrevet i en annen app.
  leggInn(domene: string): Promise<boolean>;
};
// Feil og sen svartid i det delte lageret vises aldri. null = ukjent.
async function stille<T>(kall: () => Promise<T>, frist: number): Promise<T | null> {
  let klokke: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      kall(),
      new Promise<null>((ferdig) => (klokke = setTimeout(() => ferdig(null), frist))),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(klokke);
  }
}
const uten = (domene: string) => domene.replace(/^https:\/\//, "");
// F5: domenet appen skal bruke ved neste innlogging, eller tom tekst når det må spørres.
// Har en annen Skjold-app et nyere domene, gjelder det. En lagret økt røres aldri.
export async function hentDomene(lager: Lager, delt: DeltLager, frist = delefrist): Promise<string> {
  const [eget, felles] = await Promise.all([lesDomene(lager), stille(() => delt.les(), frist)]);
  // En adresse med port eller IP er valgt for denne appen og kan ikke komme fra de andre.
  if (eget && !kanDeles(eget)) return eget;
  if (felles && kanDeles(felles)) {
    const domene = "https://" + felles;
    if (domene !== eget) await lager.skriv(domenenokkel, felles).catch(() => {});
    return domene;
  }
  // Tomt, ikke ukjent: appens eget domene legges der for de andre appene.
  if (eget && felles === "") await stille(() => delt.leggInn(uten(eget)), frist);
  return eget;
}
// F5: lagrer domenet slik brukeren skrev det, også for de andre Skjold-appene når det kan deles.
export async function lagreDomene(lager: Lager, tekst: string, delt?: DeltLager, frist = delefrist): Promise<string> {
  const domene = skjoldDomene(tekst);
  try {
    await lager.skriv(domenenokkel, uten(domene));
  } catch {
    throw new InnloggingFeil("lagring-feilet");
  }
  if (delt && kanDeles(domene)) await stille(() => delt.skriv(uten(domene)), frist);
  return domene;
}
// V1: adressen til Finans-serveren. Et annet begrep enn Skjold-domenet.
export const egenServer = adresse;

type Svar = { ok: boolean; status: number; redirected?: boolean; json(): Promise<any>; text?(): Promise<string> };
export type Paring = {
  hent(url: string, valg: Record<string, unknown>): Promise<Svar>;
  // Som hent, men godtar bare en server med sertifikat fra denne utstederen.
  // Kaster InnloggingFeil("feil-kjennemerke") før noe er sendt hvis den er en annen.
  hentLaast(utsteder: Utsteder, url: string, valg: Record<string, unknown>): Promise<Svar>;
  na(): number;
  vent(ms: number): Promise<void>;
  // Appen er i forgrunnen.
  aktiv(): boolean;
  // Skjermen viser koden og svarer true når brukeren vil åpne Skjold OS.
  // kjennemerke er tomt når serveren ikke har egen utsteder eller adressen er offentlig.
  visKode(kode: string, domene: string, kjennemerke: string): Promise<boolean>;
  apne(url: string): Promise<unknown>;
  // Lagrer tilgangen, og utstederen den er låst til, i enhetens sikre lager.
  koble(tjeneste: string, tilgang: string, konto: string, utsteder: Utsteder | null): Promise<void>;
  tilstand?(tilstand: Tilstand): void;
};

// Statuskodene fra kontraktens punkt 8.
function fraStatus(status: number): Feilkode {
  if (status === 401) return "utlopt";
  if (status === 400 || status === 403) return "ingen-tilgang";
  if (status === 429) return "for-mange";
  return "avslatt";
}

async function hentSvar(d: Paring, laas: Utsteder | null, url: string, valg: Record<string, unknown>, signal: AbortSignal) {
  const alle = { credentials: "omit", redirect: "error", signal, ...valg };
  try {
    return await (laas ? d.hentLaast(laas, url, alle) : d.hent(url, alle));
  } catch (feil) {
    throw feil instanceof InnloggingFeil ? feil : new InnloggingFeil("ingen-kontakt");
  }
}

async function kall(d: Paring, laas: Utsteder | null, url: string, valg: Record<string, unknown>, signal: AbortSignal) {
  const svar = await hentSvar(d, laas, url, valg, signal);
  if (!svar.ok || svar.redirected) throw new InnloggingFeil(fraStatus(svar.status));
  if (svar.status === 202) return null;
  try {
    return await svar.json();
  } catch {
    throw new InnloggingFeil("ugyldig-svar");
  }
}

// Utstederen til en lokal installasjon. null: offentlig adresse, eller ingen egen utsteder (404).
// Hentes med enhetens vanlige sertifikatkontroll. Kjenner ikke enheten utstederen fra før,
// stopper det her som «ingen kontakt». Første tillit til en ukjent utsteder er ikke avklart
// med Skjold OS, og appen godtar aldri et ukjent sertifikat på egen hånd.
async function hentUtsteder(d: Paring, base: string, signal: AbortSignal): Promise<Utsteder | null> {
  if (!lokalAdresse(base)) return null;
  const svar = await hentSvar(d, null, base + tillit.utsteder, {}, signal);
  if (svar.status === 404) return null;
  if (!svar.ok || svar.redirected || !svar.text) throw new InnloggingFeil("ugyldig-svar");
  try {
    return utstederFraPem(await svar.text());
  } catch {
    throw new InnloggingFeil("ugyldig-svar");
  }
}
// Adressen tilgangen skal sendes til. Den må være en ren HTTPS-adresse.
function finnTjeneste(domene: string, adresser: any) {
  const valgt = tjenesteadresse(domene, adresser);
  if (valgt === "") throw new InnloggingFeil("ingen-tjeneste");
  if (typeof valgt !== "string" || !/^https:\/\//i.test(valgt)) throw new InnloggingFeil("ugyldig-svar");
  try {
    return adresse(valgt);
  } catch {
    throw new InnloggingFeil("ugyldig-svar");
  }
}
// Kjennemerket i svarene fra paringen må være det appen regnet ut selv.
function sjekkTillit(laas: Utsteder | null, trust: any) {
  if (trust != null && laas && trust.pin !== laas.pin) throw new InnloggingFeil("feil-kjennemerke");
}

const post = (d: Paring, laas: Utsteder | null, base: string, steg: "start" | "hent", felt: Record<string, string>, signal: AbortSignal) =>
  kall(d, laas, base + paring[steg], { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(felt) }, signal);

// F1: paring med Skjold OS. Brukeren godkjenner på Skjold-domenet.
export async function parMedSkjold(domene: string, d: Paring, signal: AbortSignal): Promise<"innlogget" | "avbrutt"> {
  const valgt = skjoldDomene(domene);
  const base = skjoldOS(valgt);
  try {
    const funnet = await hentUtsteder(d, base, signal);
    if (signal.aborted) return "avbrutt";
    const start = await post(d, funnet, base, "start", { app }, signal);
    sjekkTillit(funnet, start?.trust);
    // Oppgir ikke serveren et kjennemerke, låses det ikke, og ingenting vises.
    const laas = start?.trust == null ? null : funnet;
    const { code, proof, ref } = start ?? {};
    if (!/^[0-9]{6}$/.test(code) || !/^[a-f0-9]{64}$/.test(proof) || !/^[a-f0-9]{32}$/.test(ref))
      throw new InnloggingFeil("ugyldig-svar");
    const slutt = d.na() + paring.frist;
    if (signal.aborted || !(await d.visKode(code, base, laas ? kortKjennemerke(laas.pin) : "")) || signal.aborted) return "avbrutt";
    await d.apne(base + paring.godkjenning(ref));
    d.tilstand?.("venter");
    while (d.na() < slutt && !signal.aborted) {
      await d.vent(1800);
      if (!d.aktiv() || signal.aborted) continue;
      const svar = await post(d, laas, base, "hent", { ref, proof }, signal);
      if (!svar) continue;
      sjekkTillit(laas, svar.trust);
      if (svar.app !== app || !/^skm_[a-f0-9]{64}$/.test(svar.token)) throw new InnloggingFeil("ugyldig-svar");
      const tjeneste = finnTjeneste(valgt, svar.addresses);
      // Låsen gjelder installasjonens egen utsteder. En offentlig adresse har vanlig sertifikatkontroll.
      const tjenestelaas = lokalAdresse(tjeneste) ? laas : null;
      const konto = await kall(d, tjenestelaas, tjeneste + paring.konto, { headers: { Authorization: "Bearer " + svar.token } }, signal);
      if (typeof konto?.id !== "string" || !konto.id) throw new InnloggingFeil("ingen-tilgang");
      if (signal.aborted) return "avbrutt";
      try {
        await d.koble(tjeneste, svar.token, konto.id, tjenestelaas);
      } catch (feil) {
        if (feil instanceof InnloggingFeil && feil.kode === "feil-kjennemerke") throw feil;
        throw new InnloggingFeil("lagring-feilet");
      }
      d.tilstand?.("innlogget");
      return "innlogget";
    }
    if (signal.aborted) return "avbrutt";
    throw new InnloggingFeil("utlopt");
  } catch (feil) {
    if (signal.aborted) return "avbrutt";
    throw feil instanceof InnloggingFeil ? feil : new InnloggingFeil("ingen-kontakt");
  }
}

// Kallet inn i appens innfødte modul. Den eier den sikre lagringen og økten.
export type Modul = (handling: string, felt: Record<string, string>) => Promise<string>;

// Oversetter svarene fra den innfødte modulen til kontraktens tilstander og feil.
export function fraModul(svar: string): Tilstand | Feilkode | "avbrutt" {
  const kart: Record<string, Tilstand | Feilkode | "avbrutt"> = {
    connected: "innlogget",
    none: "utlogget",
    cancelled: "avbrutt",
    forbidden: "ingen-tilgang",
    expired: "utlopt",
    offline: "ingen-kontakt",
    invalid: "ugyldig-svar",
    unsupported: "ikke-stottet",
    ready: "klar",
    disabled: "slatt-av",
    issuer: "feil-kjennemerke",
  };
  return kart[svar] ?? "ugyldig-svar";
}

// V1: finnes Finans-serveren, og tilbyr den Skjold-innlogging?
export async function finnEgenServer(modul: Modul, tekst: string): Promise<Tilstand | Feilkode | "avbrutt"> {
  if (!tekst.trim()) return "ingen-server";
  let origin: string;
  try {
    origin = egenServer(tekst);
  } catch {
    return "ugyldig-adresse";
  }
  try {
    return fraModul(await modul("discover", { origin }));
  } catch {
    return "ingen-kontakt";
  }
}
// V1: innlogging mot Finans-serveren i systemets innloggingsvindu (PKCE).
export async function loggInnEgen(modul: Modul, tekst: string) {
  let origin: string;
  try {
    origin = egenServer(tekst);
  } catch {
    return "ugyldig-adresse" as const;
  }
  return fraModul(await modul("skjold", { origin }));
}
// Ligger det en økt i enhetens sikre lager?
export const harLagretOkt = async (modul: Modul) => (await modul("sessionStatus", {})) === "stored";
// F8: fortsetter med økten som ligger i enhetens sikre lager.
export const fortsett = async (modul: Modul) => fraModul(await modul("session", {}));
// Adressen appen er koblet til nå.
export const tilkobletServer = (modul: Modul) => modul("origin", {}).catch(() => "");
// F9: sletter tilgangen på enheten og trekker den tilbake på serveren.
export async function loggUt(modul: Modul): Promise<"utlogget" | "utlogget-lokalt" | "feilet"> {
  const svar = await modul("logout", {});
  return svar === "none" ? "utlogget" : svar === "revocation" ? "utlogget-lokalt" : "feilet";
}
