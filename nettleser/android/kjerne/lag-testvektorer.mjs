// Lager testvektorene for Android-appen med referanseimplementasjonen (nettleser/utvidelse/lib/kjerne.js).
// Kjør fra repoets rot:   node nettleser/android/kjerne/lag-testvektorer.mjs
// Skriver src/test/resources/testvektorer.json. JUnit-testene (KryptoTest, FlettTest) sjekker at Kotlin-koden gir
// samme nøkkel, kan lese blokkene herfra og fletter likt. «fraKotlin» er blokker laget av Kotlin-koden; de beholdes
// når fila lages på nytt, og nettleser/utvidelse/test/android.test.js sjekker at Node kan lese dem.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  utledNokkel, importerNokkel, kodBlokk, flettBokmerker, flettHistorikk, RUNDER,
} from "../../utvidelse/lib/kjerne.js";

const her = dirname(fileURLToPath(import.meta.url));
const fil = join(her, "src/test/resources/testvektorer.json");
const hex = (b) => Buffer.from(b).toString("hex");

const gammel = existsSync(fil) ? JSON.parse(readFileSync(fil, "utf8")) : {};

const nokler = [];
for (const [frase, epost, runder] of [
  ["korrekt hest batteri stift", "Ola.Nordmann@Eksempel.no", RUNDER],
  ["blåbærsyltetøy på søndag ☕", "kari@eksempel.no", 1000],
  ["Å Æ Ø – «sitat» 🧭", "ÆØÅ@EKSEMPEL.NO", 2],
]) {
  nokler.push({ frase, epost, runder, nokkel: hex(await utledNokkel(frase, epost, runder)) });
}

const nokkelHex = nokler[0].nokkel;
const nokkel = await importerNokkel(Buffer.from(nokkelHex, "hex"));
const innhold = {
  bokmerker: {
    v: 1,
    poster: [
      { sti: ["Verktøylinje"], tittel: "Skjold", url: "https://skjold.eksempel.no/", lagt: 1733400000000 },
      { sti: ["Verktøylinje", "Mapper med æøå"], tittel: "Nyheter", url: "https://nyheter.eksempel.no/", lagt: 1733400001000 },
      { sti: ["Andre"], tittel: "", url: "https://tom-tittel.eksempel.no/", lagt: 0 },
    ],
  },
  historikk: {
    v: 1,
    poster: [
      { url: "https://b.eksempel.no/", tittel: "B", t: 1733400005000 },
      { url: "https://a.eksempel.no/side?q=1&r=2", tittel: "A – «sitat»", t: 1733400004000 },
    ],
  },
  "faner-enhet1": { v: 1, navn: "Skjold Nettleser på Mac", t: 1733400009000, faner: [{ tittel: "Skjold", url: "https://skjold.eksempel.no/" }] },
};
const blokker = [];
for (const [navn, obj] of Object.entries(innhold)) {
  blokker.push({ navn, nokkel: nokkelHex, innhold: obj, data: await kodBlokk(obj, nokkel) });
}

// Fletting: samme tilfeller som i utvidelsens tester, pluss noen kanttilfeller.
const bm = (sti, url, tittel = url) => ({ sti, tittel, url, lagt: 1 });
const bokmerkeTilfeller = [
  { navn: "lagt til lokalt", lokal: [bm(["Andre"], "https://a/")], sky: [], base: [] },
  { navn: "lagt til i Cloud", lokal: [], sky: [bm(["Andre"], "https://a/")], base: [] },
  { navn: "slettet lokalt", lokal: [], sky: [bm(["Andre"], "https://a/")], base: [bm(["Andre"], "https://a/")] },
  { navn: "slettet i Cloud", lokal: [bm(["Andre"], "https://a/")], sky: [], base: [bm(["Andre"], "https://a/")] },
  {
    navn: "tittel endret lokalt",
    lokal: [bm(["Meny"], "https://a/", "Ny")], sky: [bm(["Meny"], "https://a/", "Gammel")], base: [bm(["Meny"], "https://a/", "Gammel")],
  },
  {
    navn: "tittel endret i Cloud",
    lokal: [bm(["Meny"], "https://a/", "Gammel")], sky: [bm(["Meny"], "https://a/", "Ny")], base: [bm(["Meny"], "https://a/", "Gammel")],
  },
  {
    navn: "flyttet til ny mappe er slett + legg til",
    lokal: [bm(["Verktøylinje", "Ny"], "https://a/")], sky: [bm(["Verktøylinje"], "https://a/")], base: [bm(["Verktøylinje"], "https://a/")],
  },
  {
    navn: "duplikater lokalt",
    lokal: [bm(["Andre"], "https://a/", "1"), bm(["Andre"], "https://a/", "2")], sky: [bm(["Andre"], "https://b/")], base: [],
  },
  {
    navn: "blandet",
    lokal: [bm(["Andre"], "https://behold/"), bm(["Andre"], "https://ny-lokal/"), bm(["Meny"], "https://slettet-sky/")],
    sky: [bm(["Andre"], "https://behold/"), bm(["Andre"], "https://ny-sky/"), bm(["Meny"], "https://slettet-lokal/")],
    base: [bm(["Andre"], "https://behold/"), bm(["Meny"], "https://slettet-sky/"), bm(["Meny"], "https://slettet-lokal/")],
  },
].map((t) => ({ ...t, ut: flettBokmerker(t.lokal, t.sky, t.base) }));

const h = (url, t, tittel = "") => ({ url, tittel, t });
const historikkTilfeller = [
  { navn: "union, nyeste vinner", lokal: [h("https://a/", 10, "A"), h("https://b/", 5)], sky: [h("https://a/", 20), h("https://c/", 7, "C")], maks: 3000 },
  { navn: "bare http(s)", lokal: [h("about:blank", 99), h("file:///x", 98), h("HTTPS://STOR/", 1)], sky: [], maks: 3000 },
  { navn: "maks", lokal: [h("https://1/", 1), h("https://2/", 2), h("https://3/", 3)], sky: [h("https://4/", 4)], maks: 2 },
  { navn: "like tider", lokal: [h("https://x/", 5), h("https://y/", 5)], sky: [h("https://z/", 5)], maks: 3000 },
].map((t) => ({ ...t, ut: flettHistorikk(t.lokal, t.sky, t.maks) }));

const vektorer = {
  om: "Laget av nettleser/android/kjerne/lag-testvektorer.mjs med nettleser/utvidelse/lib/kjerne.js. Ikke rediger for hånd.",
  nokler,
  blokker,
  flett: { bokmerker: bokmerkeTilfeller, historikk: historikkTilfeller },
  fraKotlin: gammel.fraKotlin || [],
};
writeFileSync(fil, JSON.stringify(vektorer, null, 2) + "\n");
console.log("Skrev", fil);
