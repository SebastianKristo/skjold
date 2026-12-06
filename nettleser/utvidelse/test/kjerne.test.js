// Tester for den rene logikken i lib/kjerne.js og klienten i lib/sky.js. Kjør: npm test (node --test test/*.test.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  tilBase64url, fraBase64url, salt, utledNokkel, importerNokkel, kodBlokk, dekodBlokk, gunzip,
  flatBokmerker, flettBokmerker, bokmerkeEndringer, sammeBokmerker, bokmerkeNokkel, rotMapper,
  flettHistorikk, nyHistorikk, sammeHistorikk, lagFaner, kodInnenforGrense, MAKS_DATA, RUNDER,
} from "../lib/kjerne.js";
import { lagSky } from "../lib/sky.js";

const bm = (sti, url, tittel = url) => ({ sti, url, tittel, lagt: 1 });

test("base64url fram og tilbake, uten + / =", () => {
  for (let n = 0; n < 70; n++) {
    const b = crypto.getRandomValues(new Uint8Array(n));
    const s = tilBase64url(b);
    assert.doesNotMatch(s, /[+/=]/);
    assert.deepEqual(fraBase64url(s), b);
  }
});

test("saltet bruker e-post i små bokstaver", () => {
  assert.equal(salt("Ola@Eksempel.NO"), "skjold-nettleser|ola@eksempel.no");
});

test("nøkkelen følger kontrakten: PBKDF2-SHA256, 310 000 runder, 256 bit", async () => {
  assert.equal(RUNDER, 310000);
  const raa = await utledNokkel("riktig hest batteri stift", "Ola@Eksempel.no");
  assert.equal(raa.length, 32);
  // Samme utregning med Node sin egen crypto, som kontroll.
  const { pbkdf2Sync } = await import("node:crypto");
  const fasit = pbkdf2Sync("riktig hest batteri stift", "skjold-nettleser|ola@eksempel.no", 310000, 32, "sha256");
  assert.deepEqual(Buffer.from(raa), fasit);
});

