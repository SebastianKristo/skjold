// Oppdatering inne i appen: utvidelsen (lib/oppdatering.js) og chrome-koden i skjold.cfg (skjoldOppdatering).
// skjold.cfg kjøres med falske Firefox-objekter, og oppdateringen med et falskt miljø (ingen nett, ingen filer).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import os from "node:os";
import {
  sammenlignVersjoner, lesVersjonJson, sjekkOppdatering, erLokaltBygg, plattformFor, VERSJON_URL,
} from "../lib/oppdatering.js";

const NETTLESER = path.join(import.meta.dirname, "..", "..");
const FF = path.join(NETTLESER, "firefox");
const sha = (tekst) => crypto.createHash("sha256").update(tekst).digest("hex");

const FILER = { mac: "skjold-nettleser-mac.dmg", windows: "skjold-nettleser-windows-x64.zip", linux: "skjold-nettleser-linux-x86_64.tar.gz" };
const INNHOLD = { mac: "falsk dmg", windows: "falsk zip", linux: "falsk tar" };
const lagVersjonJson = (versjon = "1.43", ekstra = {}) => JSON.stringify({
  versjon, bygget: "2026-12-05T10:00:00Z", firefox: "140.5.0esr", filer: FILER,
  sha256: { mac: sha(INNHOLD.mac), windows: sha(INNHOLD.windows), linux: sha(INNHOLD.linux) }, ...ekstra,
});

// Kjører skjold.cfg og gir tilbake skjoldOppdatering (via skjoldTestKrok) og prefsene.
function kjorCfg(versjon) {
  let kode = fs.readFileSync(path.join(FF, "skjold.cfg"), "utf8");
  if (versjon) kode = kode.replace("@SKJOLD_VERSJON@", versjon); // det lag.sh gjør
  const standard = {}, bruker = {};
  let oppdatering = null;
  const observerere = [];
  const g = {
    pref: (n, v) => { bruker[n] = v; },
    defaultPref: (n, v) => { standard[n] = v; },
    Services: {
      prefs: { getStringPref: (n, d) => bruker[n] ?? standard[n] ?? d, setStringPref: (n, v) => { bruker[n] = v; } },
      dirsvc: { get: () => ({ append() {}, exists: () => false }) },
      io: { newFileURI: () => "" },
      obs: { addObserver: (o, t) => observerere.push(t), removeObserver() {} },
      vc: { compare: () => 0 },
    },
    Components: {
      interfaces: { nsIFile: {}, nsIStyleSheetService: {} },
      classes: {},
      utils: { reportError: (e) => { throw new Error("reportError: " + e); } },
    },
    ChromeUtils: {},
    skjoldTestKrok: (o) => { oppdatering = o; },
  };
  new Function(...Object.keys(g), kode)(...Object.values(g));
  return { o: oppdatering, standard, bruker, observerere };
}

// ---------- versjoner ----------

const SAMMENLIGNINGER = [
  ["1.10", "1.9", 1], ["1.9", "1.10", -1], ["1.42", "1.42", 0], ["1.42", "1.42.0", 0],
  ["2", "1.999", 1], ["1.0.1", "1", 1], ["0", "1.1", -1], ["0.1.0", "1.1", -1],
];

test("versjonssammenligning: utvidelsen og skjold.cfg er enige", () => {
  const { o } = kjorCfg("1.42");
  for (const [a, b, svar] of SAMMENLIGNINGER) {
    assert.equal(sammenlignVersjoner(a, b), svar, `${a} mot ${b} (utvidelsen)`);
    assert.equal(o.sammenlign(a, b), svar, `${a} mot ${b} (skjold.cfg)`);
  }
});

