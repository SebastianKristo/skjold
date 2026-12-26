import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { kortKjennemerke, sha256, utstederFraPem } from "./kjennemerke.ts";
import { lokalAdresse } from "./SkjoldPlassholder.ts";
import * as lag from "./SkjoldAuth.ts";

// Et testsertifikat uten verdi. Kjennemerket er regnet ut med openssl x509 -fingerprint -sha256.
const pem = `-----BEGIN CERTIFICATE-----
MIIBsTCCAVegAwIBAgIUdlzupIVohbGPm0AwZDNPkFyF3dkwCgYIKoZIzj0EAwIw
LTESMBAGA1UECgwJU2tqb2xkIE9TMRcwFQYDVQQDDA5Ta2pvbGQgT1MgdGVzdDAg
Fw0yNjEyMjUxNjA0MjZaGA8yMTI2MTIwMTE2MDQyNlowLTESMBAGA1UECgwJU2tq
b2xkIE9TMRcwFQYDVQQDDA5Ta2pvbGQgT1MgdGVzdDBZMBMGByqGSM49AgEGCCqG
SM49AwEHA0IABPqN0LdYrZGjrb/5ZCQCnzZbPTIYgDDTkn03/jUbxWLil2MZMtBX
bjPNN3B+HoZwemOKNqbvkJ9ER+GyiW5btKKjUzBRMB0GA1UdDgQWBBQvgAhMpYtp
GGmFN6AAacWS6zXA7jAfBgNVHSMEGDAWgBQvgAhMpYtpGGmFN6AAacWS6zXA7jAP
BgNVHRMBAf8EBTADAQH/MAoGCCqGSM49BAMCA0gAMEUCIQCBZhTYunbn0lbnz+dt
2cRnN22sneZd4tKjdvHfiiGL+gIgcRgs3vNdwDPg6uMDw25lHbKzJjuPM/yco1+r
FDrjwww=
-----END CERTIFICATE-----
`;
const pin = "sha256:0bbc71acc3b3da78eb0bc5e4e1816884217afd7360c904a9d6f2128434aa2c59";
const annen = "sha256:" + "0".repeat(64);
const proof = "a".repeat(64), ref = "b".repeat(32), token = "skm_" + "c".repeat(64);
const lokal = "https://192.168.1.20:8443";
const svar = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body, text: async () => body });
const feil = (kode) => (e) => e instanceof lag.InnloggingFeil && e.kode === kode;
const signal = () => new AbortController().signal;

// Serveren svarer likt på begge veier. Testen ser hvilken vei appen bruker.
function enhet({ sertifikat = svar(200, pem), start = { pin }, hent = { pin }, adresser, mer = {} } = {}) {
  const apent = [], laast = [], vist = [], koblet = [];
  const ruter = (url) =>
    url.endsWith("/skjold-ca.crt") ? sertifikat
    : url.endsWith("/api/pair-start") ? svar(200, { code: "123456", proof, ref, trust: start })
    : url.endsWith("/api/pair-claim") ? svar(200, { app: "finans", token, trust: hent, addresses: adresser })
    : svar(200, { id: "konto" });
  let tid = 0;
  return {
    apent, laast, vist, koblet,
    hent: async (url) => { apent.push(url); const s = ruter(url); if (s instanceof Error) throw s; return s; },
    hentLaast: async (utsteder, url) => { laast.push([utsteder.pin, url]); return ruter(url); },
    na: () => tid,
    vent: async (ms) => { tid += ms; },
    aktiv: () => true,
    visKode: async (...a) => { vist.push(a); return true; },
    apne: async () => {},
    koble: async (...a) => { koblet.push(a); },
    ...mer,
  };
}

test("kjennemerket er SHA-256 over DER, likt openssl", () => {
  assert.equal(utstederFraPem(pem).pin, pin);
  for (const lengde of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000]) {
    const data = new Uint8Array(lengde).map((_, i) => (i * 37) % 256);
    assert.equal(sha256(data), createHash("sha256").update(data).digest("hex"), String(lengde));
  }
});

test("bare nøyaktig ett sertifikat godtas", () => {
  for (const tekst of ["", "<html></html>", pem + pem, pem.replace("CERTIFICATE", "PRIVATE KEY"), "-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----"])
    assert.throws(() => utstederFraPem(tekst));
});

test("de første 20 tegnene vises i grupper på fire", () => {
  assert.equal(kortKjennemerke("sha256:abcd1234ef567890abcd99887766"), "ABCD 1234 EF56 7890 ABCD");
  assert.match(kortKjennemerke(pin), /^([0-9A-F]{4} ){4}[0-9A-F]{4}$/);
});

