// Administrasjon i Skjold Cloud (Valhalla): roller (tjenesteeier, administrator, support), sikkerhet, roller og servere.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, B } from "./hjelp.mjs";

let mf;
before(() => { mf = lagMiniflare({ cf: false, bindings: { OWNER_EMAILS: "sjef@skjold.no" } }); });
after(async () => { await mf.dispose(); });
const send = (sti, { metode = "POST", kropp, bruker, cookie, headers = {} } = {}) => mf.dispatchFetch(B + sti, { method: metode, redirect: "manual",
  headers: { ...(bruker ? { "x-skjold-user": bruker } : {}), ...(cookie ? { cookie } : {}), ...(kropp && typeof kropp !== "string" ? { "content-type": "application/json" } : {}), ...headers },
  body: kropp === undefined ? undefined : typeof kropp === "string" ? kropp : JSON.stringify(kropp) });
const vent = (ms) => new Promise((r) => setTimeout(r, ms));

test("roller: support kan bare lese, bare tjenesteeieren gir roller, og alt loggføres med av", async () => {
  await api(mf, "GET", "/api/hjem/steder", "stine@test.no");   // kontoen finnes i registeret
  await api(mf, "GET", "/api/hjem/steder", "ola@test.no");
  // ingen rolle: ingen tilgang, adminRolle er null
  assert.equal((await api(mf, "GET", "/api/valhalla/oversikt", "stine@test.no")).status, 403);
  assert.equal((await api(mf, "GET", "/api/hjem/meg", "stine@test.no")).data.adminRolle, null);
  assert.equal((await api(mf, "GET", "/api/hjem/meg", "sjef@skjold.no")).data.adminRolle, "eier");
  // ukjent rolle avvises; tjenesteeieren gir support med kortformen rolle
  assert.equal((await api(mf, "POST", "/api/valhalla/kontoer/stine%40test.no", "sjef@skjold.no", { rolle: "superbruker" })).status, 400);
  const r = await api(mf, "POST", "/api/valhalla/kontoer/stine%40test.no", "sjef@skjold.no", { rolle: "support" });
  assert.equal(r.status, 200); assert.equal(r.data.support, true); assert.equal(r.data.admin, false);
  const meg = (await api(mf, "GET", "/api/hjem/meg", "stine@test.no")).data;
  assert.equal(meg.adminRolle, "support"); assert.equal(meg.valhalla, false);   // eldre klienter ser ingen skriverettigheter
  // support leser alt …
  for (const sti of ["oversikt", "kontoer", "steder", "enheter", "logg", "statistikk", "servere", "serverliste", "sikkerhet", "roller"]) {
    assert.equal((await api(mf, "GET", "/api/valhalla/" + sti, "stine@test.no")).status, 200, sti);
  }
  assert.equal((await api(mf, "GET", "/api/valhalla/oversikt", "stine@test.no")).data.rolle, "support");
  // … men kan ikke endre noe, heller ikke logge inn som andre
  assert.equal((await api(mf, "POST", "/api/valhalla/kontoer/ola%40test.no", "stine@test.no", { sperret: true })).status, 403);
  assert.equal((await api(mf, "POST", "/api/valhalla/vedlikehold", "stine@test.no", { aktiv: true })).status, 403);
  assert.equal((await api(mf, "POST", "/api/valhalla/som", "stine@test.no", { epost: "ola@test.no" })).status, 403);
  assert.equal((await api(mf, "GET", "/api/valhalla/kontoer", "sjef@skjold.no")).data.find((x) => x.epost === "ola@test.no").sperret, false);
  // en administrator kan ikke gi roller, og tjenesteeieren kan ikke få en rolle
  await api(mf, "POST", "/api/valhalla/kontoer/ola%40test.no", "sjef@skjold.no", { rolle: "admin" });
  assert.equal((await api(mf, "GET", "/api/hjem/meg", "ola@test.no")).data.adminRolle, "admin");
  assert.equal((await api(mf, "POST", "/api/valhalla/kontoer/stine%40test.no", "ola@test.no", { support: false })).status, 403);
  assert.equal((await api(mf, "POST", "/api/valhalla/kontoer/sjef%40skjold.no", "sjef@skjold.no", { rolle: "support" })).status, 400);
  // rollelista og «roller kan endres» bare for eieren
  const roller = (await api(mf, "GET", "/api/valhalla/roller", "ola@test.no")).data;
  assert.equal(roller.kanEndre, false);
  assert.deepEqual(roller.roller.map((x) => x.epost + ":" + x.rolle).sort(), ["ola@test.no:admin", "sjef@skjold.no:eier", "stine@test.no:support"]);
  assert.equal((await api(mf, "GET", "/api/valhalla/roller", "sjef@skjold.no")).data.kanEndre, true);
  const o = (await api(mf, "GET", "/api/valhalla/oversikt", "sjef@skjold.no")).data;
  assert.deepEqual(o.support, ["stine@test.no"]); assert.deepEqual(o.admins, ["ola@test.no"]);
  // support under vedlikehold: kan lese Administrasjon, men ikke bruke /api/hjem
  assert.equal((await api(mf, "POST", "/api/valhalla/vedlikehold", "sjef@skjold.no", { aktiv: true, melding: "test" })).status, 200);
  assert.equal((await api(mf, "GET", "/api/valhalla/oversikt", "stine@test.no")).status, 200);
  assert.equal((await api(mf, "GET", "/api/hjem/steder", "stine@test.no")).status, 503);
  await api(mf, "POST", "/api/valhalla/vedlikehold", "sjef@skjold.no", { aktiv: false });
  // fjern rollen: ingen tilgang igjen
  await api(mf, "POST", "/api/valhalla/kontoer/stine%40test.no", "sjef@skjold.no", { rolle: "ingen" });
  assert.equal((await api(mf, "GET", "/api/valhalla/oversikt", "stine@test.no")).status, 403);
  // hendelsesloggen har alle rolleendringene, med hvem som gjorde det
  const logg = (await api(mf, "GET", "/api/valhalla/logg?type=admin_support_gitt,admin_support_fjernet,admin_gitt", "sjef@skjold.no")).data.hendelser;
  assert.deepEqual(logg.map((h) => h.type + ":" + h.epost + ":" + h.av).sort(),
    ["admin_gitt:ola@test.no:sjef@skjold.no", "admin_support_fjernet:stine@test.no:sjef@skjold.no", "admin_support_gitt:stine@test.no:sjef@skjold.no"]);
});

