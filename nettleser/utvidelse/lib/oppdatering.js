// Ser etter ny versjon av Skjold Bifrost. Ren logikk (testet i test/oppdatering.test.js).
// Utvidelsen viser bare informasjon. Selve oppdateringen gjør skjold.cfg (chrome-koden), som har full tilgang.
// Reglene for versjon.json er de samme som i skjold.cfg (skjoldOppdatering.lesVersjonJson).

import { UTGIVELSE } from "./utgave.js";

export const VERSJON_URL = `https://github.com/SebastianKristo/skjold/releases/download/${UTGIVELSE}/versjon.json`;
export const SJEKK_HVERT_MINUTT = 24 * 60;
const PLATTFORMER = ["mac", "windows", "linux"];
const GYLDIG_VERSJON = /^\d{1,9}(\.\d{1,9}){0,3}$/;

// -1, 0 eller 1. «1.10» er nyere enn «1.9». Manglende ledd teller som 0.
export function sammenlignVersjoner(a, b) {
  const x = String(a).split(".").map((n) => parseInt(n, 10) || 0);
  const y = String(b).split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

// Lokale bygg har versjon 0.x (eller 0). De ser ikke etter oppdateringer av seg selv.
export const erLokaltBygg = (versjon) => !GYLDIG_VERSJON.test(String(versjon)) || parseInt(versjon, 10) === 0;

export function lesVersjonJson(tekst) {
  let d;
  try {
    d = typeof tekst === "string" ? JSON.parse(tekst) : tekst;
  } catch {
    throw new Error("Informasjonen om ny versjon er ikke gyldig JSON.");
  }
  if (!d || typeof d !== "object") throw new Error("Informasjonen om ny versjon er tom.");
  if (typeof d.versjon !== "string" || !GYLDIG_VERSJON.test(d.versjon)) {
    throw new Error("Informasjonen om ny versjon mangler et gyldig versjonsnummer.");
  }
  if (!d.filer || typeof d.filer !== "object") throw new Error("Informasjonen om ny versjon mangler filer.");
  const filer = {};
  for (const p of PLATTFORMER) {
    const navn = d.filer[p];
    if (navn === undefined) continue;
    if (typeof navn !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(navn)) {
      throw new Error(`Ugyldig filnavn for ${p} i informasjonen om ny versjon.`);
    }
    const sum = d.sha256 && d.sha256[p];
    if (typeof sum !== "string" || !/^[0-9a-f]{64}$/i.test(sum)) {
      throw new Error(`Mangler SHA-256 for ${p} i informasjonen om ny versjon.`);
    }
    filer[p] = navn;
  }
  return {
    versjon: d.versjon,
    bygget: typeof d.bygget === "string" ? d.bygget : "",
    firefox: typeof d.firefox === "string" ? d.firefox : "",
    filer,
  };
}

// runtime.getPlatformInfo().os › mac, windows eller linux.
export const plattformFor = (os) => ({ mac: "mac", win: "windows", linux: "linux" })[os] || null;

// Henter versjon.json og lager det som lagres i storage.local under «oppdatering».
// ny er null når denne versjonen er den nyeste, eller når det ikke finnes noen fil for plattformen.
export async function sjekkOppdatering({ hent, naa, plattform, tid = Date.now() }) {
  try {
    const svar = await hent(VERSJON_URL + "?t=" + tid, { cache: "no-store" });
    if (!svar.ok) throw new Error(`GitHub svarte ${svar.status}`);
    const info = lesVersjonJson(await svar.text());
    const nyere = sammenlignVersjoner(info.versjon, naa) > 0 && (!plattform || !!info.filer[plattform]);
    return { naa, ny: nyere ? info.versjon : null, firefox: info.firefox, bygget: info.bygget, sjekket: tid, feil: null };
  } catch (e) {
    return { naa, ny: null, sjekket: tid, feil: e && e.message ? e.message : String(e) };
  }
}
