// Sjekker filene som legges inn i Firefox (nettleser/firefox/): policies.json, autoconfig og skjold.cfg.
// skjold.cfg kjøres her med falske Firefox-objekter, så skrivefeil og kjøretidsfeil blir fanget.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const FF = path.join(import.meta.dirname, "..", "..", "firefox");
const les = (f) => fs.readFileSync(path.join(FF, f), "utf8");

test("policies.json er gyldig og har det viktigste", () => {
  const p = JSON.parse(les("distribution/policies.json")).policies;
  for (const k of ["DisableTelemetry", "DisableFirefoxStudies", "DisablePocket", "DisableFirefoxAccounts", "DisableAppUpdate"]) {
    assert.equal(p[k], true, k);
  }
  assert.equal(p.SearchEngines.Default, "DuckDuckGo");
  assert.equal(p.HttpsOnlyMode, "enabled");
  assert.equal(p.Cookies.Behavior, "reject-tracker-and-partition-foreign");
  assert.equal(p.DNSOverHTTPS.ProviderURL, "https://dns.quad9.net/dns-query");
  assert.equal(p.DNSOverHTTPS.Locked, false);
  assert.ok(p.ExtensionSettings["nettleser@skjold-lab.com"]);
});

test("autoconfig peker på skjold.cfg uten sandkasse", () => {
  const a = les("defaults/pref/autoconfig.js");
  assert.match(a, /^\/\//, "første linje er en kommentar");
  assert.match(a, /pref\("general\.config\.filename", "skjold\.cfg"\)/);
  assert.match(a, /pref\("general\.config\.obscure_value", 0\)/);
  assert.match(a, /pref\("general\.config\.sandbox_enabled", false\)/);
});

function kjorCfg(brukerprefs = {}, cssFinnes = true) {
  const kode = les("skjold.cfg");
  const standard = {}, bruker = { ...brukerprefs };
  const ut = { standard, bruker, ark: null, observerer: null };
  const fil = (deler) => ({ append: (d) => deler.push(d), exists: () => cssFinnes, deler });
  const g = {
    pref: (n, v) => { bruker[n] = v; },
    defaultPref: (n, v) => { standard[n] = v; },
    Services: {
      prefs: { getStringPref: (n, d) => bruker[n] ?? standard[n] ?? d, setStringPref: (n, v) => { bruker[n] = v; } },
      dirsvc: { get: () => fil(["GreD"]) },
      io: { newFileURI: (f) => "file:///" + f.deler.join("/") },
      obs: { addObserver: (o, t) => { ut.observerer = t; }, removeObserver() {} },
      vc: { compare: () => 0 },
    },
    Components: {
      interfaces: { nsIFile: {}, nsIStyleSheetService: {} },
      classes: {
        "@mozilla.org/content/style-sheet-service;1": {
          getService: () => ({ USER_SHEET: 2, sheetRegistered: () => false, loadAndRegisterSheet: (u, t) => { ut.ark = [u, t]; } }),
        },
      },
      utils: { reportError: (e) => { throw new Error("reportError: " + e); } },
    },
    ChromeUtils: {},
  };
  assert.match(kode, /^\/\//, "første linje i skjold.cfg må være en kommentar");
  new Function(...Object.keys(g), kode)(...Object.values(g));
  return ut;
}

test("skjold.cfg: prefs, tema og fast adresse for startsiden", () => {
  const { standard, bruker, ark, observerer } = kjorCfg({ "extensions.webextensions.uuids": '{"annen@eksempel.no":"x"}' });
  assert.equal(bruker["xpinstall.signatures.required"], false);
  assert.equal(bruker["privacy.fingerprintingProtection"], true);
  assert.equal(bruker["privacy.resistFingerprinting.randomization.daily_reset.enabled"], true);
  assert.equal(bruker["privacy.resistFingerprinting.randomization.daily_reset.private.enabled"], true);
  assert.equal(bruker["identity.fxaccounts.enabled"], false);
  assert.equal(bruker["toolkit.telemetry.enabled"], false);
  assert.equal(standard["network.cookie.cookieBehavior"], 5);
  assert.equal(standard["browser.contentblocking.category"], "strict");
  assert.equal(standard["toolkit.legacyUserProfileCustomizations.stylesheets"], true);
  assert.equal(standard["privacy.sanitize.sanitizeOnShutdown"], false);

  // Bare ekte mål fra RFPTargets.inc.
  const mal = standard["privacy.fingerprintingProtection.overrides"].split(",");
  assert.deepEqual(mal, ["+AllTargets", "-CSSPrefersColorScheme", "-JSDateTimeUTC", "-JSLocale", "-CanvasImageExtractionPrompt"]);

  const kart = JSON.parse(bruker["extensions.webextensions.uuids"]);
  assert.equal(kart["annen@eksempel.no"], "x", "andre utvidelser beholder adressen sin");
  assert.match(standard["browser.startup.homepage"], new RegExp(`^moz-extension://${kart["nettleser@skjold-lab.com"]}/start/start\\.html$`));
  assert.deepEqual(ark, ["file:///GreD/chrome/skjold.css", 2]);
  assert.equal(observerer, "browser-delayed-startup-finished");
});

test("skjold.cfg: har utvidelsen alt en adresse, beholdes den", () => {
  const { standard, bruker } = kjorCfg({ "extensions.webextensions.uuids": '{"nettleser@skjold-lab.com":"gammel"}' }, false);
  assert.equal(JSON.parse(bruker["extensions.webextensions.uuids"])["nettleser@skjold-lab.com"], "gammel");
  assert.equal(standard["browser.startup.homepage"], "moz-extension://gammel/start/start.html");
});

test("chrome/skjold.css: design-tokens øverst og balanserte klammer", () => {
  const css = les("chrome/skjold.css");
  assert.ok(css.includes("DESIGN-TOKENS"));
  for (const t of ["--skjold-bakgrunn: #0B0B0C", "--skjold-gull: #D9A441", "--skjold-gull-lys: #F0C46A", "--skjold-tekst: #ECE8DF", "--skjold-dempet: #A5A19A"]) {
    assert.ok(css.includes(t), t);
  }
  const uten = css.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.equal((uten.match(/{/g) || []).length, (uten.match(/}/g) || []).length);
  assert.match(uten, /@-moz-document url\("chrome:\/\/browser\/content\/browser\.xhtml"\)/);
  for (const f of ["sora-latin-400-normal.woff2", "sora-latin-600-normal.woff2", "ibm-plex-mono-latin-400-normal.woff2"]) {
    assert.ok(fs.existsSync(path.join(FF, "chrome", "fonter", f)), f);
  }
});

test("manifest: gecko-id og ingen web_accessible_resources", () => {
  const m = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", "manifest.json"), "utf8"));
  assert.equal(m.browser_specific_settings.gecko.id, "nettleser@skjold-lab.com");
  assert.equal(m.web_accessible_resources, undefined);
  assert.equal(m.chrome_url_overrides.newtab, "start/start.html");
});
