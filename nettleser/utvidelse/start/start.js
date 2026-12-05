// Ny fane: søk med Google, snarveier (mest besøkte sider), Skjold-tjenestene og faner fra de andre enhetene.
import { visEnheter } from "../felles/faner.js";

const $ = (id) => document.getElementById(id);
const el = (tag, attr = {}, ...barn) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attr)) e.setAttribute(k, v);
  for (const b of barn) e.append(b);
  return e;
};

// Ser det ut som en adresse, åpner vi den. Ellers søker vi med Google.
$("sok").addEventListener("submit", (e) => {
  const q = $("q").value.trim();
  if (!q) { e.preventDefault(); return; }
  if (/^[a-z]+:\/\//i.test(q) || /^[^\s/]+\.[a-z]{2,}(\/\S*)?$/i.test(q)) {
    e.preventDefault();
    location.href = /^[a-z]+:\/\//i.test(q) ? q : "https://" + q;
  }
});

// Snarveiene: de mest besøkte sidene. Ikonet er det Firefox allerede har lagret (ingen oppslag på nettet).
async function snarveier() {
  let sider = [];
  try { sider = await browser.topSites.get({ includeFavicon: true, limit: 8, onePerDomain: true }); } catch { /* ingen tilgang */ }
  const boks = $("snarveier");
  boks.replaceChildren();
  for (const s of sider.filter((x) => /^https?:/.test(x.url)).slice(0, 8)) {
    let vert = "";
    try { vert = new URL(s.url).hostname.replace(/^www\./, ""); } catch { continue; }
    const sirkel = el("span", { class: "sirkel" });
    if (s.favicon) sirkel.append(el("img", { src: s.favicon, alt: "" }));
    else sirkel.append(el("b", {}, vert[0].toUpperCase()));
    boks.append(el("a", { class: "snarvei", href: s.url, title: s.title || vert }, sirkel, el("span", {}, s.title || vert)));
  }
}
snarveier();

// Profilbildet: forbokstaven i Skjold-kontoen.
browser.runtime.sendMessage({ type: "meg" }).then((m) => {
  if (m && m.epost) { $("avatar").textContent = m.epost[0].toUpperCase(); $("avatar").title = m.epost; }
}).catch(() => {});

// Skjold-tjenestene (rutenettknappen)
const knapp = $("apperKnapp"), panel = $("apper");
let hentet = false;
async function fyllApper() {
  hentet = true;
  let svar = null;
  try { svar = await browser.runtime.sendMessage({ type: "tjenester" }); } catch { /* standardlisten */ }
  $("apperUnder").textContent = svar && svar.koblet ? "Åpnes gjennom Skjold Cloud" : "Koble til Skjold Cloud for å se dine";
  const liste = $("apperListe");
  liste.replaceChildren();
  for (const a of (svar && svar.apper) || []) {
    const bilde = a.id === "konto" ? el("i") : el("img", { src: `../felles/apper/${a.id}.png`, alt: "" });
    const flis = el("a", { class: "flis" + (a.url ? "" : " av"), role: "menuitem", title: a.url ? a.navn : `${a.navn} er ikke satt opp` }, bilde, el("span", {}, a.navn));
    if (a.url) flis.href = a.url;
    liste.append(flis);
  }
}
function vis(apen) {
  panel.hidden = !apen;
  knapp.setAttribute("aria-expanded", String(apen));
  if (apen && !hentet) fyllApper();
}
knapp.addEventListener("click", (e) => { e.stopPropagation(); vis(panel.hidden); });
document.addEventListener("click", (e) => { if (!panel.hidden && !panel.contains(e.target)) vis(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") vis(false); });

// Faner fra de andre enhetene
async function oppdater() {
  const { andreFaner } = await browser.storage.local.get("andreFaner");
  const med = (andreFaner || []).filter((e) => e.faner.length);
  $("andre").hidden = !med.length;
  visEnheter($("enheter"), med, (url) => { location.href = url; });
}
oppdater();
browser.storage.onChanged.addListener((e) => { if (e.andreFaner) oppdater(); });
