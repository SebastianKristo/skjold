// Locks the sign-in functions of Skjold Pakker to the contract in
// Skjold-OS/Studio/INNLOGGING.md, independent of how the screens look.
const assert = require("node:assert/strict"),
  { readFileSync, readdirSync } = require("node:fs"),
  ts = require("typescript");
const read = (name) => readFileSync(__dirname + "/" + name, "utf8");
const source = read("skjoldAuth.ts"),
  screen = read("SkjoldEntry.tsx");

// The layer runs without a device: native modules are replaced.
const stored = new Map(),
  secure = new Map(),
  opened = [],
  calls = [];
let reply,
  library,
  os = "ios",
  secureWorks = true;
const group = "TEAM.no.kristo.skjold.installasjon";
const modules = {
  "react-native": {
    AppState: { currentState: "active" },
    Linking: { openURL: async (url) => void opened.push(url) },
    Platform: {
      get OS() {
        return os;
      },
    },
  },
  "@react-native-async-storage/async-storage": {
    __esModule: true,
    default: {
      getItem: async (key) => stored.get(key) ?? null,
      setItem: async (key, value) => void stored.set(key, value),
    },
  },
  "expo-constants": {
    __esModule: true,
    default: { expoConfig: { extra: { domeneGruppe: group } } },
  },
  "expo-secure-store": {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
    getItemAsync: async (key, o) =>
      secure.get((o?.accessGroup ?? "own") + "/" + key) ?? null,
    setItemAsync: async (key, value, o) => {
      if (!secureWorks) throw Error("locked");
      secure.set((o?.accessGroup ?? "own") + "/" + key, value);
    },
    deleteItemAsync: async (key) => void secure.delete("own/" + key),
  },
  "./studioAccount": {
    api: {
      useSkjoldDevice: async (...a) => library(...a),
      logout: async () => void calls.push("service logout"),
    },
  },
};
const compile = (text) => {
  const module = { exports: {} };
  const code = ts.transpileModule(text, {
    compilerOptions: {
      module: "commonjs",
      target: "es2022",
      esModuleInterop: true,
    },
  }).outputText;
  new Function("require", "module", "exports", code)(
    (name) => modules[name],
    module,
    module.exports,
  );
  return module.exports;
};
const placeholder = read("skjoldPlassholder.ts");
modules["./skjoldPlassholder"] = compile(placeholder);
const load = () => compile(source);
const realTimer = setTimeout;
global.setTimeout = (fn) => realTimer(fn, 1);
global.fetch = async (url, init) => {
  calls.push((init.method ?? "GET") + " " + url);
  assert.equal(init.credentials, "omit");
  assert.equal(init.redirect, "error");
  return reply(url, init);
};
const answer = (status, body) => ({
  ok: status < 300,
  status,
  redirected: false,
  json: async () => body,
});
const start = { code: "042917", proof: "a".repeat(64), ref: "b".repeat(32) },
  token = "skm_" + "c".repeat(64);