test("lokale bygg: versjon 0 i skjold.cfg og 0.x i utvidelsen", () => {
  assert.equal(kjorCfg().o.versjon, "0", "plassholderen står igjen");
  const { o, bruker, standard, observerere } = kjorCfg("1.57");
  assert.equal(o.versjon, "1.57");
  assert.equal(bruker["skjold.versjon"], "1.57");
  assert.equal(standard["skjold.oppdatering.sjekk"], true);
  assert.ok(observerere.includes("browser-delayed-startup-finished"));
  assert.equal(kjorCfg("ikke;en;versjon").o.versjon, "0");
  assert.equal(erLokaltBygg("0.1.0"), true);
  assert.equal(erLokaltBygg("0"), true);
  assert.equal(erLokaltBygg("1.57"), false);
});

// ---------- versjon.json ----------

test("versjon.json: gyldig fil leses likt begge steder", () => {
  const { o } = kjorCfg("1.42");
  const a = lesVersjonJson(lagVersjonJson());
  const b = o.lesVersjonJson(lagVersjonJson());
  assert.equal(a.versjon, "1.43");
  assert.equal(a.firefox, "140.5.0esr");
  assert.deepEqual(a.filer, FILER);
  assert.deepEqual(b.filer, FILER);
  assert.equal(b.sha256.linux, sha(INNHOLD.linux));
});

test("versjon.json: feil avvises begge steder", () => {
  const { o } = kjorCfg("1.42");
  const gyldig = JSON.parse(lagVersjonJson());
  const feil = [
    "ikke json",
    "null",
    JSON.stringify({ ...gyldig, versjon: "1.43-beta" }),
    JSON.stringify({ ...gyldig, versjon: 143 }),
    JSON.stringify({ ...gyldig, filer: undefined }),
    JSON.stringify({ ...gyldig, filer: { ...FILER, mac: "../../etc/passwd" } }),
    JSON.stringify({ ...gyldig, filer: { ...FILER, linux: "a/b.tar.gz" } }),
    JSON.stringify({ ...gyldig, sha256: { ...gyldig.sha256, windows: "abc" } }),
    JSON.stringify({ ...gyldig, sha256: undefined }),
  ];
  for (const t of feil) {
    assert.throws(() => lesVersjonJson(t), Error, t);
    assert.throws(() => o.lesVersjonJson(t), (e) => e.name === "OppdateringsFeil", t);
  }
});

test("utvidelsen: sjekkOppdatering finner ny versjon, ingen ny, og tåler feil", async () => {
  const hentet = [];
  const hent = (tekst, status = 200) => async (url) => {
    hentet.push(url);
    return { ok: status === 200, status, text: async () => tekst };
  };
  const ny = await sjekkOppdatering({ hent: hent(lagVersjonJson("1.43")), naa: "1.42", plattform: "mac", tid: 5 });
  assert.equal(ny.ny, "1.43");
  assert.equal(ny.feil, null);
  assert.equal(hentet[0], VERSJON_URL + "?t=5");
  assert.ok(VERSJON_URL.startsWith("https://github.com/SebastianKristo/skjold/releases/download/nettleser-latest/"));

  assert.equal((await sjekkOppdatering({ hent: hent(lagVersjonJson("1.42")), naa: "1.42", plattform: "mac" })).ny, null);
  assert.equal((await sjekkOppdatering({ hent: hent(lagVersjonJson("1.41")), naa: "1.42", plattform: "mac" })).ny, null);
  const utenMac = lagVersjonJson("1.50", { filer: { linux: FILER.linux } });
  assert.equal((await sjekkOppdatering({ hent: hent(utenMac), naa: "1.42", plattform: "mac" })).ny, null);
  const feil = await sjekkOppdatering({ hent: hent("", 404), naa: "1.42", plattform: "linux" });
  assert.equal(feil.ny, null);
  assert.match(feil.feil, /404/);
  assert.equal(plattformFor("win"), "windows");
});

// ---------- filer og steder per plattform ----------

