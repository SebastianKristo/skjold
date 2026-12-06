import { test } from "node:test";
import assert from "node:assert/strict";
import { tolkGoogle, slaSammen, husk, glem } from "../lib/forslag.js";

test("forslag: tolker svaret fra Google", () => {
  assert.deepEqual(tolkGoogle(["nrk", ["nrk", "nrk tv ", "", 3]]), [{ tekst: "nrk" }, { tekst: "nrk tv" }]);
  const rik = tolkGoogle(["nrk", ["nrk", "nrk tv", "nrk.no"], [], [], {
    "google:suggesttype": ["ENTITY", "QUERY", "NAVIGATION"],
    "google:suggestdetail": [{ t: "NRK", a: "Kringkaster", i: "https://bilde.eksempel.no/nrk.png" }, {}, {}],
  }]);
  assert.deepEqual(rik, [
    { tekst: "nrk", tittel: "NRK", beskrivelse: "Kringkaster", bilde: "https://bilde.eksempel.no/nrk.png" },
    { tekst: "nrk tv" },
  ]);
  assert.equal(tolkGoogle(["x", ["x"], [], [], { "google:suggesttype": ["ENTITY"], "google:suggestdetail": [{ i: "javascript:1" }] }])[0].bilde, undefined);
  assert.deepEqual(tolkGoogle(null), []);
  assert.deepEqual(tolkGoogle({}), []);
});

test("forslag: tomt felt viser de siste søkene", () => {
  const l = slaSammen({ q: "  ", tidligere: ["a", "b"], google: ["x"] });
  assert.deepEqual(l, [{ type: "tidligere", tekst: "a" }, { type: "tidligere", tekst: "b" }]);
});

test("forslag: tidligere søk, så sider, så Google, uten dubletter", () => {
  const l = slaSammen({
    q: "nrk",
    tidligere: ["NRK TV", "vær", "nrk sport", "nrk p3", "nrk super"],
    sider: [{ url: "https://www.nrk.no/", title: "NRK" }, { url: "about:config" }, { url: "https://tv.nrk.no/", title: "NRK TV" }, { url: "https://nrk.no/x" }],
    google: ["nrk", "nrk tv", "nrk nyheter", "nrk radio", "nrk sport"],
    maks: 8,
  });
  assert.deepEqual(l.map((x) => x.type), ["tidligere", "tidligere", "tidligere", "side", "side", "forslag", "forslag", "forslag"]);
  assert.deepEqual(l.filter((x) => x.type === "forslag").map((x) => x.tekst), ["nrk", "nrk nyheter", "nrk radio"]);
  assert.equal(l[3].url, "https://www.nrk.no/");
});

test("forslag: husker og glemmer søk", () => {
  assert.deepEqual(husk(["b", "A"], " a "), ["a", "b"]);
  assert.deepEqual(husk(["a"], ""), ["a"]);
  assert.equal(husk(Array.from({ length: 60 }, (_, i) => "s" + i), "ny").length, 50);
  assert.deepEqual(glem(["a", "B"], "b"), ["a"]);
});

test("forslag: kjente ting fra Google får tittel og bilde", () => {
  const l = slaSammen({ q: "nrk", google: [{ tekst: "nrk", tittel: "NRK", bilde: "https://b.eksempel.no/x.png" }, { tekst: "nrk tv" }] });
  assert.deepEqual(l, [
    { type: "ting", tekst: "nrk", tittel: "NRK", beskrivelse: undefined, bilde: "https://b.eksempel.no/x.png" },
    { type: "forslag", tekst: "nrk tv" },
  ]);
});
