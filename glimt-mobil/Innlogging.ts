// Innloggingslaget for Skjold Glimt. Følger Skjold-OS/Studio/INNLOGGING.md.
// Alle kall mot Skjold og egen Glimt-server ved innlogging ligger her.
// Laget har ingen farger, tekster eller oppsett. Skjermene viser tilstandene og feilene.
// Koder, bevis og tilgang skal aldri logges.
// Adresseregler, porter og Skjold-ruter ligger bare i InnloggingPlassholder.ts.
import {
  TJENESTE,
  ruter,
  skjoldOS,
  tjeneste,
} from "./InnloggingPlassholder.ts";

export const KONTRAKT = "0.4";

export type Tilstand =
  | "ingen-server"
  | "klar"
  | "venter"
  | "krever-engangskode"
  | "innlogget"
  | "utlogget";
export type Feil =
  | "avslatt"
  | "utlopt"
  | "feil-kode"
  | "ingen-kontakt"
  | "ingen-tilgang"
  | "for-mange"
  | "ugyldig-adresse"
  | "ugyldig-svar"
  | "lagring-feilet";
export class InnloggingFeil extends Error {
  kode: Feil;
  constructor(kode: Feil) {
    super(kode);
    this.kode = kode;
  }
}

// Brukeren eller appen stoppet innloggingen. Det er ikke en feil.
export class Avbrutt extends Error {}

// Hvor hver funksjon i kontrakten ligger i Glimt i dag, og hvilken rute den kaller.
export type Plass = "appen" | "nettleser" | "mangler" | "gjelder-ikke";
const venter = (rute: string): { plass: Plass; rute: string } =>
  rute ? { plass: "appen", rute } : { plass: "mangler", rute: "" };
export const funksjoner: Record<string, { plass: Plass; rute: string }> = {
  F1: {
    plass: "nettleser",
    rute: [ruter.parStart, ruter.godkjenn, ruter.parHent].join(", "),
  },
  F2: venter(ruter.F2),
  F3: venter(ruter.F3),
  F4: venter(ruter.F4),
  F5: { plass: "appen", rute: "" },
  F6: venter(ruter.F6),
  F7: venter(ruter.F7),
  F8: { plass: "appen", rute: ruter.okt },
  F9: {
    plass: "appen",
    rute: [ruter.F9, ruter.F9Tjeneste, "/api/enhet/ut"].join(", "),
  },
  V1: {
    plass: "nettleser",
    rute: "/api/health, /api/auth/skjold/start, /api/enhet/bytt",
  },
  V2: { plass: "gjelder-ikke", rute: "" },
  V3: { plass: "appen", rute: "" },
};

export type Paring = {
  domene: string;
  os: string;
  code: string;
  proof: string;
  ref: string;
  deadline: number;
};
// kilde sier hvor tilgangen kom fra, og dermed hvor den trekkes tilbake.
export type Tilgang = {
  base: string;
  token: string;
  os: string;
  kilde: "skjold" | "lokal";
};
export type Miljo = {
  fetch: typeof fetch;
  lager: {
    hent(nokkel: string): Promise<string | null>;
    sett(nokkel: string, verdi: string): Promise<void>;
  };
  // Lageret Skjold-appene deler på enheten. Bare domenet ligger der.
  delt?: {
    hent(nokkel: string): Promise<string | null>;
    sett(nokkel: string, verdi: string): Promise<void>;
  };
  // Enhetens sikre lager (nøkkelring, Keystore). Tilgangen ligger bare der.
  sikker?: {
    hent(nokkel: string): Promise<string | null>;
    sett(nokkel: string, verdi: string): Promise<void>;
    slett(nokkel: string): Promise<void>;
  };
  aktiv(): boolean;
  vent(ms: number): Promise<void>;
  naa(): number;
};

const SKJOLD = "glimt.skjold";
const LOKAL = "glimt.lokal";
// Nøkkelen Skjold-appene deler i dag. Verdien er domenet slik brukeren skrev det.
const DELT = "skjold.installasjon.v1";
const TILGANG = "glimt.tilgang.v1";
const FRIST = 180000;

