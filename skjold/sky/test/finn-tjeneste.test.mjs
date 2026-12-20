// «Logg inn med Skjold» uten serveradresse: /finn-tjeneste gir appen adressen til serveren kontoen har (eid, delt eller
// fra familien), og /api/hjem/konto/tjenesteadresser lister dem.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, B } from "./hjelp.mjs";

const OLA = "ola@test.no", KARI = "kari@test.no", PER = "per@test.no";
let mf, drive1, drive2, bilder;
before(async () => {
  mf = lagMiniflare();
  drive1 = await kobl({ kind: "skjold-drive", name: "Drive hjemme", redirect_uris: ["skjolddrive://auth", "skjolddokument://auth", "skjoldregneark://auth", "skjoldpresentasjon://auth", "skjoldkontor://auth"], urls: { remote: "https://drive.eksempel.no/", local: ["http://192.168.1.20:8484"] } });
  drive2 = await kobl({ kind: "skjold-drive", name: "Drive hytta", urls: { remote: "https://hytte.eksempel.no", local: [] } });
  await kobl({ kind: "skjold-drive", name: "Drive uten nett", urls: { remote: "", local: ["http://192.168.1.21:8484"] } });
  bilder = await kobl({ kind: "skjold-bilder", name: "Bilder", redirect_uris: ["skjoldbilder://auth"], urls: { remote: "https://bilder.eksempel.no", local: [] } });
  await kobl({ kind: "skjold-musikk", name: "Musikk", urls: { remote: "http://musikk.eksempel.no", local: [] } });
  // Kari er med i familien til Ola og har fått Bilder
  assert.equal((await api(mf, "POST", "/api/hjem/familie", OLA, { navn: "Familien" })).status, 201);
  const r = await api(mf, "POST", "/api/hjem/familie/medlemmer", OLA, { epost: KARI, rolle: "voksen", tjenester: [bilder.server_id] });
  assert.equal(r.status, 201, JSON.stringify(r.data));
});
after(async () => { await mf.dispose(); });

async function kobl(kropp) {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", OLA, { navn: "Test" })).data;
  const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel },
    body: JSON.stringify({ version: "1.0", remote: { enabled: false }, redirect_uris: [], ...kropp }) });
  assert.equal(r.status, 200, await r.clone().text());
  return r.json();
}
const finn = (q, bruker) => mf.dispatchFetch(B + "/finn-tjeneste?" + new URLSearchParams(q), { headers: bruker ? { "x-skjold-user": bruker } : {}, redirect: "manual" });
const sted = (r) => new URL(r.headers.get("location"));

test("én server: rett tilbake til appen med adresse, navn og state", async () => {
  const r = await finn({ tjeneste: "bilder", redirect_uri: "skjoldbilder://finn", state: "abc 123" }, OLA);
  assert.equal(r.status, 302);
  const u = sted(r);
  assert.equal(u.protocol, "skjoldbilder:"); assert.equal(u.host, "finn");
  assert.equal(u.searchParams.get("server"), "https://bilder.eksempel.no");
  assert.equal(u.searchParams.get("navn"), "Bilder");
  assert.equal(u.searchParams.get("state"), "abc 123");
  // hele nøkkelen fra SERVERTYPER virker også
  const r2 = await finn({ tjeneste: "skjold-bilder", redirect_uri: "skjoldbilder://finn", state: "x" }, OLA);
  assert.equal(sted(r2).searchParams.get("server"), "https://bilder.eksempel.no");
  // hendelsen står i aktivitetsloggen, uten adressen
  const a = await api(mf, "GET", "/api/hjem/konto/aktivitet", OLA);
  const h = JSON.stringify(a.data);
  assert.match(h, /finn_tjeneste/); assert.doesNotMatch(h, /bilder\.eksempel\.no/);
});

