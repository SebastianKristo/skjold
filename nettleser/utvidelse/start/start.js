// Ny fane: søk med Google, snarveier (mest besøkte sider), Skjold-tjenestene og faner fra de andre enhetene.
import { visEnheter } from "../felles/faner.js";
import { GOOGLE_FORSLAG, tolkGoogle, slaSammen, husk, glem } from "../lib/forslag.js";
import { sjekkHvaErNytt, visHvaErNytt } from "./hva-er-nytt.js";

const $ = (id) => document.getElementById(id);
const el = (tag, attr = {}, ...barn) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attr)) e.setAttribute(k, v);
  for (const b of barn) e.append(b);
  return e;
};

// Ser det ut som en adresse, åpner vi den. Ellers søker vi med Google.
const erAdresse = (q) => /^[a-z]+:\/\//i.test(q) || /^[^\s/]+\.[a-z]{2,}(\/\S*)?$/i.test(q);
// hvordan: "" = vanlig søk, "ki" = Googles AI-modus, "lykken" = rett til første treff.
async function ga(q, hvordan = "") {
  q = q.trim();
  if (!q) return;
  if (!hvordan && erAdresse(q)) { location.href = /^[a-z]+:\/\//i.test(q) ? q : "https://" + q; return; }
  await huskSok(q);
  const ekstra = hvordan === "ki" ? "&udm=50" : hvordan === "lykken" ? "&btnI=1" : "";
  location.href = "https://www.google.com/search?q=" + encodeURIComponent(q) + ekstra;
}
$("kiModus").addEventListener("mousedown", (e) => e.preventDefault());
$("kiModus").addEventListener("click", () => ga($("q").value || "", "ki"));

$("sok").addEventListener("submit", (e) => {
  e.preventDefault();
  const valgt = valgtForslag();
  if (valgt) velg(valgt); else ga($("q").value, kiStart ? "ki" : "");
});

// ---------- forslag under søkefeltet (Google + historikk) ----------
const felt = $("q"), liste = $("forslag");
let forslag = [], markert = -1, kontroll = null, teller = 0;

async function tidligereSok() {
  try { return (await browser.storage.local.get("sokehistorikk")).sokehistorikk || []; } catch { return []; }
}
async function huskSok(q) {
  try { await browser.storage.local.set({ sokehistorikk: husk(await tidligereSok(), q) }); } catch { /* ok */ }
}
async function hentGoogle(q, signal) {
  try {
    const r = await fetch(GOOGLE_FORSLAG + encodeURIComponent(q), { signal, credentials: "omit" });
    if (!r.ok) return [];
    return tolkGoogle(await r.json());
  } catch { return []; }
}
async function hentSider(q) {
  try {
    const s = await browser.history.search({ text: q, startTime: 0, maxResults: 30 });
    return s.sort((a, b) => (b.visitCount || 0) - (a.visitCount || 0));
  } catch { return []; }
}

const IKON = {
  klokke: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4v4h4"/><path d="M12 8v4l3 2"/></svg>',
  lupe: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
  kryss: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};
const svg = (kode) => { const s = document.createElement("span"); s.className = "ikon"; s.innerHTML = kode; return s; };

function tegn() {
  liste.replaceChildren();
  forslag.forEach((f, i) => {
    const li = el("li", { role: "option", id: "forslag-" + i, class: "f-" + f.type, "aria-selected": String(i === markert) });
    if (f.type === "ting" && f.bilde) {
      const bilde = el("img", { class: "bilde", src: f.bilde, alt: "", referrerpolicy: "no-referrer" });
      bilde.addEventListener("error", () => bilde.replaceWith(svg(IKON.lupe)));
      li.append(bilde);
    } else li.append(svg(f.type === "forslag" || f.type === "ting" ? IKON.lupe : IKON.klokke));
    if (f.type === "ting") {
      const t = el("span", { class: "tekst" }, el("span", { class: "tittel" }, f.tittel));
      if (f.beskrivelse) t.append(el("span", { class: "beskrivelse" }, f.beskrivelse));
      li.append(t);
      li.addEventListener("mousedown", (e) => { e.preventDefault(); velg(f); });
      li.addEventListener("mousemove", () => { if (markert !== i) { markert = i; marker(); } });
      liste.append(li);
      return;
    }
    const tekst = el("span", { class: "tekst" });
    const q = felt.value.trim();
    // Som hos Google: det du har skrevet står vanlig, resten av forslaget står i fet skrift.
    if (f.type !== "side" && q && f.tekst.toLocaleLowerCase("nb").startsWith(q.toLocaleLowerCase("nb"))) {
      tekst.append(f.tekst.slice(0, q.length), el("b", {}, f.tekst.slice(q.length)));
    } else tekst.append(f.tekst);
    li.append(tekst);
    if (f.type === "side") {
      let vert = f.url;
      try { vert = new URL(f.url).hostname.replace(/^www\./, ""); } catch { /* ok */ }
      li.append(el("span", { class: "vert" }, vert));
    }
    if (f.type === "tidligere") {
      const fjern = el("button", { type: "button", class: "fjern", title: "Fjern fra historikken", "aria-label": "Fjern " + f.tekst });
      fjern.append(svg(IKON.kryss));
      fjern.addEventListener("mousedown", async (e) => {
        e.preventDefault(); e.stopPropagation();
        await browser.storage.local.set({ sokehistorikk: glem(await tidligereSok(), f.tekst) });
        oppdaterForslag();
      });
      li.append(fjern);
    }
    li.addEventListener("mousedown", (e) => { e.preventDefault(); velg(f); });
    li.addEventListener("mousemove", () => { if (markert !== i) { markert = i; marker(); } });
    liste.append(li);
  });
  const apen = forslag.length > 0 && document.activeElement === felt;
  $("sok").classList.toggle("apen", apen);
  felt.setAttribute("aria-expanded", String(apen));
}
function marker() {
  [...liste.children].forEach((li, i) => li.setAttribute("aria-selected", String(i === markert)));
  if (markert >= 0) felt.setAttribute("aria-activedescendant", "forslag-" + markert);
  else felt.removeAttribute("aria-activedescendant");
}
function lukk() { forslag = []; markert = -1; tegn(); }
const erApen = () => $("sok").classList.contains("apen");
const valgtForslag = () => (markert >= 0 && erApen() ? forslag[markert] : null);
function velg(f) {
  if (f.type === "side") { location.href = f.url; return; }
  felt.value = f.tekst;
  ga(f.tekst);
}

let skrevet = "";
async function oppdaterForslag() {
  const q = felt.value;
  skrevet = q;
  const nr = ++teller;
  if (kontroll) kontroll.abort();
  kontroll = new AbortController();
  const tidligere = await tidligereSok();
  const [sider, google] = q.trim() ? await Promise.all([hentSider(q.trim()), hentGoogle(q.trim(), kontroll.signal)]) : [[], []];
  if (nr !== teller) return;
  forslag = slaSammen({ q, tidligere, sider, google });
  markert = -1;
  tegn();
}
let vent = null;
felt.addEventListener("input", () => { clearTimeout(vent); vent = setTimeout(oppdaterForslag, 90); });
felt.addEventListener("focus", oppdaterForslag);
felt.addEventListener("blur", () => setTimeout(lukk, 0));
felt.addEventListener("keydown", (e) => {
  if (!erApen() && (e.key === "ArrowDown" || e.key === "ArrowUp")) { oppdaterForslag(); return; }
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const n = forslag.length;
    markert = e.key === "ArrowDown" ? (markert + 1 >= n ? -1 : markert + 1) : (markert <= -1 ? n - 1 : markert - 1);
    // Som hos Google: feltet viser forslaget du står på. Går du forbi siste, kommer det du skrev tilbake.
    felt.value = markert >= 0 && forslag[markert].type !== "side" ? forslag[markert].tekst : skrevet;
    marker();
  } else if (e.key === "Escape" && erApen()) {
    e.preventDefault(); e.stopPropagation();
    felt.value = skrevet; lukk();
  }
});