export function lagInnlogging(m: Miljo) {
  let tilstand: Tilstand = "ingen-server";

  function domene(tekst: string) {
    const h = tekst
      .trim()
      .replace(/^https:\/\//i, "")
      .replace(/\/$/, "");
    if (!/^(?:[a-z0-9-]+\.)+[a-z0-9-]+(?::\d{1,5})?$/i.test(h))
      throw new InnloggingFeil("ugyldig-adresse");
    return h.toLowerCase();
  }
  async function kall(
    url: string,
    body: object | null,
    signal?: AbortSignal,
    bearer = "",
    method = body ? "POST" : "GET",
  ) {
    let r: Response;
    try {
      r = await m.fetch(url, {
        method,
        body: body ? JSON.stringify(body) : undefined,
        headers: {
          "Content-Type": "application/json",
          ...(bearer ? { Authorization: "Bearer " + bearer } : {}),
        },
        credentials: "omit",
        redirect: "error",
        signal,
      });
    } catch {
      if (signal?.aborted) throw new Avbrutt();
      throw new InnloggingFeil("ingen-kontakt");
    }
    if (r.redirected) throw new InnloggingFeil("ugyldig-svar");
    return r;
  }
  async function svar(r: Response) {
    try {
      return await r.json();
    } catch {
      throw new InnloggingFeil("ugyldig-svar");
    }
  }

  // Appen har én verdi for Skjold-domenet. Det delte lageret leses først,
  // så domenet bare skrives i den første Skjold-appen på enheten.
  async function lagret() {
    let skjold = "";
    try {
      skjold = (await m.delt?.hent(DELT)) || "";
    } catch {}
    if (!skjold) skjold = (await m.lager.hent(SKJOLD)) || "";
    let lokal = (await m.lager.hent(LOKAL)) || "";
    if (!skjold && !lokal) {
      // Eldre versjoner av Glimt lagret begge i samme felt.
      const gammel = (await m.lager.hent("glimt.host")) || "";
      if (gammel && (await m.lager.hent("glimt.own"))) lokal = gammel;
      else skjold = gammel;
    }
    if (skjold && tilstand === "ingen-server") tilstand = "klar";
    return { skjold, lokal };
  }
  async function huskDomene(d: string) {
    try {
      await m.lager.sett(SKJOLD, d);
      await m.delt?.sett(DELT, d);
    } catch {
      throw new InnloggingFeil("lagring-feilet");
    }
  }
  async function huskTilgang(t: Tilgang) {
    if (!m.sikker) return;
    try {
      await m.sikker.sett(TILGANG, JSON.stringify(t));
    } catch {
      throw new InnloggingFeil("lagring-feilet");
    }
  }
  // F8: fortsett med tilgangen fra enhetens sikre lager, hvis den fortsatt gjelder.
  async function gjenoppta(signal?: AbortSignal): Promise<Tilgang | null> {
    if (!m.sikker) return null;
    let t: Tilgang;
    try {
      t = JSON.parse((await m.sikker.hent(TILGANG)) || "null");
    } catch {
      return null;
    }
    if (
      !t ||
      typeof t.token !== "string" ||
      !/^https:\/\//.test(String(t.base)) ||
      (t.kilde !== "skjold" && t.kilde !== "lokal")
    )
      return null;
    if (t.kilde === "skjold") {
      const r = await kall(t.os + ruter.okt, null, signal, t.token);
      if (r.status === 401) {
        await m.sikker.slett(TILGANG).catch(() => {});
        return null;
      }
    }
    tilstand = "innlogget";
    return t;
  }

  // F1 og F5: start paring mot Skjold-domenet brukeren har oppgitt.
  async function startSkjold(tekst: string, signal?: AbortSignal): Promise<Paring> {
    const d = domene(tekst);
    const os = skjoldOS(d);
    tilstand = "klar";
    const r = await kall(os + ruter.parStart, { app: TJENESTE }, signal);
    if (!r.ok)
      throw new InnloggingFeil(
        r.status === 429
          ? "for-mange"
          : r.status === 400 || r.status === 401 || r.status === 403
            ? "ingen-tilgang"
            : "ingen-kontakt",
      );
    const { code, proof, ref } = await svar(r);
    if (
      !/^\d{6}$/.test(code) ||
      !/^[a-f0-9]{64}$/.test(proof) ||
      !/^[a-f0-9]{32}$/.test(ref)
    )
      throw new InnloggingFeil("ugyldig-svar");
    // F5: domenet er bekreftet av serveren og huskes for alle Skjold-appene.
    await huskDomene(d);
    tilstand = "venter";
    return { domene: d, os, code, proof, ref, deadline: m.naa() + FRIST };
  }
  // Bare referansen hører hjemme i lenken.
  const godkjenningslenke = (p: Paring) =>
    p.os + ruter.godkjenn + p.ref;
  async function ventSkjold(p: Paring, signal?: AbortSignal): Promise<Tilgang> {
    try {
      while (!signal?.aborted && m.naa() < p.deadline) {
        await m.vent(1800);
        if (!m.aktiv() || signal?.aborted) continue;
        const r = await kall(
          p.os + ruter.parHent,
          { ref: p.ref, proof: p.proof },
          signal,
        );
        if (r.status === 202) continue;
        if (!r.ok)
          throw new InnloggingFeil(
            r.status === 401
              ? "utlopt"
              : r.status === 404
                ? "avslatt"
                : r.status === 403
                  ? "ingen-tilgang"
                  : r.status === 429
                    ? "for-mange"
                    : "ingen-kontakt",
          );
        const grant = await svar(r);
        if (grant.app !== TJENESTE || !/^skm_[a-f0-9]{64}$/.test(grant.token))
          throw new InnloggingFeil("ugyldig-svar");
        const t: Tilgang = {
          base: tjeneste(p.os),
          token: String(grant.token),
          os: p.os,
          kilde: "skjold",
        };
        await huskTilgang(t);
        tilstand = "innlogget";
        return t;
      }
      if (signal?.aborted) throw new Avbrutt();
      throw new InnloggingFeil("utlopt");
    } catch (e) {
      tilstand = "klar";
      throw e;
    }
  }

  // V1: egen Glimt-server. Innloggingen skjer i nettleseren og gir en engangskode.
  async function startLokal(tekst: string, signal?: AbortSignal) {
    const d = domene(tekst);
    const base = "https://" + d;
    const r = await kall(base + "/api/health", null, signal);
    if (!r.ok || (await svar(r)).app !== "glimt")
      throw new InnloggingFeil("ingen-kontakt");
    try {
      await m.lager.sett(LOKAL, d);
    } catch {
      throw new InnloggingFeil("lagring-feilet");
    }
    tilstand = "krever-engangskode";
    return { base, lenke: base + "/api/auth/skjold/start?til=/enhet.html" };
  }
  async function byttLokal(
    base: string,
    kode: string,
    signal?: AbortSignal,
  ): Promise<Tilgang> {
    const r = await kall(
      base + "/api/enhet/bytt",
      { code: kode.trim().toLowerCase() },
      signal,
    );
    if (!r.ok)
      throw new InnloggingFeil(
        r.status === 401
          ? "feil-kode"
          : r.status === 403
            ? "ingen-tilgang"
            : r.status === 429
              ? "for-mange"
              : "ingen-kontakt",
      );
    const token = (await svar(r)).token;
    if (!token || typeof token !== "string")
      throw new InnloggingFeil("ugyldig-svar");
    const t: Tilgang = { base, token, os: "", kilde: "lokal" };
    await huskTilgang(t);
    tilstand = "innlogget";
    return t;
  }

  // F9: trekk tilgangen tilbake hos Skjold og på Glimt-serveren.
  // Enheten glemmer tilgangen uansett svar.
  async function loggUt(t: Tilgang) {
    tilstand = "utlogget";
    await m.sikker?.slett(TILGANG).catch(() => {});
    const forsok = (url: string, method: string, body: object | null) =>
      kall(url, body, undefined, t.token, method).catch(() => {});
    if (t.kilde === "skjold") {
      await forsok(t.os + ruter.F9, "DELETE", null);
      await forsok(t.base + ruter.F9Tjeneste, "POST", null);
    } else await forsok(t.base + "/api/enhet/ut", "POST", {});
  }

  return {
    tilstand: () => tilstand,
    domene,
    lagret,
    gjenoppta,
    startSkjold,
    godkjenningslenke,
    ventSkjold,
    startLokal,
    byttLokal,
    loggUt,
  };
}
export type Innlogging = ReturnType<typeof lagInnlogging>;