test("flere servere: velgersiden, og valget sender tilbake med state", async () => {
  const q = { tjeneste: "drive", redirect_uri: "skjolddokument://finn", state: "s9" };
  const r = await finn(q, OLA);
  assert.equal(r.status, 200);
  const side = await r.text();
  assert.match(side, /Velg Skjold Drive-server/);
  assert.match(side, /Drive hjemme/); assert.match(side, /drive\.eksempel\.no/); assert.match(side, /hytte\.eksempel\.no/);
  assert.doesNotMatch(side, /Drive uten nett/);   // ingen offentlig https-adresse
  assert.match(side, /skjolddokument:\/\/finn\?error=avbrutt&amp;state=s9/);
  const v = await finn({ ...q, valg: drive2.server_id }, OLA);
  assert.equal(v.status, 302);
  const u = sted(v);
  assert.equal(u.searchParams.get("server"), "https://hytte.eksempel.no");
  assert.equal(u.searchParams.get("navn"), "Drive hytta");
  assert.equal(u.searchParams.get("state"), "s9");
  // et valg kontoen ikke har tilgang til, gir ingen adresse
  const f = await finn({ ...q, valg: bilder.server_id }, OLA);
  assert.equal(f.status, 404);
  assert.equal(f.headers.get("location"), null);
  // adressen uten skråstrek til slutt
  const v1 = await finn({ ...q, valg: drive1.server_id }, OLA);
  assert.equal(sted(v1).searchParams.get("server"), "https://drive.eksempel.no");
});

test("ingen server: forklaring og «Tilbake til appen» med error=ingen", async () => {
  const r = await finn({ tjeneste: "kalender", redirect_uri: "skjoldkalender://finn", state: "k1" }, OLA);
  assert.equal(r.status, 200);
  const side = await r.text();
  assert.match(side, /ikke en Skjold Kalender-server koblet til Skjold Cloud/);
  assert.match(side, /Tilbake til appen/);
  assert.match(side, /skjoldkalender:\/\/finn\?error=ingen&amp;state=k1/);
  // en server uten https-adresse teller ikke, men siden sier hvorfor
  const m = await (await finn({ tjeneste: "musikk", redirect_uri: "skjoldmusikk://finn", state: "m" }, OLA)).text();
  assert.match(m, /ingen offentlig adresse/);
  // en konto uten servere
  assert.match(await (await finn({ tjeneste: "drive", redirect_uri: "skjolddrive://finn" }, PER)).text(), /error=ingen/);
});

test("tilgang via familien: Kari finner Bilder til Ola, men ikke Drive", async () => {
  const u = sted(await finn({ tjeneste: "bilder", redirect_uri: "skjoldbilder://finn", state: "f" }, KARI));
  assert.equal(u.searchParams.get("server"), "https://bilder.eksempel.no");
  assert.equal(u.searchParams.get("state"), "f");
  assert.match(await (await finn({ tjeneste: "drive", redirect_uri: "skjolddrive://finn", state: "f" }, KARI)).text(), /error=ingen/);
  const t = await api(mf, "GET", "/api/hjem/konto/tjenesteadresser", KARI);
  assert.equal(t.status, 200);
  assert.deepEqual(t.data.tjenester, [{ kind: "skjold-bilder", produkt: "Skjold Bilder", navn: "Bilder", adresse: "https://bilder.eksempel.no", eier: false }]);
});

test("ugyldig redirect_uri avvises uten viderekobling", async () => {
  for (const redirect_uri of ["https://ond.no/finn", "http://localhost/finn", "javascript:alert(1)//finn", "ond://finn", "noe.annet.app://finn",
    "skjolddrive://ond.no", "skjolddrive://finn/x", "skjolddrive://finn?x=1", "skjolddrive://finn#x", "skjold drive://finn", ""]) {
    for (const bruker of [OLA, null]) {
      const r = await finn({ tjeneste: "drive", redirect_uri, state: "s" }, bruker);
      assert.equal(r.status, 400, redirect_uri);
      assert.equal(r.headers.get("location"), null, redirect_uri);
    }
  }
  // ukjent tjeneste
  assert.equal((await finn({ tjeneste: "ukjent", redirect_uri: "skjolddrive://finn" }, OLA)).status, 400);
});