test("sikkerhet: totrinn-dekning, sperrede, mislykkede innlogginger og aktive «logg inn som»", async () => {
  await api(mf, "GET", "/api/hjem/steder", "kari@test.no");
  await api(mf, "POST", "/api/valhalla/kontoer/kari%40test.no", "sjef@skjold.no", { sperret: true });
  await api(mf, "GET", "/api/hjem/steder", "kari@test.no");   // sperret forsøk
  const som = await api(mf, "POST", "/api/valhalla/som", "sjef@skjold.no", { epost: "ola@test.no" });
  assert.equal(som.status, 200);
  const s = (await api(mf, "GET", "/api/valhalla/sikkerhet", "sjef@skjold.no")).data;
  assert.ok(s.kontoer >= 2); assert.equal(typeof s.medTotrinn, "number");
  assert.ok(s.sperrede.some((x) => x.epost === "kari@test.no"));
  assert.ok(s.mislykket.antall24t >= 1);
  assert.equal(s.mislykket.perKonto.find((x) => x.epost === "kari@test.no").sperret, 1);
  assert.ok(s.rollerUtenTotrinn.some((x) => x.epost === "sjef@skjold.no" && x.rolle === "eier"));
  assert.equal(s.somAktive.length, 1);
  assert.equal(s.somAktive[0].admin, "sjef@skjold.no"); assert.equal(s.somAktive[0].epost, "ola@test.no");
  // avslutt: ikke lenger aktiv
  const somCookie = (som.headers.get("set-cookie") || "").split(";")[0];
  assert.equal((await send("/api/valhalla/som", { metode: "DELETE", bruker: "sjef@skjold.no", cookie: somCookie })).status, 200);
  assert.equal((await api(mf, "GET", "/api/valhalla/sikkerhet", "sjef@skjold.no")).data.somAktive.length, 0);
});