test("skjold.cfg: riktig fil per plattform", () => {
  const { o } = kjorCfg("1.42");
  const info = o.lesVersjonJson(lagVersjonJson());
  assert.equal(o.plattformFor("Darwin"), "mac");
  assert.equal(o.plattformFor("WINNT"), "windows");
  assert.equal(o.plattformFor("Linux"), "linux");
  assert.equal(o.plattformFor("FreeBSD"), null);
  for (const p of ["mac", "windows", "linux"]) {
    const f = o.velgFil(info, p);
    assert.equal(f.navn, FILER[p]);
    assert.equal(f.sha256, sha(INNHOLD[p]));
    assert.equal(f.url, "https://github.com/SebastianKristo/skjold/releases/download/nettleser-latest/" + FILER[p]);
  }
  assert.throws(() => o.velgFil(info, null), /plattformen/);
  assert.throws(() => o.velgFil(o.lesVersjonJson(lagVersjonJson("1.43", { filer: { linux: FILER.linux } })), "mac"), /plattformen/);
});

test("skjold.cfg: finner appen og mappen ved siden av", () => {
  const { o } = kjorCfg("1.42");
  assert.deepEqual(o.finnSteder("mac", "/Applications/Skjold Nettleser.app/Contents/Resources"), {
    gammel: "/Applications/Skjold Nettleser.app",
    forelder: "/Applications",
    ny: "/Applications/.skjold-bifrost-ny.app",
  });
  assert.deepEqual(o.finnSteder("linux", "/home/ola/Programmer/skjold-nettleser/firefox"), {
    gammel: "/home/ola/Programmer/skjold-nettleser",
    forelder: "/home/ola/Programmer",
    ny: "/home/ola/Programmer/skjold-nettleser.ny",
  });
  assert.deepEqual(o.finnSteder("windows", "C:\\Programmer\\Skjold Nettleser\\firefox"), {
    gammel: "C:\\Programmer\\Skjold Nettleser",
    forelder: "C:\\Programmer",
    ny: "C:\\Programmer\\Skjold Nettleser.ny",
  });
  assert.throws(() => o.finnSteder("mac", "/usr/lib/firefox"), /Skjold Bifrost\.app/);
  assert.throws(() => o.finnSteder("linux", "/usr/lib/firefox-esr"), /programmappen/);
});

// ---------- selve oppdateringen med et falskt miljø ----------

function falskMiljo(plattform, ekstra = {}) {
  const logg = [];
  const gred = {
    mac: "/Applications/Skjold Nettleser.app/Contents/Resources",
    linux: "/home/ola/skjold-nettleser/firefox",
    windows: "C:\\Programmer\\Skjold Nettleser\\firefox",
  }[plattform];
  const filer = {};
  const m = {
    plattform, versjon: "1.42", gred, pid: 4242,
    powershell: "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
    skript: "/tmp/skjold-oppdatering/oppdater." + (plattform === "windows" ? "ps1" : "sh"),
    logg: "/tmp/skjold-oppdatering/oppdatering.log",
    loggInnhold: "",
    filer, logg_: logg,
    tmp: (navn) => "/tmp/skjold-oppdatering/" + navn,
    status: (t) => logg.push(["status", t]),
    hentTekst: async (url) => { logg.push(["hent", url]); return lagVersjonJson("1.43"); },
    kanSkrive: async (mappe) => { logg.push(["kanSkrive", mappe]); return true; },
    lastNed: async (url, sti) => { logg.push(["lastNed", url, sti]); filer[sti] = INNHOLD[plattform]; },
    sha256: async (sti) => sha(filer[sti]),
    slett: async (sti) => { logg.push(["slett", sti]); delete filer[sti]; },
    klargjorSkript: async () => logg.push(["skript"]),
    kjor: async (program, args) => { logg.push(["kjor", program, args]); return 0; },
    lesLogg: async () => m.loggInnhold,
    startLosrevet: async (program, args) => logg.push(["losrevet", program, args]),
    avslutt: () => logg.push(["avslutt"]),
    ...ekstra,
  };
  return m;
}
const steg = (m, navn) => m.logg_.filter((l) => l[0] === navn);