test("uten økt: innloggingen med passkey, og så tilbake hit", async () => {
  const q = { tjeneste: "drive", redirect_uri: "skjolddrive://finn", state: "s1" };
  const r = await finn(q, null);
  assert.equal(r.status, 401);
  const side = await r.text();
  assert.match(side, /Logg inn med Skjold/);
  const n = JSON.parse(/const N=("[^"]*")/.exec(side)[1].replace(/\\u003c/g, "<"));
  assert.equal(n, "/finn-tjeneste?" + new URLSearchParams(q));
  assert.match(side, /A=1/);   // passkeyen starter med en gang
  assert.match(await (await finn({ ...q, login_hint: "passord" }, null)).text(), /A=0/);
  // etter innloggingen gir samme adresse svaret
  assert.equal((await mf.dispatchFetch(B + n, { headers: { "x-skjold-user": OLA }, redirect: "manual" })).status, 200);
});

test("tjenesteadresser: alle tjenestene til eieren, med offentlig adresse når den finnes", async () => {
  const t = await api(mf, "GET", "/api/hjem/konto/tjenesteadresser", OLA);
  assert.equal(t.status, 200);
  const d = t.data.tjenester;
  assert.equal(d.length, 5);
  assert.ok(d.every((x) => x.eier === true && x.kind && x.produkt && x.navn && "adresse" in x));
  assert.equal(d.find((x) => x.navn === "Drive uten nett").adresse, "");
  assert.equal(d.find((x) => x.navn === "Musikk").adresse, "");
  assert.equal(d.find((x) => x.navn === "Drive hjemme").adresse, "https://drive.eksempel.no");
  assert.equal((await mf.dispatchFetch(B + "/api/hjem/konto/tjenesteadresser")).status, 401);
});

test("appens metode åpner riktig skjerm og passordbytte forbruker hintet også med aktiv SSO", async () => {
  const q = { tjeneste: "bilder", redirect_uri: "skjoldbilder://finn", state: "retur" };
  for (const login_hint of ["qr", "reset", "passord", "meny", "ukjent"]) {
    const side = await (await finn({ ...q, login_hint })).text();
    assert.ok(side.includes('data-start="' + (login_hint === "ukjent" ? "start" : login_hint) + '"'));
  }
  const side = await (await finn({ ...q, login_hint: "reset" }, OLA)).text();
  assert.match(side, /data-start="reset"/);
  assert.match(side, /state=retur/);
  assert.doesNotMatch(side, /login_hint=reset/);
});

test("Drive på iOS fortsetter med registrert klient og PKCE i samme økt", async () => {
  const q = { tjeneste: "drive", redirect_uri: "skjolddrive://finn", valg: drive1.server_id,
    state: "test", code_challenge: "x".repeat(43), client_id: "feil" };
  const r = await finn(q, OLA);
  assert.equal(r.status, 302);
  const u = new URL(r.headers.get("location"), B);
  assert.equal(u.pathname, "/oauth/authorize");
  assert.equal(u.searchParams.get("client_id"), drive1.oidc.client_id);
  assert.equal(u.searchParams.get("code_challenge"), q.code_challenge);
  assert.equal(u.searchParams.get("redirect_uri"), "skjolddrive://auth");
  assert.equal(u.searchParams.get("state"), "test");
  // Med samtykket som finnes fra før, skal appen få både kode og server i samme retur.
  u.searchParams.set("scope", "openid profile email");
  u.searchParams.set("server", "https://feil.eksempel.no");
  const auth = await mf.dispatchFetch(u.href, { headers: { "x-skjold-user": OLA }, redirect: "manual" });
  assert.equal(auth.status, 302);
  const retur = sted(auth);
  assert.equal(retur.protocol, "skjolddrive:");
  assert.equal(retur.host, "auth");
  assert.equal(retur.searchParams.get("state"), q.state);
  assert.equal(retur.searchParams.get("iss"), B);
  assert.equal(retur.searchParams.get("server"), "https://drive.eksempel.no");
  assert.equal(retur.searchParams.get("client_id"), drive1.oidc.client_id);
  assert.ok(retur.searchParams.get("code"));
  assert.equal(sted(await finn({...q,code_challenge:""}, OLA)).host,"finn");
  for (const navn of ["dokument", "regneark", "presentasjon", "kontor", "bilder"]) {
    const valg = navn === "bilder" ? bilder.server_id : drive1.server_id;
    const tjeneste = navn === "bilder" ? "bilder" : "drive";
    const r = await finn({...q, tjeneste, valg, redirect_uri:"skjold"+navn+"://finn"}, OLA);
    const auth = new URL(r.headers.get("location"), B);
    assert.equal(auth.pathname, "/oauth/authorize");
    assert.equal(auth.searchParams.get("redirect_uri"),"skjold"+navn+"://auth");
    assert.equal(auth.searchParams.get("client_id"),navn === "bilder" ? bilder.oidc.client_id : drive1.oidc.client_id);
  }
  assert.equal(sted(await finn({...q,redirect_uri:"skjoldbilder://finn"}, OLA)).host,"finn");
});
