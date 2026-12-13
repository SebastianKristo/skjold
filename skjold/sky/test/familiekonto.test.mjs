// Familiekonto: inviter én gang, velg tjenester, roller voksen/barn, barnegrenser og OIDC-claims til tjenestene.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lagMiniflare, api, B } from "./hjelp.mjs";

const b64u = (b) => Buffer.from(b).toString("base64url");
const VERIFIER = "familiekonto-pkce-verifier-som-er-lang-nok-1234567890-abcdef";
const CHALLENGE = b64u(createHash("sha256").update(VERIFIER).digest());
const MOR = "mor@test.no", FAR = "far@test.no", BARN = "barn@test.no";
const REDIR_MEDIA = "https://media.eksempel.no/api/auth/skjold/callback", REDIR_DRIVE = "https://drive.eksempel.no/api/auth/skjold/callback";

let mf, media, drive, musikk;
before(async () => {
  mf = lagMiniflare();
  media = await kobl({ kind: "skjold-media", name: "Media", urls: { remote: "https://media.eksempel.no", local: [] }, redirect_uris: [REDIR_MEDIA] });
  drive = await kobl({ kind: "skjold-drive", name: "Drive", urls: { remote: "https://drive.eksempel.no", local: [] }, redirect_uris: [REDIR_DRIVE] });
  musikk = await kobl({ kind: "skjold-musikk", name: "Musikk", urls: { remote: "https://musikk.eksempel.no", local: [] }, redirect_uris: ["https://musikk.eksempel.no/api/auth/skjold/callback"] });
  assert.equal((await api(mf, "POST", "/api/hjem/familie", MOR, { navn: "Familien Nord" })).status, 201);
});
after(async () => { await mf.dispose(); });

async function kobl(kropp) {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", MOR, { navn: "Test" })).data;
  const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel },
    body: JSON.stringify({ version: "1.0", remote: { enabled: false }, ...kropp }) });
  assert.equal(r.status, 200);
  return r.json();
}
const medlemmerAv = async (srv) => (await (await mf.dispatchFetch(B + "/api/cloud/servers/" + srv.server_id + "/members", {
  headers: { authorization: "Basic " + Buffer.from(srv.server_id + ":" + srv.server_secret).toString("base64") } })).json());
async function logInn(srv, redir, hvem) {
  const qs = new URLSearchParams({ response_type: "code", client_id: srv.oidc.client_id, redirect_uri: redir, scope: "openid profile email", state: "s",
    code_challenge: CHALLENGE, code_challenge_method: "S256", prompt: "none" });
  const r = await mf.dispatchFetch(B + "/oauth/authorize?" + qs, { headers: { "x-skjold-user": hvem }, redirect: "manual" });
  const u = new URL(r.headers.get("location"));
  if (!u.searchParams.get("code")) return { feil: u.searchParams.get("error"), beskrivelse: u.searchParams.get("error_description") };
  const t = await (await mf.dispatchFetch(B + "/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded",
    authorization: "Basic " + Buffer.from(srv.oidc.client_id + ":" + srv.oidc.client_secret).toString("base64") },
    body: new URLSearchParams({ grant_type: "authorization_code", code: u.searchParams.get("code"), redirect_uri: redir, code_verifier: VERIFIER }).toString() })).json();
  return { claims: JSON.parse(Buffer.from(t.id_token.split(".")[1], "base64url").toString()), access_token: t.access_token };
}

test("voksen med valgte tjenester: deles fra familien, invitasjon én gang, claims i id_token", async () => {
  const r = await api(mf, "POST", "/api/hjem/familie/medlemmer", MOR, { epost: FAR, rolle: "voksen", tjenester: [media.server_id, { id: drive.server_id, admin: true }] });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const far = r.data.familie.medlemmer.find((m) => m.epost === FAR);
  assert.equal(far.type, "voksen"); assert.deepEqual(far.tjenester, [media.server_id, drive.server_id]); assert.deepEqual(far.admin, [drive.server_id]);
  assert.deepEqual(r.data.familie.tjenesteValg.map((x) => x.kind).sort(), ["skjold-drive", "skjold-media", "skjold-musikk"]);
  assert.equal((await medlemmerAv(media)).find((m) => m.email === FAR).role, "member");
  assert.equal((await medlemmerAv(drive)).find((m) => m.email === FAR).role, "admin");
  assert.equal((await medlemmerAv(musikk)).find((m) => m.email === FAR), undefined);
  // invitasjonen (Skjold Post er ikke satt opp i testene, men personen er med og får lenken neste gang)
  const p = await api(mf, "GET", "/api/hjem/konto/personer", MOR);
  assert.ok(p.data.personer.find((x) => x.epost === FAR).invitert);
  const inn = await logInn(media, REDIR_MEDIA, FAR);
  assert.equal(inn.claims.skjold_rolle, "voksen"); assert.equal(inn.claims.skjold_tilgang, "member");
  assert.deepEqual(inn.claims.skjold_tjenester, ["skjold-drive", "skjold-media"]);
  assert.equal(inn.claims.barn, undefined);
  // userinfo gir de samme
  const ui = await (await mf.dispatchFetch(B + "/oauth/userinfo", { headers: { authorization: "Bearer " + inn.access_token } })).json();
  assert.equal(ui.skjold_tilgang, "member"); assert.deepEqual(ui.skjold_tjenester, ["skjold-drive", "skjold-media"]);
  const d = await (await mf.dispatchFetch(B + "/.well-known/openid-configuration")).json();
  for (const c of ["skjold_rolle", "skjold_tilgang", "skjold_tjenester", "barn", "skjold_grenser"]) assert.ok(d.claims_supported.includes(c));
});