test("blokk: kod og dekod, og formatet iv ‖ chiffertekst", async () => {
  const nokkel = await importerNokkel(crypto.getRandomValues(new Uint8Array(32)));
  const obj = { v: 1, poster: [{ url: "https://eksempel.no/", tittel: "Æøå", t: 5 }] };
  const data = await kodBlokk(obj, nokkel);
  assert.match(data, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(await dekodBlokk(data, nokkel), obj);

  // Dekrypter for hånd: de første 12 bytene er IV, resten er gzip-et JSON.
  const alt = fraBase64url(data);
  const klar = await crypto.subtle.decrypt({ name: "AES-GCM", iv: alt.subarray(0, 12) }, nokkel, alt.subarray(12));
  const json = new TextDecoder().decode(await gunzip(new Uint8Array(klar)));
  assert.deepEqual(JSON.parse(json), obj);

  // Ny IV hver gang.
  assert.notEqual(await kodBlokk(obj, nokkel), data);
});

test("blokk: feil nøkkel gir feil", async () => {
  const a = await importerNokkel(crypto.getRandomValues(new Uint8Array(32)));
  const b = await importerNokkel(crypto.getRandomValues(new Uint8Array(32)));
  const data = await kodBlokk({ v: 1 }, a);
  await assert.rejects(dekodBlokk(data, b));
});

test("flatBokmerker: røtter får faste navn, skillelinjer og place: hoppes over", () => {
  const tre = [{
    id: "root________",
    children: [
      { id: "toolbar_____", title: "Bokmerkelinje", children: [
        { id: "a", parentId: "toolbar_____", title: "Skjold", url: "https://skjold-lab.com/", dateAdded: 10 },
        { id: "s", type: "separator" },
        { id: "m", title: "Mappe", children: [
          { id: "b", parentId: "m", title: "Eksempel", url: "https://eksempel.no/", dateAdded: 20 },
          { id: "q", parentId: "m", title: "Mest besøkt", url: "place:sort=8" },
        ] },
      ] },
      { id: "menu________", title: "Bokmerkemeny", children: [
        { id: "c", parentId: "menu________", title: "Meny-ting", url: "https://meny.eksempel.no/" },
      ] },
      { id: "unfiled_____", title: "Andre bokmerker", children: [] },
      { id: "mobile______", title: "Mobil", children: [
        { id: "d", parentId: "mobile______", title: "Mobil-ting", url: "https://mobil.eksempel.no/" },
      ] },
    ],
  }];
  const flat = flatBokmerker(tre);
  assert.deepEqual(flat.map((p) => [p.sti.join("/"), p.url]), [
    ["Verktøylinje", "https://skjold-lab.com/"],
    ["Verktøylinje/Mappe", "https://eksempel.no/"],
    ["Meny", "https://meny.eksempel.no/"],
    ["Andre", "https://mobil.eksempel.no/"],
  ]);
  assert.equal(flat[1].forelder, "m");
  assert.equal(flat[1].lagt, 20);
  assert.equal(bokmerkeNokkel(flat[1]), "Verktøylinje/Mappe\nhttps://eksempel.no/");
});

test("flettBokmerker: tre veier", () => {
  const felles = bm(["Verktøylinje"], "https://felles.no/");
  const slettetHer = bm(["Meny"], "https://slettet-her.no/");
  const slettetISky = bm(["Meny"], "https://slettet-i-sky.no/");
  const nyHer = bm(["Andre"], "https://ny-her.no/");
  const nySky = bm(["Andre", "Mappe"], "https://ny-sky.no/");

  const base = [felles, slettetHer, slettetISky];
  const lokal = [felles, slettetISky, nyHer];
  const sky = [felles, slettetHer, nySky];
  const ut = flettBokmerker(lokal, sky, base).map(bokmerkeNokkel).sort();
  assert.deepEqual(ut, [felles, nyHer, nySky].map(bokmerkeNokkel).sort());
});

test("flettBokmerker: uten base blir det union, og samme url i to mapper er to poster", () => {
  const a = bm(["Verktøylinje"], "https://a.no/");
  const b1 = bm(["Meny"], "https://b.no/");
  const b2 = bm(["Andre"], "https://b.no/");
  const ut = flettBokmerker([a, b1], [b2], null);
  assert.equal(ut.length, 3);
});

test("flettBokmerker: tittelen fra siden som endret den", () => {
  const base = [bm(["Meny"], "https://t.no/", "Gammel")];
  const lokalEndret = flettBokmerker([bm(["Meny"], "https://t.no/", "Ny lokal")], base, base);
  assert.equal(lokalEndret[0].tittel, "Ny lokal");
  const skyEndret = flettBokmerker(base, [bm(["Meny"], "https://t.no/", "Ny sky")], base);
  assert.equal(skyEndret[0].tittel, "Ny sky");
});

test("flettBokmerker: lokale felt (id, forelder) sendes ikke", () => {
  const ut = flettBokmerker([{ ...bm(["Meny"], "https://x.no/"), id: "abc", forelder: "menu________" }], [], []);
  assert.deepEqual(Object.keys(ut[0]).sort(), ["lagt", "sti", "tittel", "url"]);
});

test("bokmerkeEndringer: hva som må legges til, fjernes og få ny tittel", () => {
  const lokal = [
    { ...bm(["Meny"], "https://behold.no/", "Gammel"), id: "1" },
    { ...bm(["Meny"], "https://fjern.no/"), id: "2" },
    { ...bm(["Meny"], "https://fjern.no/"), id: "3" }, // duplikat
  ];
  const flettet = [bm(["Meny"], "https://behold.no/", "Ny"), bm(["Andre"], "https://ny.no/")];
  const e = bokmerkeEndringer(lokal, flettet);
  assert.deepEqual(e.leggTil.map((p) => p.url), ["https://ny.no/"]);
  assert.deepEqual(e.fjern.map((p) => p.id), ["2", "3"]);
  assert.deepEqual(e.nyTittel, [{ id: "1", tittel: "Ny" }]);
});

test("sammeBokmerker", () => {
  const a = [bm(["Meny"], "https://a.no/"), bm(["Meny"], "https://b.no/")];
  assert.ok(sammeBokmerker(a, [...a].reverse()));
  assert.ok(!sammeBokmerker(a, [a[0]]));
  assert.ok(!sammeBokmerker(a, [a[0], { ...a[1], tittel: "annen" }]));
});

test("flettHistorikk: union etter url, nyeste t, nyeste først, høyst maks, bare http(s)", () => {
  const lokal = [
    { url: "https://a.no/", tittel: "A", t: 10 },
    { url: "https://b.no/", tittel: "B", t: 50 },
    { url: "about:config", tittel: "x", t: 99 },
  ];
  const sky = [
    { url: "https://a.no/", tittel: "A ny", t: 30 },
    { url: "https://c.no/", tittel: "C", t: 20 },
  ];
  const ut = flettHistorikk(lokal, sky);
  assert.deepEqual(ut.map((p) => [p.url, p.t]), [["https://b.no/", 50], ["https://a.no/", 30], ["https://c.no/", 20]]);
  assert.equal(ut[1].tittel, "A ny");
  assert.equal(flettHistorikk(lokal, sky, 2).length, 2);

  const nye = nyHistorikk(lokal, ut);
  assert.deepEqual(nye.map((p) => p.url), ["https://a.no/", "https://c.no/"]);
  assert.ok(sammeHistorikk(ut, flettHistorikk(ut, [])));
});

test("lagFaner: bare http(s) og aldri private vinduer", () => {
  const f = lagFaner([
    { title: "A", url: "https://a.no/" },
    { title: "Privat", url: "https://hemmelig.no/", incognito: true },
    { title: "Om", url: "about:preferences" },
    { title: "", url: "http://b.no/" },
  ], "Skjold Bifrost på Linux", 123);
  assert.deepEqual(f, {
    v: 1, navn: "Skjold Bifrost på Linux", t: 123,
    faner: [{ tittel: "A", url: "https://a.no/" }, { tittel: "http://b.no/", url: "http://b.no/" }],
  });
});

test("kodInnenforGrense krymper til blokken er under grensen", async () => {
  const nokkel = await importerNokkel(crypto.getRandomValues(new Uint8Array(32)));
  // Tilfeldige titler pakker dårlig, så blokken blir stor.
  const poster = Array.from({ length: 3000 }, (_, i) => ({
    url: `https://eksempel.no/${i}`, tittel: tilBase64url(crypto.getRandomValues(new Uint8Array(150))), t: i,
  }));
  const { data, n } = await kodInnenforGrense((k) => ({ v: 1, poster: poster.slice(0, k) }), poster.length, nokkel);
  assert.ok(data.length <= MAKS_DATA);
  assert.ok(n < 3000 && n > 0);
  assert.equal((await dekodBlokk(data, nokkel)).poster.length, n);
});

test("sky: kall, Bearer-token, 202 mens den venter og 409 ved konflikt", async () => {
  const logg = [];
  const svar = [
    { status: 202, body: { venter: true } },
    { status: 409, body: { t: 77 } },
    { status: 200, body: { ok: true, t: 78 } },
    { status: 401, body: {} },
  ];
  const hent = async (url, init) => {
    logg.push({ url, init });
    const s = svar.shift();
    return { ok: s.status >= 200 && s.status < 300, status: s.status, json: async () => s.body };
  };
  const sky = lagSky("https://hjem.eksempel.no/", "skn_test", hent);
  const r = await sky.token("ABCD-EFGH", "h");
  assert.equal(r.status, 202);
  assert.equal(logg[0].url, "https://hjem.eksempel.no/api/nettleser/koble/token");
  assert.deepEqual(JSON.parse(logg[0].init.body), { kode: "ABCD-EFGH", hemmelig: "h" });

  assert.deepEqual(await sky.lagre("faner-x1", "data", 5), { konflikt: true, t: 77 });
  assert.equal(logg[1].init.method, "PUT");
  assert.equal(logg[1].url, "https://hjem.eksempel.no/api/nettleser/data/faner-x1");
  assert.equal(logg[1].init.headers.Authorization, "Bearer skn_test");
  assert.deepEqual(JSON.parse(logg[1].init.body), { data: "data", forrige: 5 });

  assert.deepEqual(await sky.lagre("bokmerker", "d"), { ok: true, t: 78 });
  assert.deepEqual(JSON.parse(logg[2].init.body), { data: "d" });

  await assert.rejects(sky.meg(), (e) => e.status === 401);
});

test("Chromium: rotmappene 1, 2 og 3 får samme navn som i Firefox", () => {
  const tre = [{ id: "0", children: [
    { id: "1", title: "Bokmerkelinje", children: [{ id: "10", title: "A", url: "https://a.no/", dateAdded: 1, parentId: "1" }] },
    { id: "2", title: "Andre bokmerker", children: [{ id: "11", title: "Mappe", children: [{ id: "12", title: "B", url: "https://b.no/", parentId: "11" }] }] },
    { id: "3", title: "Mobil", children: [] },
  ] }];
  const flat = flatBokmerker(tre);
  assert.deepEqual(flat.map((p) => [p.sti.join("/"), p.url]), [["Verktøylinje", "https://a.no/"], ["Andre/Mappe", "https://b.no/"]]);
  const r = rotMapper(tre);
  assert.deepEqual(r.navn, { "Verktøylinje": "1", Andre: "2", Meny: "2" });
  assert.ok(r.ider.has("3"));
});

test("Firefox: rotMapper finner alle tre", () => {
  const tre = [{ id: "root________", children: ["toolbar_____", "menu________", "unfiled_____", "mobile______"].map((id) => ({ id, children: [] })) }];
  assert.deepEqual(rotMapper(tre).navn, { "Verktøylinje": "toolbar_____", Meny: "menu________", Andre: "unfiled_____" });
});