// Snarveiene: de mest besøkte sidene. Ikonet er det nettleseren allerede har lagret (ingen oppslag på nettet).
// Sju i bredden. Er det flere, viser vi seks og «Vis flere».
let visAlle = false;
async function snarveier() {
  let sider = [];
  try {
    sider = await browser.topSites.get({ includeFavicon: true, limit: 14, onePerDomain: true });
  } catch {
    // Chromium: get() tar ingen valg og gir ikke ikoner. Ikonene hentes fra nettleserens eget lager (_favicon).
    try {
      sider = (await browser.topSites.get()).slice(0, 14).map((s) => ({
        ...s, favicon: browser.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(s.url)}&size=32`),
      }));
    } catch { /* ingen tilgang */ }
  }
  sider = sider.filter((x) => /^https?:/.test(x.url));
  const boks = $("snarveier");
  boks.replaceChildren();
  const vis = !visAlle && sider.length > 7 ? sider.slice(0, 6) : sider;
  for (const s of vis) {
    let vert = "";
    try { vert = new URL(s.url).hostname.replace(/^www\./, ""); } catch { continue; }
    const sirkel = el("span", { class: "sirkel" });
    if (s.favicon) sirkel.append(el("img", { src: s.favicon, alt: "" }));
    else sirkel.append(el("b", {}, vert[0].toUpperCase()));
    boks.append(el("a", { class: "snarvei", href: s.url, title: s.title || vert }, sirkel, el("span", {}, s.title || vert)));
  }
  if (sider.length > 7) {
    const knapp = el("button", { type: "button", class: "snarvei" });
    const sirkel = el("span", { class: "sirkel" });
    sirkel.innerHTML = visAlle
      ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 10l6-6M20 9V4h-5M10 14l-6 6M4 15v5h5"/></svg>'
      : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4h5v5M9 20H4v-5"/></svg>';
    sirkel.style.color = "var(--n-tekst)";
    knapp.append(sirkel, el("span", {}, visAlle ? "Vis færre" : "Vis flere"));
    knapp.addEventListener("click", () => { visAlle = !visAlle; snarveier(); });
    boks.append(knapp);
  }
}
snarveier();

// Profilbildet og kontoboksen: Skjold-kontoen i denne profilen.
let cloudUrl = null;
async function fyllKonto() {
  let m = null, t = null;
  try { m = await browser.runtime.sendMessage({ type: "meg" }); } catch { /* ikke koblet */ }
  try { t = await browser.runtime.sendMessage({ type: "tjenester" }); } catch { /* ok */ }
  const epost = m && m.epost;
  const bokstav = epost ? epost[0].toUpperCase() : "?";
  $("avatar").textContent = bokstav;
  $("avatar").title = epost ? "Skjold-kontoen: " + epost : "Ikke koblet til Skjold Cloud";
  $("kontoBilde").textContent = bokstav;
  const konto = t && t.apper && t.apper.find((a) => a.id === "konto");
  const cloud = t && t.apper && t.apper.find((a) => a.id === "cloud");
  cloudUrl = cloud && cloud.url;
  $("kontoStatus").textContent = epost ? "Koblet til Skjold Cloud" : "Ikke koblet til Skjold Cloud";
  $("kontoCloud").hidden = !cloudUrl;
  if (cloudUrl) $("kontoCloud").href = cloudUrl;
  $("kontoNavn").textContent = epost ? epost.split("@")[0] : "Ikke koblet til";
  $("kontoEpost").textContent = epost || "Koble til for å synke bokmerker og faner";
  $("kontoKobleTekst").textContent = epost ? "Koble til en annen konto" : "Koble til Skjold Cloud";
  $("kontoUt").hidden = !epost;
  $("kontoAdministrer").hidden = !(konto && konto.url);
  if (konto && konto.url) $("kontoAdministrer").href = konto.url;
}
fyllKonto();

// Panelene (konto, tjenester, «Tilpass Bifrost») vokser fra knappen og krymper ut før de skjules (docs/bevegelse.md).
function settSynlig(el, apen) {
  if (apen) { el.classList.remove("lukker"); el.hidden = false; return; }
  if (el.hidden || el.classList.contains("lukker")) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { el.hidden = true; return; }
  el.classList.add("lukker");
  let ferdig = false;
  const skjul = () => { if (ferdig) return; ferdig = true; if (el.classList.contains("lukker")) { el.classList.remove("lukker"); el.hidden = true; } };
  el.addEventListener("animationend", skjul, { once: true });
  setTimeout(skjul, 250);
}
const erVist = (el) => !el.hidden && !el.classList.contains("lukker");
const kontoPanel = $("konto"), avatarKnapp = $("avatar");
function visKonto(apen) {
  settSynlig(kontoPanel, apen);
  avatarKnapp.setAttribute("aria-expanded", String(apen));
  if (apen) fyllKonto();
}
avatarKnapp.addEventListener("click", (e) => { e.stopPropagation(); visKonto(!erVist(kontoPanel)); });
$("kontoLukk").addEventListener("click", () => visKonto(false));
document.addEventListener("click", (e) => { if (erVist(kontoPanel) && !kontoPanel.contains(e.target)) visKonto(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") visKonto(false); });
// Koblingen (kode på Skjold Cloud) skjer i popupen. Den åpnes som egen fane her.
$("kontoKoble").addEventListener("click", () => browser.tabs.create({ url: browser.runtime.getURL("popup/popup.html") }));
$("kontoUt").addEventListener("click", async () => {
  if (!confirm("Logge ut av Skjold Cloud i denne profilen? Bokmerker og faner blir liggende her, men synkes ikke lenger.")) return;
  try { await browser.runtime.sendMessage({ type: "koble-fra" }); } catch { /* ok */ }
  fyllKonto();
});

// Skjold-tjenestene (rutenettknappen)
const knapp = $("apperKnapp"), panel = $("apper");
let hentet = false;
async function fyllApper() {
  hentet = true;
  let svar = null;
  try { svar = await browser.runtime.sendMessage({ type: "tjenester" }); } catch { /* standardlisten */ }
  const apper = (svar && svar.apper) || [];
  const cloud = apper.find((a) => a.id === "cloud");
  $("apperUnder").textContent = svar && svar.koblet ? "Åpne Skjold Cloud" : "Koble til Skjold Cloud";
  if (cloud && cloud.url) $("apperCloud").href = cloud.url;
  else $("apperCloud").href = browser.runtime.getURL("popup/popup.html");
  const flis = (a) => {
    const bilde = a.id === "konto" ? el("i") : el("img", { src: `../felles/apper/${a.id}.png`, alt: "" });
    const f = el("a", { class: "flis" + (a.url ? "" : " av"), role: "menuitem", title: a.url ? a.navn : `${a.navn} er ikke satt opp` }, bilde, el("span", {}, a.navn));
    if (a.url) f.href = a.url;
    return f;
  };
  $("apperListe").replaceChildren(...apper.filter((a) => !["cloud", "konto", "stack", "backup"].includes(a.id)).map(flis));
  $("apperMer").replaceChildren(...apper.filter((a) => ["konto", "stack", "backup"].includes(a.id)).map(flis));
}
function vis(apen) {
  settSynlig(panel, apen);
  knapp.setAttribute("aria-expanded", String(apen));
  if (apen && !hentet) fyllApper();
}
knapp.addEventListener("click", (e) => { e.stopPropagation(); vis(!erVist(panel)); });
document.addEventListener("click", (e) => { if (erVist(panel) && !panel.contains(e.target)) vis(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") vis(false); });

// Knappene under søket: fyller inn starten på spørsmålet. Enter sender det til Googles AI-modus.
let kiStart = "";
for (const b of document.querySelectorAll(".brikke")) {
  b.addEventListener("click", () => {
    kiStart = b.dataset.start;
    felt.value = kiStart;
    felt.focus();
    felt.setSelectionRange(felt.value.length, felt.value.length);
  });
}
felt.addEventListener("input", () => { if (kiStart && !felt.value.startsWith(kiStart.trim())) kiStart = ""; });

// «Tilpass Bifrost»: hva ny fane viser. Lagres lokalt.
const VALG = { visSnarveier: "snarveier", visBrikker: "brikker", visAndre: "andre" };
async function brukValg() {
  let v = {};
  try { v = (await browser.storage.local.get("nyFane")).nyFane || {}; } catch { /* standard */ }
  for (const [boks, del] of Object.entries(VALG)) {
    const pa = v[boks] !== false;
    $(boks).checked = pa;
    document.getElementById(del).classList.toggle("skjult", !pa);
  }
}
for (const boks of Object.keys(VALG)) {
  $(boks).addEventListener("change", async () => {
    const v = Object.fromEntries(Object.keys(VALG).map((k) => [k, $(k).checked]));
    try { await browser.storage.local.set({ nyFane: v }); } catch { /* ok */ }
    brukValg();
  });
}
brukValg();
const tilpassKnapp = $("tilpassKnapp"), tilpass = $("tilpass");
tilpassKnapp.addEventListener("click", (e) => {
  e.stopPropagation();
  const apen = !erVist(tilpass);
  settSynlig(tilpass, apen);
  tilpassKnapp.setAttribute("aria-expanded", String(apen));
});
document.addEventListener("click", (e) => { if (erVist(tilpass) && !tilpass.contains(e.target)) { settSynlig(tilpass, false); tilpassKnapp.setAttribute("aria-expanded", "false"); } });
// «Hva er nytt» (hva-er-nytt.js): hele lista fra «Tilpass Bifrost», og én gang etter en oppdatering.
$("hvaErNyttKnapp").addEventListener("click", () => {
  settSynlig(tilpass, false);
  tilpassKnapp.setAttribute("aria-expanded", "false");
  visHvaErNytt();
});
setTimeout(() => sjekkHvaErNytt(() => !erVist(tilpass)).catch(() => {}), 600);

// Faner fra de andre enhetene
async function oppdater() {
  const { andreFaner } = await browser.storage.local.get("andreFaner");
  const med = (andreFaner || []).filter((e) => e.faner.length);
  $("andre").hidden = !med.length;
  visEnheter($("enheter"), med, (url) => { location.href = url; });
}
oppdater();
browser.storage.onChanged.addListener((e) => { if (e.andreFaner) oppdater(); });