test("servere: koblede tjenester med status, versjon, helse og siste kontakt, uten hemmeligheter", async () => {
  const start = await (await send("/api/cloud/pair/start", { kropp: { kind: "skjold-musikk", name: "Musikk hjemme", version: "2.0.0",
    urls: { remote: "https://musikk.eksempel.no", local: ["http://192.168.1.20:4747"] } } })).json();
  const s = await send("/koble?kode=" + start.user_code, { metode: "GET", bruker: "per@test.no" });
  const side = await s.text(), cookie = (s.headers.get("set-cookie") || "").split(";")[0];
  const felt = Object.fromEntries([...side.matchAll(/name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  await send("/koble", { bruker: "per@test.no", cookie, headers: { "content-type": "application/x-www-form-urlencoded", origin: B }, kropp: new URLSearchParams({ ...felt, svar: "ja" }).toString() });
  await vent(3100);
  const svar = await (await send("/api/cloud/pair/poll", { kropp: { device_code: start.device_code } })).json();
  const auth = { authorization: "Basic " + Buffer.from(svar.server_id + ":" + svar.server_secret).toString("base64") };
  // hjerteslag med helse og oppdatering (som Skjoldlab sender)
  const put = await send("/api/cloud/servers/" + svar.server_id, { metode: "PUT", headers: auth, kropp: { name: "Musikk hjemme", version: "2.1.0",
    urls: { remote: "https://musikk.eksempel.no", local: [] }, helse: { disk: [{ navn: "data", brukt: 90, total: 100 }], backup_sist: "2026-12-01T03:00:00.000Z" },
    oppdatering: { siste_versjon: "2.2.0", kan_oppdatere: true, hemmelig: "nei" } } });
  assert.equal(put.status, 200);
  // Ugyldig helse avvises (lesHelse), i stedet for at feltene stilles bort i stillhet
  const feil = await send("/api/cloud/servers/" + svar.server_id, { metode: "PUT", headers: auth, kropp: { name: "Musikk hjemme", version: "2.1.0",
    urls: { remote: "https://musikk.eksempel.no", local: [] }, helse: { disk: [{ navn: "<script>", brukt: "x", total: 0 }] } } });
  assert.equal(feil.status, 400);
  // Administrasjon bruker /serverliste; /servere er formatet til Valhalla-panelet (med koblingsnøklene)
  assert.equal((await api(mf, "GET", "/api/valhalla/serverliste", "per@test.no")).status, 403);
  const liste = (await api(mf, "GET", "/api/valhalla/serverliste", "sjef@skjold.no")).data;
  assert.ok(Array.isArray((await api(mf, "GET", "/api/valhalla/servere", "sjef@skjold.no")).data.servere));
  const x = liste.find((v) => v.id === svar.server_id);
  assert.equal(x.navn, "Musikk hjemme"); assert.equal(x.versjon, "2.1.0"); assert.equal(x.eier, "per@test.no");
  assert.equal(x.status, "oppe"); assert.equal(x.type, "Skjold Musikk"); assert.equal(x.adresse, "musikk.eksempel.no");
  assert.deepEqual(x.helse.disk, [{ navn: "data", brukt: 90, total: 100 }]);
  assert.equal(x.helse.backup_sist, Date.parse("2026-12-01T03:00:00.000Z") / 1000);
  assert.deepEqual(x.oppdatering, { siste_versjon: "2.2.0", kan_oppdatere: true });
  const tekst = JSON.stringify(liste);
  assert.doesNotMatch(tekst, /sks_|hemmelighet|client_secret|192\.168/);
});

// Innlogginger i verden: en innlogging er en ny økt (kall uten økt-cookie). Stedet kommer fra req.cf og cf-connecting-ip.
const fraSted = (bruker, ip, cf) => mf.dispatchFetch(B + "/api/hjem/steder", { headers: { "x-skjold-user": bruker, "cf-connecting-ip": ip }, cf });

test("avrunding: koordinatene lagres med én desimal, ugyldige verdier droppes", async () => {
  await fraSted("lise@eksempel.no", "203.0.113.40", { country: "AU", city: "Sydney", latitude: "-33.86785", longitude: "151.20732" });
  await fraSted("lise@eksempel.no", "203.0.113.41", { country: "AU", city: "Perth", latitude: "abc", longitude: "115.86" });
  await fraSted("lise@eksempel.no", "203.0.113.42", { country: "AU", city: "Hobart", latitude: "95", longitude: "147.3" });
  const h = (await api(mf, "GET", "/api/valhalla/logg?epost=lise%40eksempel.no&type=innlogging", "sjef@skjold.no")).data.hendelser;
  const by = (n) => h.find((x) => x.by === n);
  assert.equal(by("Sydney").lat, -33.9); assert.equal(by("Sydney").lon, 151.2);
  assert.equal(by("Perth").lat, undefined); assert.equal(by("Perth").lon, undefined);
  assert.equal(by("Hobart").lat, undefined);
});

test("innlogginger i verden: per land og by, mislykkede, nye land, koordinater og roller", async () => {
  const oslo = { country: "NO", city: "Oslo", latitude: "59.91387", longitude: "10.75225" };
  const bergen = { country: "NO", city: "Bergen", latitude: "60.39299", longitude: "5.32415" };
  await fraSted("ola@eksempel.no", "203.0.113.10", oslo);       // første innlogging noensinne: ikke «nytt land»
  await fraSted("ola@eksempel.no", "203.0.113.10", oslo);
  await fraSted("kari@eksempel.no", "203.0.113.11", oslo);
  await fraSted("kari@eksempel.no", "203.0.113.12", bergen);
  // eldre hendelse uten koordinater: midtpunktet i landet brukes
  await fraSted("kari@eksempel.no", "203.0.113.13", { country: "SE", city: "Gothenburg", latitude: null, longitude: null });
  await fraSted("ola@eksempel.no", "203.0.113.20", { country: "DK", city: "Copenhagen", latitude: "55.67594", longitude: "12.56553" });
  // mislykket: sperret konto prøver fra Bergen
  await api(mf, "GET", "/api/hjem/steder", "per@eksempel.no");
  await api(mf, "POST", "/api/valhalla/kontoer/per%40eksempel.no", "sjef@skjold.no", { sperret: true });
  await fraSted("per@eksempel.no", "203.0.113.30", bergen);

  // koordinatene lagres avrundet i hendelsesloggen
  const logg = (await api(mf, "GET", "/api/valhalla/logg?epost=ola%40eksempel.no&type=innlogging", "sjef@skjold.no")).data.hendelser;
  const forste = logg.find((h) => h.land === "NO");
  assert.equal(forste.lat, 59.9); assert.equal(forste.lon, 10.8); assert.equal(forste.ip, "203.0.113.10");

  // vanlige brukere får 403, ugyldig periode 400
  assert.equal((await api(mf, "GET", "/api/valhalla/innlogginger?periode=7d", "nils@eksempel.no")).status, 403);
  assert.equal((await api(mf, "GET", "/api/valhalla/innlogginger?periode=1aar", "sjef@skjold.no")).status, 400);
  // support får lese
  await api(mf, "POST", "/api/valhalla/kontoer/stine%40test.no", "sjef@skjold.no", { rolle: "support" });
  const r = await api(mf, "GET", "/api/valhalla/innlogginger?periode=24t", "stine@test.no");
  assert.equal(r.status, 200);
  const d = r.data;
  assert.equal(d.periode, "24t");
  const sted = (land, by) => d.steder.find((x) => x.land === land && x.by === by);
  const o = sted("NO", "Oslo");
  assert.equal(o.antall, 3); assert.equal(o.unikeKontoer, 2); assert.equal(o.mislykket, 0);
  assert.equal(o.lat, 59.9); assert.equal(o.lon, 10.8); assert.equal(o.presis, true);
  assert.deepEqual(o.kontoer.map((k) => k.epost + ":" + k.antall), ["ola@eksempel.no:2", "kari@eksempel.no:1"]);
  assert.ok(o.sist > 0);
  const b = sted("NO", "Bergen");
  assert.equal(b.antall, 2); assert.equal(b.mislykket, 1); assert.equal(b.unikeKontoer, 2);
  assert.equal(b.kontoer.find((k) => k.epost === "per@eksempel.no").mislykket, 1);
  const g = sted("SE", "Gothenburg");
  assert.equal(g.presis, false); assert.deepEqual([g.lat, g.lon], [65.9, 19]);   // midtpunktet i Sverige
  // per land
  const no = d.land.find((x) => x.land === "NO");
  assert.equal(no.antall, 5); assert.equal(no.mislykket, 1); assert.equal(no.byer, 2); assert.equal(no.unikeKontoer, 3);
  assert.deepEqual([no.lat, no.lon], [61.4, 9.7]);
  // nye land: kari (NO → SE) og ola (NO → DK), men ikke den første innloggingen
  assert.deepEqual(d.nyeLand.map((x) => x.epost + ":" + x.land).sort(), ["kari@eksempel.no:SE", "ola@eksempel.no:DK"]);
  assert.equal(sted("DK", "Copenhagen").kontoer[0].nyttLand, true);
  assert.equal(sted("DK", "Copenhagen").nyeLand, 1);
  assert.ok(d.totalt.nyeLand >= 2); assert.ok(d.totalt.mislykkede >= 1);
  assert.ok(d.totalt.land >= 3); assert.ok(d.totalt.byer >= 4);
  // nytt_land står i hendelsesloggen, og loggen kan filtreres på stedet
  const nye = (await api(mf, "GET", "/api/valhalla/logg?type=nytt_land", "sjef@skjold.no")).data.hendelser;
  assert.ok(nye.some((h) => h.epost === "ola@eksempel.no" && h.land === "DK" && h.by === "Copenhagen" && /tidligere NO/.test(h.tekst)));
  const iBergen = (await api(mf, "GET", "/api/valhalla/logg?land=NO&by=Bergen", "sjef@skjold.no")).data.hendelser;
  assert.ok(iBergen.length >= 2); assert.ok(iBergen.every((h) => h.land === "NO" && h.by === "Bergen"));
  // samme land igjen: ikke nytt
  await fraSted("ola@eksempel.no", "203.0.113.21", { country: "DK", city: "Aarhus", latitude: "56.2", longitude: "10.2" });
  const nye2 = (await api(mf, "GET", "/api/valhalla/logg?type=nytt_land&epost=ola%40eksempel.no", "sjef@skjold.no")).data.hendelser;
  assert.equal(nye2.length, 1);
});