for (const plattform of ["mac", "linux", "windows"]) {
  test(`skjold.cfg: oppdatering på ${plattform} laster ned riktig fil, forbereder, bytter og avslutter`, async () => {
    const { o } = kjorCfg("1.42");
    const m = falskMiljo(plattform);
    const info = await o.sjekk(m);
    assert.equal(info.versjon, "1.43");
    await o.oppdater(m, info);
    const [lastNed] = steg(m, "lastNed");
    assert.ok(lastNed[1].endsWith("/" + FILER[plattform]), lastNed[1]);
    const [forbered] = steg(m, "kjor");
    const [bytt] = steg(m, "losrevet");
    const steder = o.finnSteder(plattform, m.gred);
    if (plattform === "windows") {
      assert.equal(forbered[1], m.powershell);
      assert.ok(forbered[2].includes("Forbered") && forbered[2].includes(steder.gammel) && forbered[2].includes(steder.ny));
      assert.ok(bytt[2].includes("Bytt") && bytt[2].includes("4242") && bytt[2].includes("-Logg"));
    } else {
      assert.equal(forbered[1], "/bin/sh");
      assert.deepEqual(forbered[2].slice(4), [m.skript, "forbered-" + plattform, "/tmp/skjold-oppdatering/" + FILER[plattform], steder.gammel, steder.ny]);
      assert.deepEqual(bytt[2].slice(4), [m.skript, "bytt", plattform, "4242", steder.gammel, steder.ny]);
      assert.match(bytt[2][1], /nohup/);
    }
    assert.equal(steg(m, "avslutt").length, 1);
    // Rekkefølgen: bytt startes før nettleseren avslutter.
    const navn = m.logg_.map((l) => l[0]);
    assert.ok(navn.indexOf("losrevet") < navn.indexOf("avslutt"));
  });
}

test("skjold.cfg: feil SHA-256 avvises, filen slettes og ingenting endres", async () => {
  const { o } = kjorCfg("1.42");
  const m = falskMiljo("mac", {});
  m.lastNed = async (url, sti) => { m.filer[sti] = "noe annet enn det som ble bygget"; };
  await assert.rejects(o.oppdater(m, await o.sjekk(m)), (e) => e.name === "OppdateringsFeil" && /SHA-256/.test(e.message));
  assert.equal(steg(m, "kjor").length, 0, "ingen skript kjørt");
  assert.equal(steg(m, "losrevet").length, 0);
  assert.equal(steg(m, "avslutt").length, 0);
  assert.equal(Object.keys(m.filer).length, 0, "nedlastingen er slettet");
});

test("skjold.cfg: mappe uten skrivetilgang gir tydelig melding", async () => {
  const { o } = kjorCfg("1.42");
  const m = falskMiljo("mac", { kanSkrive: async () => false });
  await assert.rejects(o.oppdater(m, await o.sjekk(m)),
    (e) => e.ikkeSkrivbar === true && /\/Applications/.test(e.message) && /kan du ikke skrive/.test(e.message));
  assert.equal(steg(m, "lastNed").length, 0);
});

test("skjold.cfg: feil i forberedelsen vises med meldingen fra skriptet", async () => {
  const { o } = kjorCfg("1.42");
  const m = falskMiljo("linux", { kjor: async () => 1 });
  m.loggInnhold = "noe\nFeil: den nye versjonen bruker en annen profilmappe (x, ikke y)\n";
  await assert.rejects(o.oppdater(m, await o.sjekk(m)),
    (e) => /annen profilmappe/.test(e.message) && /gamle versjonen er urørt/.test(e.message));
  assert.equal(steg(m, "losrevet").length, 0);
  assert.equal(steg(m, "avslutt").length, 0);
});

test("skjold.cfg: ingen ny versjon gir null", async () => {
  const { o } = kjorCfg("1.43");
  assert.equal(await o.sjekk(falskMiljo("linux", { versjon: "1.43" })), null);
});

// ---------- oppdater.sh på ekte filer (Linux-veien) ----------