test("barn: aldri administrator, barn: true og aldersgrense; bare tjenestene hen har fått", async () => {
  const r = await api(mf, "POST", "/api/hjem/familie/medlemmer", MOR, { epost: BARN, rolle: "barn", tjenester: [{ id: media.server_id, admin: true }], grenser: { alder: 12 } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const b = r.data.familie.medlemmer.find((m) => m.epost === BARN);
  assert.equal(b.type, "barn"); assert.deepEqual(b.admin, []); assert.deepEqual(b.grenser, { alder: 12 });
  const ml = (await medlemmerAv(media)).find((m) => m.email === BARN);
  assert.equal(ml.role, "member"); assert.equal(ml.barn, true); assert.deepEqual(ml.grenser, { alder: 12 }); assert.equal(ml.skjold_rolle, "barn");
  const inn = await logInn(media, REDIR_MEDIA, BARN);
  assert.equal(inn.claims.barn, true); assert.equal(inn.claims.skjold_rolle, "barn"); assert.deepEqual(inn.claims.skjold_grenser, { alder: 12 });
  // Drive er ikke valgt: barneprofilen slipper ikke inn
  const nei = await logInn(drive, REDIR_DRIVE, BARN);
  assert.equal(nei.feil, "access_denied"); assert.match(nei.beskrivelse, /Barneprofilen/);
  // ugyldige verdier
  assert.equal((await api(mf, "PATCH", "/api/hjem/familie/medlemmer/" + BARN, MOR, { grenser: { alder: 40 } })).status, 400);
  assert.equal((await api(mf, "PATCH", "/api/hjem/familie/medlemmer/" + BARN, MOR, { rolle: "tenåring" })).status, 400);
  assert.equal((await api(mf, "PATCH", "/api/hjem/familie/medlemmer/" + BARN, MOR, { tjenester: ["srv_finnesikke"] })).status, 404);
  assert.equal((await api(mf, "PATCH", "/api/hjem/familie/medlemmer/" + BARN, FAR, { tjenester: [] })).status, 403);
  assert.equal((await api(mf, "PATCH", "/api/hjem/familie/medlemmer/" + MOR, MOR, { rolle: "barn" })).status, 400);
});

test("endre tilgang: nye tjenester deles, de som fjernes forsvinner; delt for hånd blir stående", async () => {
  // Mor deler Musikk med barnet for hånd
  assert.equal((await api(mf, "POST", `/api/hjem/konto/servere/${musikk.server_id}/medlemmer`, MOR, { epost: BARN })).status, 200);
  const r = await api(mf, "PATCH", "/api/hjem/familie/medlemmer/" + BARN, MOR, { tjenester: [drive.server_id] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await medlemmerAv(media)).find((m) => m.email === BARN), undefined);
  assert.ok((await medlemmerAv(drive)).find((m) => m.email === BARN));
  assert.ok((await medlemmerAv(musikk)).find((m) => m.email === BARN), "delt for hånd");
  assert.deepEqual(r.data.familie.medlemmer.find((m) => m.epost === BARN).grenser, { alder: 12 }, "grensene beholdes");
  // Barnet blir voksen: grensene forsvinner
  const v = await api(mf, "PATCH", "/api/hjem/familie/medlemmer/" + BARN, MOR, { rolle: "voksen" });
  assert.deepEqual(v.data.familie.medlemmer.find((m) => m.epost === BARN).grenser, {});
  const inn = await logInn(drive, REDIR_DRIVE, BARN);
  assert.equal(inn.claims.skjold_rolle, "voksen"); assert.equal(inn.claims.barn, undefined);
});

test("ut av familien: tjenestene fra familien fjernes", async () => {
  assert.equal((await api(mf, "DELETE", "/api/hjem/familie/medlemmer/" + FAR, MOR)).status, 200);
  assert.equal((await medlemmerAv(media)).find((m) => m.email === FAR), undefined);
  assert.equal((await medlemmerAv(drive)).find((m) => m.email === FAR), undefined);
  // uten rolle og tjenester: som før (voksen, bare hjemmene)
  const r = await api(mf, "POST", "/api/hjem/familie/medlemmer", MOR, { epost: FAR });
  assert.equal(r.status, 201);
  assert.equal(r.data.familie.medlemmer.find((m) => m.epost === FAR).type, "voksen");
  assert.equal((await medlemmerAv(media)).find((m) => m.email === FAR), undefined);
  // familien oppløses: alt fra familien forsvinner
  assert.equal((await api(mf, "DELETE", "/api/hjem/familie", MOR)).status, 200);
  assert.equal((await medlemmerAv(drive)).find((m) => m.email === BARN), undefined);
  assert.ok((await medlemmerAv(musikk)).find((m) => m.email === BARN), "delt for hånd blir stående");
});