test("lokale adresser er skjold.local og de private nettene", () => {
  for (const a of ["https://skjold.local", "https://Skjold.local:8443", lokal, "https://10.0.0.5", "https://172.16.0.1", "https://172.31.255.1:8443"])
    assert.ok(lokalAdresse(a), a);
  for (const a of ["https://sky.eksempel.no", "https://skjold.local.eksempel.no", "https://172.32.0.1", "https://172.15.0.1", "https://192.169.1.1", "https://8.8.8.8", "https://10.eksempel.no", "https://10.0.0.999"])
    assert.ok(!lokalAdresse(a), a);
});

test("lokal adresse: alt etter utstederen går låst, og utstederen lagres med tilgangen", async () => {
  const d = enhet();
  assert.equal(await lag.parMedSkjold(lokal, d, signal()), "innlogget");
  assert.deepEqual(d.apent, [lokal + "/skjold-ca.crt"]);
  assert.deepEqual(d.laast.map(([p, url]) => [p, new URL(url).pathname]), [[pin, "/api/pair-start"], [pin, "/api/pair-claim"], [pin, "/api/me"]]);
  assert.deepEqual(d.vist, [["123456", lokal, kortKjennemerke(pin)]]);
  assert.deepEqual(d.koblet, [["https://192.168.1.20:18586", token, "konto", utstederFraPem(pem)]]);
});

test("låsen følger adressen serveren oppgir", async () => {
  const local = "https://192.168.1.20:18586/", external = "https://finans.eksempel.no/";
  const hjemme = enhet({ adresser: { local, external } });
  await lag.parMedSkjold(lokal, hjemme, signal());
  assert.deepEqual(hjemme.laast.at(-1), [pin, "https://192.168.1.20:18586/api/me"]);
  assert.deepEqual(hjemme.koblet, [["https://192.168.1.20:18586", token, "konto", utstederFraPem(pem)]]);
  const bareUte = enhet({ adresser: { local: "", external } });
  await lag.parMedSkjold(lokal, bareUte, signal());
  assert.equal(bareUte.apent.at(-1), "https://finans.eksempel.no/api/me");
  assert.deepEqual(bareUte.koblet, [["https://finans.eksempel.no", token, "konto", null]]);
});

test("offentlig adresse låses ikke, og utstederen hentes ikke", async () => {
  const d = enhet();
  assert.equal(await lag.parMedSkjold("sky.eksempel.no", d, signal()), "innlogget");
  assert.ok(!d.apent.some((url) => url.includes("skjold-ca")));
  assert.deepEqual(d.laast, []);
  assert.equal(d.vist[0][2], "");
  assert.equal(d.koblet[0][3], null);
});

test("server uten egen utsteder: ingen låsing og ingenting å vise", async () => {
  for (const d of [enhet({ sertifikat: svar(404, {}), start: null, hent: null }), enhet({ start: null, hent: null })]) {
    assert.equal(await lag.parMedSkjold(lokal, d, signal()), "innlogget");
    assert.equal(d.vist[0][2], "");
    assert.equal(d.koblet[0][3], null);
  }
});

test("ulikt kjennemerke stopper paringen før koden vises og før tilgangen lagres", async () => {
  const forst = enhet({ start: { pin: annen } });
  await assert.rejects(lag.parMedSkjold(lokal, forst, signal()), feil("feil-kjennemerke"));
  assert.deepEqual(forst.vist, []);
  const sist = enhet({ hent: { pin: annen } });
  await assert.rejects(lag.parMedSkjold(lokal, sist, signal()), feil("feil-kjennemerke"));
  assert.ok(!sist.laast.some(([, url]) => url.endsWith("/api/me")));
  assert.deepEqual([...forst.koblet, ...sist.koblet], []);
});

test("annen utsteder i håndtrykket gir sin egen feil", async () => {
  const nei = async () => { throw new lag.InnloggingFeil("feil-kjennemerke"); };
  await assert.rejects(lag.parMedSkjold(lokal, enhet({ mer: { hentLaast: nei } }), signal()), feil("feil-kjennemerke"));
  await assert.rejects(lag.parMedSkjold(lokal, enhet({ mer: { koble: nei } }), signal()), feil("feil-kjennemerke"));
  assert.equal(await lag.fortsett(async () => "issuer"), "feil-kjennemerke");
});

test("ukjent sertifikat godtas aldri: første henting stopper paringen", async () => {
  const d = enhet({ sertifikat: Error("sertifikatet er ikke klarert") });
  await assert.rejects(lag.parMedSkjold(lokal, d, signal()), feil("ingen-kontakt"));
  assert.equal(d.apent.length, 1);
  assert.deepEqual([...d.laast, ...d.vist, ...d.koblet], []);
  await assert.rejects(lag.parMedSkjold(lokal, enhet({ sertifikat: svar(200, "<html>") }), signal()), feil("ugyldig-svar"));
});
