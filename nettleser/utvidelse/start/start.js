// Startsiden: klokke, søk og faner fra de andre enhetene.
import { visEnheter } from "../felles/faner.js";

const klokke = document.getElementById("klokke");
const dato = document.getElementById("dato");
function tikk() {
  const naa = new Date();
  klokke.textContent = naa.toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit" });
  dato.textContent = naa.toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long" });
}
tikk();
setInterval(tikk, 1000);

// Ser det ut som en adresse, åpner vi den. Ellers søker vi med DuckDuckGo.
document.getElementById("sok").addEventListener("submit", (e) => {
  const q = document.getElementById("q").value.trim();
  if (!q) { e.preventDefault(); return; }
  if (/^[a-z]+:\/\//i.test(q) || /^[^\s/]+\.[a-z]{2,}(\/\S*)?$/i.test(q)) {
    e.preventDefault();
    location.href = /^[a-z]+:\/\//i.test(q) ? q : "https://" + q;
  }
});

const seksjon = document.getElementById("andre");
const liste = document.getElementById("enheter");
async function oppdater() {
  const { andreFaner } = await browser.storage.local.get("andreFaner");
  const med = (andreFaner || []).filter((e) => e.faner.length);
  seksjon.hidden = !med.length;
  visEnheter(liste, med, (url) => { location.href = url; });
}
oppdater();
browser.storage.onChanged.addListener((e) => { if (e.andreFaner) oppdater(); });
