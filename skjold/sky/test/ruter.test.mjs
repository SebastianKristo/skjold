// Sidene Workeren lager selv må nå Workeren. Står en sti ikke i run_worker_first (wrangler.toml), svarer Cloudflare
// med web-appen (SPA-fallback) for navigering i nettleseren. Slik havnet «Logg inn med Skjold» uten serveradresse
// (/finn-tjeneste) på høyttaler-appen i stedet for å sende brukeren tilbake til appen.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lagMiniflare, api, B } from "./hjelp.mjs";

const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
const kode = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const forst = JSON.parse(/^run_worker_first\s*=\s*(\[[^\]]*\])/m.exec(toml)[1]);
/** Samme regel som Cloudflare: «/x/*» dekker alt under /x/, ellers nøyaktig sti. */
const dekket = (sti) => forst.some((m) => (m.endsWith("/*") ? sti.startsWith(m.slice(0, -1)) : sti === m));

test("alle stiene ruteren i Workeren svarer på, står i run_worker_first", () => {
  // Ruteren: fra «const hoved = {» til web-UI-delen (ASSETS)
  const fra = kode.indexOf("const hoved = {"), til = kode.indexOf("// --- web-UI", fra);
  assert.ok(fra > 0 && til > fra, "fant ikke ruteren i src/index.js");
  const del = kode.slice(fra, til);
  const stier = new Set();
  for (const m of del.matchAll(/p === "(\/[^"]*)"/g)) stier.add(m[1]);
  for (const m of del.matchAll(/p\.startsWith\("(\/[^"]*)"\)/g)) stier.add(m[1].endsWith("/") ? m[1] + "x" : m[1]);
  assert.ok(stier.has("/finn-tjeneste") && stier.has("/inn"), "uventet ruter: " + [...stier].join(" "));
  const mangler = [...stier].filter((s) => !dekket(s));
  assert.deepEqual(mangler, [], "mangler i run_worker_first: " + mangler.join(", "));
});

test("innloggingssidene og appflyten er med", () => {
  for (const s of ["/finn-tjeneste", "/finn-tjeneste/", "/oauth/authorize", "/inn", "/epost-inn", "/inviter/abc", "/koble"]) assert.ok(dekket(s), s);
});

let mf;
before(() => { mf = lagMiniflare(); });
after(async () => { await mf.dispose(); });

test("uten økt: innloggingen sender tilbake til samme /finn-tjeneste med hele spørringen", async () => {
  const q = new URLSearchParams({ tjeneste: "bilder", redirect_uri: "skjoldbilder://finn", state: "a b&c" });
  const r = await mf.dispatchFetch(B + "/finn-tjeneste?" + q, { redirect: "manual", headers: { "sec-fetch-mode": "navigate" } });
  assert.equal(r.status, 401);
  const side = await r.text();
  const n = JSON.parse(/const N=("(?:[^"\\]|\\.)*")/.exec(side)[1]);
  const u = new URL(n, B);
  assert.equal(u.pathname, "/finn-tjeneste");
  assert.equal(u.searchParams.get("tjeneste"), "bilder");
  assert.equal(u.searchParams.get("redirect_uri"), "skjoldbilder://finn");
  assert.equal(u.searchParams.get("state"), "a b&c");
  // «Fortsett»-lenken (Android Custom Tabs) peker på samme sted
  const lenke = /<a class="b" id="vi" href="([^"]*)"/.exec(side);
  assert.ok(lenke, "mangler «Fortsett»-lenken");
  assert.equal(lenke[1].replace(/&amp;/g, "&"), n);
  assert.match(side, /function videre\(\)\{location\.replace\(N\)/);
  assert.doesNotMatch(side, /location\.replace\(N\);\}catch/);   // begge veiene går gjennom videre()
});

test("uten økt: /oauth/authorize sender tilbake til seg selv, og svaret går til appens skjema", async () => {
  const OLA = "ola@test.no", REDIR = "skjoldbilder://inn";
  const lag = await api(mf, "POST", "/api/hjem/konto/apper", OLA, { navn: "Skjold Bilder", redirects: [REDIR] });
  assert.equal(lag.status, 201, JSON.stringify(lag.data));
  const q = new URLSearchParams({ response_type: "code", client_id: lag.data.klient.id, redirect_uri: REDIR, scope: "openid profile email",
    state: "st-1", code_challenge: "a".repeat(43), code_challenge_method: "S256", login_hint: "passkey" });
  const r = await mf.dispatchFetch(B + "/oauth/authorize?" + q, { redirect: "manual" });
  assert.equal(r.status, 401);
  const n = JSON.parse(/const N=("(?:[^"\\]|\\.)*")/.exec(await r.text())[1]);
  const u = new URL(n, B);
  assert.equal(u.pathname, "/oauth/authorize");
  for (const [k, v] of q) assert.equal(u.searchParams.get(k), v, k);
  // innlogget: samme adresse gir samtykket, og «Fortsett» sender koden til appens skjema
  const s1 = await mf.dispatchFetch(B + n, { redirect: "manual", headers: { "x-skjold-user": OLA } });
  assert.equal(s1.status, 200);
  const side = await s1.text();
  const felt = Object.fromEntries([...side.matchAll(/name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2].replace(/&amp;/g, "&")]));
  const cookie = (s1.headers.get("set-cookie") || "").split(";")[0];
  const s2 = await mf.dispatchFetch(B + "/oauth/authorize", { method: "POST", redirect: "manual",
    headers: { "x-skjold-user": OLA, cookie, "content-type": "application/x-www-form-urlencoded", origin: B },
    body: new URLSearchParams({ ...felt, svar: "ja" }).toString() });
  assert.equal(s2.status, 302);
  const ut = new URL(s2.headers.get("location"));
  assert.equal(ut.protocol, "skjoldbilder:");
  assert.equal(ut.searchParams.get("state"), "st-1");
  assert.ok(ut.searchParams.get("code"));
});