const SKRIPT = path.join(FF, "oppdatering", "oppdater.sh");

function lagPakke(rot, profil) {
  const m = path.join(rot, "skjold-nettleser", "firefox");
  fs.mkdirSync(m, { recursive: true });
  fs.writeFileSync(path.join(m, "firefox"), "#!/bin/sh\n", { mode: 0o755 });
  fs.writeFileSync(path.join(m, "application.ini"), `[App]\n${profil ? "Profile=" + profil + "\n" : ""}Name=Firefox\n`);
}

test("oppdater.sh: forbered-linux og bytt med falske pakker", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "skjold-oppdatering-"));
  try {
    lagPakke(path.join(tmp, "installert"), "skjold-nettleser");
    const gammel = path.join(tmp, "installert", "skjold-nettleser");
    fs.writeFileSync(path.join(gammel, "gammel.txt"), "1.42");
    lagPakke(path.join(tmp, "bygg"), "skjold-nettleser");
    fs.writeFileSync(path.join(tmp, "bygg", "skjold-nettleser", "ny.txt"), "1.43");
    const arkiv = path.join(tmp, "ny.tar.gz");
    execFileSync("tar", ["-czf", arkiv, "-C", path.join(tmp, "bygg"), "skjold-nettleser"]);
    const ny = gammel + ".ny";

    execFileSync("/bin/sh", [SKRIPT, "forbered-linux", arkiv, gammel, ny]);
    assert.ok(fs.existsSync(path.join(ny, "ny.txt")));
    assert.ok(fs.existsSync(path.join(gammel, "gammel.txt")), "den gamle står urørt");

    // bytt med en pid som ikke finnes. «linux» starter skjold-nettleser, som ikke finnes her: det er greit.
    execFileSync("/bin/sh", [SKRIPT, "bytt", "linux", "999999", gammel, ny], { stdio: "pipe" });
    assert.ok(fs.existsSync(path.join(gammel, "ny.txt")), "den nye ligger der den gamle lå");
    assert.ok(!fs.existsSync(ny));
    assert.ok(!fs.existsSync(gammel + ".gammel"));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("oppdater.sh: annen profilmappe eller ødelagt arkiv avvises, og den gamle står urørt", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "skjold-oppdatering-"));
  try {
    lagPakke(path.join(tmp, "installert"), "skjold-nettleser");
    const gammel = path.join(tmp, "installert", "skjold-nettleser");
    const ny = gammel + ".ny";
    lagPakke(path.join(tmp, "bygg"), "noe-annet");
    const arkiv = path.join(tmp, "ny.tar.gz");
    execFileSync("tar", ["-czf", arkiv, "-C", path.join(tmp, "bygg"), "skjold-nettleser"]);
    assert.throws(() => execFileSync("/bin/sh", [SKRIPT, "forbered-linux", arkiv, gammel, ny], { stdio: "pipe" }),
      (e) => /annen profilmappe/.test(String(e.stderr)));
    assert.ok(!fs.existsSync(ny), "den nye er ryddet bort");

    fs.writeFileSync(arkiv, "ikke et arkiv");
    assert.throws(() => execFileSync("/bin/sh", [SKRIPT, "forbered-linux", arkiv, gammel, ny], { stdio: "pipe" }),
      (e) => /pakke ut/.test(String(e.stderr)));
    assert.ok(!fs.existsSync(ny));
    assert.ok(fs.existsSync(path.join(gammel, "firefox", "application.ini")));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("manifest: tilgang til GitHub-utgivelsen og vertene GitHub sender videre til", () => {
  const m = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", "manifest.json"), "utf8"));
  for (const v of ["https://github.com/SebastianKristo/skjold/releases/download/*", "https://objects.githubusercontent.com/*",
    "https://release-assets.githubusercontent.com/*"]) {
    assert.ok(m.permissions.includes(v), v);
  }
  assert.ok(fs.existsSync(path.join(import.meta.dirname, "..", "oppdater", "oppdater.html")));
});
