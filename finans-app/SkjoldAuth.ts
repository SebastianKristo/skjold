// Innloggingslaget for Skjold Finans. Følger Skjold-OS/Studio/INNLOGGING.md.
// Alle kall mot Skjold og mot Finans-serveren går gjennom denne filen.
// Her finnes ingen farger, tekster eller oppsett. Skjermene eier dem.
// Koder, bevis og tilgang logges aldri.
export const kontrakt = "0.4";

import {
  domenenokkel,
  idag,
  paring,
  ruter,
  skjoldOS,
  tjeneste as tjenesteadresse,
  tjenestenavn as app,
} from "./SkjoldPlassholder.ts";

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
  F5: { plass: "app", rute: "lesDomene() og lagreDomene(), delt nøkkel " + domenenokkel },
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
// F5: lagrer domenet slik brukeren skrev det.
export async function lagreDomene(lager: Lager, tekst: string): Promise<string> {
  const domene = skjoldDomene(tekst);
  try {
    await lager.skriv(domenenokkel, domene.replace(/^https:\/\//, ""));
  } catch {
    throw new InnloggingFeil("lagring-feilet");
  }
  return domene;
}
// V1: adressen til Finans-serveren. Et annet begrep enn Skjold-domenet.
export const egenServer = adresse;

type Svar = { ok: boolean; status: number; redirected?: boolean; json(): Promise<any> };
export type Paring = {
  hent(url: string, valg: Record<string, unknown>): Promise<Svar>;
  na(): number;
  vent(ms: number): Promise<void>;
  // Appen er i forgrunnen.
  aktiv(): boolean;
  // Skjermen viser koden og svarer true når brukeren vil åpne Skjold OS.
  visKode(kode: string, domene: string): Promise<boolean>;
  apne(url: string): Promise<unknown>;
  // Lagrer tilgangen i enhetens sikre lager.
  koble(tjeneste: string, tilgang: string, konto: string): Promise<void>;
  tilstand?(tilstand: Tilstand): void;
};

// Statuskodene fra kontraktens punkt 8.
function fraStatus(status: number): Feilkode {
  if (status === 401) return "utlopt";
  if (status === 400 || status === 403) return "ingen-tilgang";
  if (status === 429) return "for-mange";
  return "avslatt";
}

async function kall(d: Paring, url: string, valg: Record<string, unknown>, signal: AbortSignal) {
  let svar: Svar;
  try {
    svar = await d.hent(url, { credentials: "omit", redirect: "error", signal, ...valg });
  } catch {
    throw new InnloggingFeil("ingen-kontakt");
  }
  if (!svar.ok || svar.redirected) throw new InnloggingFeil(fraStatus(svar.status));
  if (svar.status === 202) return null;
  try {
    return await svar.json();
  } catch {
    throw new InnloggingFeil("ugyldig-svar");
  }
}

const post = (d: Paring, base: string, steg: "start" | "hent", felt: Record<string, string>, signal: AbortSignal) =>
  kall(d, base + paring[steg], { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(felt) }, signal);

// F1: paring med Skjold OS. Brukeren godkjenner på Skjold-domenet.
export async function parMedSkjold(domene: string, d: Paring, signal: AbortSignal): Promise<"innlogget" | "avbrutt"> {
  const valgt = skjoldDomene(domene);
  const base = skjoldOS(valgt);
  const tjeneste = tjenesteadresse(valgt);
  try {
    const start = await post(d, base, "start", { app }, signal);
    const { code, proof, ref } = start ?? {};
    if (!/^[0-9]{6}$/.test(code) || !/^[a-f0-9]{64}$/.test(proof) || !/^[a-f0-9]{32}$/.test(ref))
      throw new InnloggingFeil("ugyldig-svar");
    const slutt = d.na() + paring.frist;
    if (signal.aborted || !(await d.visKode(code, base)) || signal.aborted) return "avbrutt";
    await d.apne(base + paring.godkjenning(ref));
    d.tilstand?.("venter");
    while (d.na() < slutt && !signal.aborted) {
      await d.vent(1800);
      if (!d.aktiv() || signal.aborted) continue;
      const svar = await post(d, base, "hent", { ref, proof }, signal);
      if (!svar) continue;
      if (svar.app !== app || !/^skm_[a-f0-9]{64}$/.test(svar.token)) throw new InnloggingFeil("ugyldig-svar");
      const konto = await kall(d, tjeneste + paring.konto, { headers: { Authorization: "Bearer " + svar.token } }, signal);
      if (typeof konto?.id !== "string" || !konto.id) throw new InnloggingFeil("ingen-tilgang");
      if (signal.aborted) return "avbrutt";
      try {
        await d.koble(tjeneste, svar.token, konto.id);
      } catch {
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