(async () => {
  let m = load();
  assert.equal(m.contract, "0.4");
  // Which functions the app has, and where they happen.
  const table = {
    F1: "system",
    F2: "mangler",
    F3: "mangler",
    F4: "mangler",
    F5: "app",
    F6: "mangler",
    F7: "mangler",
    F8: "app",
    F9: "app",
    V1: "gjelder-ikke",
    V2: "app",
    V3: "app",
  };
  assert.deepEqual(m.functions, table);
  // Demo is for iPhone and iPad. Android has no way in.
  os = "android";
  assert.equal(load().functions.V3, "gjelder-ikke");
  os = "ios";

  // F5: no built-in Skjold domain. Only the user's own input is used.
  assert.equal(m.auth.state, "ingen-server");
  assert.equal(m.auth.domain, null);
  assert.deepEqual(await m.auth.signIn(async () => true), { ok: false });
  assert.deepEqual(calls, []);
  assert.ok(
    !/https?:\/\/[a-z0-9]/i.test(source + placeholder),
    "no built-in address",
  );
  assert.ok(
    !/hjem/.test(source + placeholder),
    "this app puts nothing in front",
  );
  for (const bad of [
    "",
    "a b",
    "sky.example.org/x",
    "u@sky.example.org",
    "http://sky.example.org",
    "sky..example.org",
    "sky.example.org:0",
    "sky.example.org:70000",
  ])
    assert.equal(await m.auth.setDomain(bad), "ugyldig-adresse", bad);
  assert.equal(m.auth.state, "ingen-server");
  assert.deepEqual([...stored, ...secure], []);
  assert.equal(
    await m.auth.setDomain(" HTTPS://Min.Egen-Sky.example:8443/ "),
    null,
  );
  assert.equal(m.auth.domain, "min.egen-sky.example:8443");
  assert.equal(m.auth.state, "klar");
  // The whole host goes to the store shared by the Skjold apps, as written.
  assert.equal(
    secure.get(group + "/skjold.installasjon.v1"),
    "min.egen-sky.example:8443",
  );

  // Each fault is told apart, by the status codes of the contract.
  const shown = [];
  const show = async (code) => (shown.push(m.auth.state + " " + code), true);
  for (const [status, fault] of [
    [400, "ingen-tilgang"],
    [403, "ingen-tilgang"],
    [429, "for-mange-forsok"],
    [500, "ingen-kontakt"],
  ]) {
    reply = () => answer(status, {});
    assert.deepEqual(await m.auth.signIn(show), { ok: false, fault });
    assert.equal(m.auth.state, "klar");
  }
  reply = () => Promise.reject(new TypeError("offline"));
  assert.deepEqual(await m.auth.signIn(show), {
    ok: false,
    fault: "ingen-kontakt",
  });
  reply = () => answer(200, { code: "1", proof: "x", ref: "y" });
  assert.deepEqual(await m.auth.signIn(show), {
    ok: false,
    fault: "ugyldig-svar",
  });
  assert.deepEqual(shown, [], "no code is shown before a valid start");
  const claim = (response) => (url) =>
    url.endsWith("pair-start") ? answer(200, start) : response;
  for (const [response, fault] of [
    [answer(404, {}), "avslatt"],
    [answer(401, {}), "utlopt"],
    [answer(200, { app: "notater", token }), "ingen-tilgang"],
    [answer(200, { app: "pakker", token: "x" }), "ugyldig-svar"],
  ]) {
    reply = claim(response);
    assert.deepEqual(await m.auth.signIn(show), { ok: false, fault });
  }
  // The app counts the 180 seconds itself.
  const clock = Date.now;
  let late = 0;
  Date.now = () => clock() + late;
  reply = claim(answer(202));
  assert.deepEqual(
    await m.auth.signIn(async () => ((late = m.pairingTime), true)),
    { ok: false, fault: "utlopt" },
  );
  Date.now = clock;

  // F1 through pairing: start, system browser, wait on 202, grant, profile.
  calls.length = opened.length = shown.length = 0;
  let waits = 0;
  const device = [];
  library = async (...a) => void device.push(a);
  const pairing = (url, init) => {
    if (url.endsWith("/api/pair-start")) {
      assert.deepEqual(JSON.parse(init.body), { app: "pakker" });
      return answer(200, start);
    }
    if (url.endsWith("/api/pair-claim")) {
      assert.deepEqual(JSON.parse(init.body), {
        ref: start.ref,
        proof: start.proof,
      });
      return ++waits < 3 ? answer(202) : answer(200, { app: "pakker", token });
    }
    if (url.endsWith("/session/pakker")) {
      assert.equal(url, "https://min.egen-sky.example:8443/session/pakker");
      assert.equal(init.method, "DELETE");
      assert.equal(init.headers.Authorization, "Bearer " + token);
      assert.ok(!("Origin" in init.headers) && !("Cookie" in init.headers));
      return answer(500, {});
    }
    assert.equal(url, "https://min.egen-sky.example:18787/studio/me");
    assert.equal(init.headers.Authorization, "Bearer " + token);
    return answer(200, { name: "Nora" });
  };
  reply = pairing;
  assert.deepEqual(await m.auth.signIn(show), { ok: true });
  assert.deepEqual(shown, ["venter 042917"]);
  assert.equal(m.auth.state, "innlogget");
  assert.deepEqual(opened, [
    "https://min.egen-sky.example:8443/mobil/Pakker#pair-" + start.ref,
  ]);
  assert.ok(
    calls.every((c) => c.includes("https://min.egen-sky.example")),
    "only the chosen domain is called",
  );
  assert.deepEqual(device[0].slice(0, 2), [
    "https://min.egen-sky.example:18787",
    token,
  ]);
  assert.equal(
    await m.auth.setDomain("annen.example"),
    "ugyldig-adresse",
    "no change while signed in",
  );
  // The access is in the secure store of this app only. Never shared, and
  // never in ordinary settings. Proof and code are kept nowhere.
  assert.equal(secure.get("own/skjold.tilgang.pakker"), token);
  const everything = JSON.stringify([...stored, ...secure]);
  assert.equal(everything.split(token).length, 2);
  assert.ok(
    !everything.includes(start.proof) && !everything.includes(start.code),
  );
  assert.ok(
    ![...secure.keys()].some(
      (k) => k.startsWith(group) && !k.includes("installasjon"),
    ),
  );

  // F8: a new start opens the library again without a new approval.
  calls.length = device.length = 0;
  m = load();
  await m.auth.load();
  assert.equal(m.auth.state, "innlogget");
  assert.equal(m.auth.remembered, "min.egen-sky.example:8443");
  assert.deepEqual(calls, ["GET https://min.egen-sky.example:18787/studio/me"]);

  // F9: withdrawn on the Skjold domain and the app service. The access is
  // removed here whatever the server answers.
  calls.length = 0;
  await m.auth.logout();
  assert.equal(m.auth.state, "utlogget");
  assert.deepEqual(calls, [
    "DELETE https://min.egen-sky.example:8443/session/pakker",
    "service logout",
  ]);
  assert.equal(secure.has("own/skjold.tilgang.pakker"), false);
  m = load();
  await m.auth.load();
  assert.equal(m.auth.state, "utlogget", "domain and account, no access");
  assert.equal(m.auth.remembered, "min.egen-sky.example:8443");

  // Access withdrawn on the server is forgotten at the next start.
  secure.set("own/skjold.tilgang.pakker", token);
  reply = () => answer(401, {});
  m = load();
  await m.auth.load();
  assert.equal(m.auth.state, "utlogget");
  assert.equal(secure.has("own/skjold.tilgang.pakker"), false);

  // The secure store fails: signed in for now, and the layer says so.
  secureWorks = false;
  waits = 0;
  reply = pairing;
  assert.deepEqual(await m.auth.signIn(show), {
    ok: false,
    fault: "lagring-feilet",
  });
  assert.equal(m.auth.state, "innlogget");
  secureWorks = true;
  await m.auth.logout();

  // Cancel stops the wait without a fault and without a later claim.
  reply = claim(answer(202));
  const run = m.auth.signIn(async () => true);
  await new Promise((done) => realTimer(done, 20));
  m.auth.cancel();
  assert.deepEqual(await run, { ok: false });
  assert.equal(m.auth.state, "klar");
  const count = calls.length;
  await new Promise((done) => realTimer(done, 20));
  assert.equal(calls.length, count);

  // The domain is written once: another Skjold app has stored it.
  stored.clear();
  secure.clear();
  secure.set(group + "/skjold.installasjon.v1", "delt.example");
  m = load();
  await m.auth.load();
  assert.deepEqual(
    [m.auth.state, m.auth.domain, m.auth.remembered],
    ["klar", "delt.example", null],
  );
  // A new domain drops the account and access of the old one.
  secure.set("own/skjold.tilgang.pakker", token);
  assert.equal(await m.auth.setDomain("ny.example"), null);
  assert.equal(secure.has("own/skjold.tilgang.pakker"), false);
  assert.equal(secure.get(group + "/skjold.installasjon.v1"), "ny.example");
  // Web has no shared store and asks per browser.
  os = "web";
  stored.clear();
  m = load();
  await m.auth.load();
  assert.equal(m.auth.state, "ingen-server");
  os = "ios";

  // The layers stay apart.
  assert.ok(
    !/#[0-9a-f]{3,8}\b|fontFamily|from "react"/.test(source),
    "no look in the layer",
  );
  assert.ok(!/console\./.test(source), "nothing is logged");
  assert.ok(
    !/\bfetch\(|Linking|AsyncStorage|SecureStore|studioAccount/.test(screen),
    "the screen only calls the layer",
  );
  // Address rules, ports and Skjold routes live in the placeholder file only.
  assert.ok(placeholder.includes("PLASSHOLDER"));
  const rules =
    /\/api\/pair-|\/session\/|\/studio\/(me|logout)|\/mobil\/|18787|skjold\.installasjon|skjold\.tilgang|"https:\/\/" \+/;
  const sources = (dir) =>
    readdirSync(__dirname + "/" + dir)
      .filter((n) => /\.tsx?$/.test(n))
      .map((n) => dir + n);
  for (const name of [...sources(""), ...sources("app/")]) {
    const text = read(name).replace(
      /skjold\.(installasjon|tilgang)[.a-z0-9]*/g,
      (found) => (name === "skjoldAuth.ts" ? "" : found),
    );
    if (name !== "skjoldPlassholder.ts")
      assert.ok(!rules.test(text), name + " " + (text.match(rules) || [""])[0]);
  }
  // An empty route in the placeholder file means the function is missing.
  for (const id of ["F2", "F3", "F4", "F6", "F7"])
    assert.equal(modules["./skjoldPlassholder"].ruter[id], "", id);
  // Password, passkey and two-factor wait for routes in Skjold OS.
  assert.ok(!/secureTextEntry|type="password"/.test(screen));
  // Demo: one link, on the first screen, and only where the app offers it.
  assert.equal(
    screen.split("Prøv demo").length - 1,
    2,
    "narrow and wide welcome",
  );
  console.log("auth passed, contract " + m.contract);
})();
