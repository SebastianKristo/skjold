require("./posten-test.cjs");
const assert = require("node:assert/strict");
const U = require("./updates.ts");
const { initial } = require("./data.ts");
const raw =
  "<script><li>Levert 22.12.2026</li></script><li>På vei<br>21.12.2026 kl. 12:45</li>";
assert.equal(U.staticHistory(raw).scans.length, 1);
assert.ok(initial.every((x) => !U.trackable(x)));
const p = {
  id: "TEST1",
  name: "Test",
  carrier: "Posten",
  stage: 1,
  seen: true,
  posten: {
    heading: "På vei",
    checked: 1,
    scans: [{ time: "1", title: "På vei" }],
  },
};
const next = {
  checked: Date.now(),
  heading: "Levert",
  delivered: true,
  scans: [{ time: "2", title: "Levert" }],
};
assert.equal(
  U.mergeScan(p, {
    ...p.posten,
    checked: 2,
    scans: [...p.posten.scans, { time: "0", title: "Registrert" }],
  }).seen,
  true,
);
assert.equal(U.mergeScan(p, next).seen, false);
const stored = new Map([
  [
    "parcel.v1",
    JSON.stringify([
      p,
      { ...p, id: "TEST2", archived: true },
      { ...p, id: "TEST3", stage: 3 },
      { ...p, id: "TEST4", local: true },
    ]),
  ],
]);
let task, listener;
const messages = [],
  requests = [];
U.inBackground = async (x) => {
  requests.push(x.id);
  return next;
};
const Module = require("node:module");
const orig = Module._load;
const mocks = {
  "react-native": {
    Platform: { OS: "ios" },
    AppState: { currentState: "background" },
  },
  "expo-task-manager": { defineTask: (_, fn) => (task = fn) },
  "expo-background-task": { BackgroundTaskResult: { Success: 1, Failed: 2 } },
  "expo-notifications": {
    SchedulableTriggerInputTypes: { TIME_INTERVAL: "timeInterval" },
    cancelScheduledNotificationAsync: async () => {},
    setNotificationHandler() {},
    requestPermissionsAsync: async () => ({ granted: true }),
    getPermissionsAsync: async () => ({ granted: true }),
    scheduleNotificationAsync: async (v) => messages.push(v),
    getLastNotificationResponse: () => null,
    clearLastNotificationResponse() {},
    addNotificationResponseReceivedListener: (fn) => (listener = fn),
  },
  "@react-native-async-storage/async-storage": {
    getItem: async (k) => stored.get(k) ?? null,
    setItem: async (k, v) => stored.set(k, v),
    multiGet: async (ks) => ks.map((k) => [k, stored.get(k) ?? null]),
  },
};
Module._load = function (name, ...args) {
  return mocks[name] || orig.call(this, name, ...args);
};
const B = require("./background.ts");
Module._load = orig;
(async () => {
  assert.equal(await B.alertsEnabled(), false);
  await B.toggleAlerts(true);
  assert.equal(await task(), 1);
  assert.deepEqual(requests, ["TEST1"]);
  const inbox = await B.readInbox([p]);
  assert.equal(B.hydrate([p], inbox)[0].stage, 3);
  assert.equal(B.hydrate([{ ...p, archived: true }], inbox)[0].stage, 1);
  await task();
  await B.announce(p, next);
  assert.equal(messages.length, 1);
  const opened = [];
  B.onAlert((id) => opened.push(id));
  listener({
    notification: { request: { identifier: "test", ...messages[0] } },
  });
  assert.deepEqual(opened, [p.id]);
  assert.equal(await B.testAlert(p), false);
  assert.equal(await B.testAlert({ ...initial[0], archived: true }), false);
  assert.equal(await B.testAlert(initial[0]), true);
  const demo = messages.pop();
  assert.equal(demo.trigger.seconds, 5);
  listener({ notification: { request: demo } });
  assert.equal(opened.at(-1), initial[0].id);
  await B.toggleAlerts(false);
  assert.equal(await B.testAlert(initial[0]), false);
  await B.announce(p, { ...next, heading: "Test" });
  assert.equal(messages.length, 1);
  console.log(
    "OK background, inbox, filtering, notification deduplication, tap, opt out",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
const { resolveAddresses } = require("./trackingAddresses.ts");
const info = U.staticHistory(
  raw +
    "<dl><dt>Avsender</dt><dd>Test AS</dd><dt>Leveringsadresse</dt><dd>Testgata 8B<br>0550 Oslo<br>Norge</dd></dl><form><dt>Recipient</dt><dd>Private</dd></form><section hidden><dt>Mottaker</dt><dd>Hidden</dd></section>",
);
assert.deepEqual(info.addresses, {
  sender: { person: "Test AS" },
  delivery: {
    street: "Testgata 8B",
    zip: "0550",
    town: "Oslo",
    country: "Norge",
  },
});
const saved = U.mergeScan(
  { ...p, posten: { ...p.posten, addresses: info.addresses } },
  next,
);
assert.deepEqual(saved.posten.addresses, info.addresses);
assert.deepEqual(
  resolveAddresses(info.addresses, { delivery: { street: "Ny gate 1" } })
    .delivery.street,
  "Ny gate 1",
);
assert.equal(
  resolveAddresses(info.addresses, { delivery: { zip: "5003" } }).delivery.town,
  undefined,
);
