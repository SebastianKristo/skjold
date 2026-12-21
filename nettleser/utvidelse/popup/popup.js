// Popupen: koble til Skjold Cloud, synkfrase, status og faner fra andre enheter.
import { visEnheter, tidSiden } from "../felles/faner.js";

const $ = (id) => document.getElementById(id);
const send = (type, mer = {}) => browser.runtime.sendMessage({ type, ...mer });

function vis(id) {
  for (const v of ["v-start", "v-venter", "v-frase", "v-klar"]) $(v).hidden = v !== id;
}

function feilTekst(el, tekst) {
  el.textContent = tekst || "";
  el.hidden = !tekst;
}

async function tegn() {
  const s = await browser.storage.local.get(null);
  const ny = s.oppdatering && s.oppdatering.ny;
  $("oppdatering").hidden = !ny;
  $("oppdatering-tekst").textContent = ny ? `Ny versjon ${ny} er klar` : "";
  $("konto").textContent = s.token && s.epost ? s.epost : "";

  if (!s.token) {
    if (s.kobling && s.kobling.kode) {
      $("kode").textContent = s.kobling.kode;
      return vis("v-venter");
    }
    feilTekst($("start-feil"), s.kobling && s.kobling.feil);
    if (!$("domene").value && s.skyBase?.startsWith("https://hjem.")) $("domene").value = s.skyBase.slice("https://hjem.".length);
    return vis("v-start");
  }

  if (!s.nokkel) {
    const forste = !!s.forsteEnhet;
    $("frase-tittel").textContent = forste ? "Velg synkfrase" : "Skriv synkfrasen";
    $("frase-tekst").textContent = forste
      ? "Synkfrasen krypterer alt på denne enheten før det sendes. Skjold kan ikke lese den og kan ikke finne den igjen. Skriv den ned. Du trenger den på hver ny enhet."
      : "Skriv den samme synkfrasen som du valgte på den første enheten.";
    $("frase2").hidden = !forste;
    $("frase2").required = forste;
    return vis("v-frase");
  }

  const st = s.status || {};
  $("status-tekst").textContent = st.holder
    ? "Synker …"
    : st.sist ? `Sist synket ${tidSiden(st.sist)}` : "Ikke synket ennå";
  feilTekst($("status-feil"), st.feil);
  const andre = (s.andreFaner || []).filter((e) => e.faner.length);
  $("ingen-faner").hidden = andre.length > 0;
  visEnheter($("enheter"), andre, (url) => {
    browser.tabs.create({ url });
    window.close();
  });
  vis("v-klar");
}

$("koble").addEventListener("click", async () => {
  $("koble").disabled = true;
  try {
    await send("koble", { domene: $("domene").value.trim() });
  } catch (e) {
    feilTekst($("start-feil"), e.message || "Får ikke kontakt med Skjold Cloud");
  } finally {
    $("koble").disabled = false;
  }
});

$("avbryt").addEventListener("click", () => send("avbryt-kobling"));

$("frase-skjema").addEventListener("submit", async (e) => {
  e.preventDefault();
  const frase = $("frase").value;
  if (!$("frase2").hidden && frase !== $("frase2").value) {
    return feilTekst($("frase-feil"), "Frasene er ikke like.");
  }
  feilTekst($("frase-feil"), "");
  $("frase-knapp").disabled = true;
  $("frase-knapp").textContent = "Lager nøkkel …";
  try {
    await send("frase", { frase });
    $("frase").value = $("frase2").value = "";
  } catch (err) {
    feilTekst($("frase-feil"), err.message);
  } finally {
    $("frase-knapp").disabled = false;
    $("frase-knapp").textContent = "Lagre";
  }
});

$("synk").addEventListener("click", () => send("synk"));

$("oppdater").addEventListener("click", async () => {
  await send("oppdater");
  window.close();
});

// confirm() virker ikke i popuper i Firefox. Derfor to trykk.
let bekreft = false;
$("koble-fra").addEventListener("click", async () => {
  if (!bekreft) {
    bekreft = true;
    $("koble-fra").textContent = "Trykk igjen for å koble fra (bokmerker og historikk blir liggende her)";
    return;
  }
  await send("koble-fra");
});

browser.storage.onChanged.addListener(() => tegn());
tegn();
