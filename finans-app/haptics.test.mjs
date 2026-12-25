import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";

const js = ts.transpileModule(readFileSync(new URL("./haptics.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function device(OS, Version = 34, fails = false) {
  const sent = [];
  let now = 0;
  const h = {};
  const send = async (key) => {
    sent.push(key);
    if (fails) throw Error("ikke støttet");
  };
  const names = new Proxy({}, { get: (_, key) => key });
  const effects = {
    AndroidHaptics: names,
    ImpactFeedbackStyle: names,
    NotificationFeedbackType: names,
    performAndroidHapticsAsync: send,
    impactAsync: (key) => send("impact:" + key),
    notificationAsync: (key) => send("notification:" + key),
    selectionAsync: () => send("selection"),
  };
  new Function("exports", "require", "Date", js)(
    h,
    (name) => (name === "react-native" ? { Platform: { OS, Version } } : effects),
    { now: () => now },
  );
  return { h, sent, wait: (ms = 100) => { now += ms; } };
}
const run = (d, ...names) => {
  for (const [name, ...args] of names) {
    d.h[name](...args);
    d.wait();
  }
  return d.sent;
};
const all = [
  ["select"], ["scrollTick"], ["holdFeedback"], ["dragStart"], ["gestureEnd"],
  ["toggleFeedback", true], ["toggleFeedback", false], ["success"], ["warn"],
];

test("Android 14 og nyere bruker egne systemeffekter", () => {
  assert.deepEqual(run(device("android", 34), ...all), [
    "Segment_Tick", "Segment_Frequent_Tick", "Long_Press", "Drag_Start", "Gesture_End",
    "Toggle_On", "Toggle_Off", "Confirm", "Reject",
  ]);
});

test("eldre Android får bare effekter versjonen har", () => {
  assert.deepEqual(run(device("android", 33), ...all), [
    "Clock_Tick", "Clock_Tick", "Long_Press", "Long_Press", "Gesture_End",
    "Clock_Tick", "Clock_Tick", "Confirm", "Reject",
  ]);
  assert.deepEqual(run(device("android", 29), ...all), [
    "Clock_Tick", "Clock_Tick", "Long_Press", "Long_Press", "Context_Click",
    "Clock_Tick", "Clock_Tick", "Context_Click", "Long_Press",
  ]);
});

test("Android bruker aldri vibrasjonsmønstrene, og web er stille", () => {
  for (const version of [26, 30, 34, 36])
    assert.ok(run(device("android", version), ...all).every((key) => !/impact|notification|selection/.test(key)));
  assert.deepEqual(run(device("web"), ...all), []);
});

test("to signaler innen 42 ms blir ett", () => {
  const { h, sent, wait } = device("android");
  h.holdFeedback();
  h.select();
  wait(41);
  h.success();
  assert.deepEqual(sent, ["Long_Press"]);
  wait(1);
  h.success();
  assert.deepEqual(sent, ["Long_Press", "Confirm"]);
});

test("vanlige knapper, paneler og allerede valgte valg er stille", () => {
  const { h, sent, wait } = device("android");
  let calls = 0;
  const on = () => calls++;
  for (const args of [[on], [on, true], [on, false, "ingen"], [on, true, "ingen"]]) {
    h.trykk(...args);
    wait();
  }
  assert.equal(calls, 4);
  assert.deepEqual(sent, []);
});

test("nye valg og brytere gir ett signal, og handlingens egen respons gjelder", () => {
  const { h, sent, wait } = device("android");
  h.trykk(() => {}, false);
  wait();
  h.trykk(() => {}, false, "bryter");
  wait();
  h.trykk(() => {}, true, "bryter");
  wait();
  h.trykk(() => h.success(), false);
  assert.deepEqual(sent, ["Segment_Tick", "Toggle_On", "Toggle_Off", "Confirm"]);
});

test("feilmeldinger gir respons, men ikke når de nullstilles", () => {
  const { h, sent } = device("android");
  const shown = [];
  const fail = h.medFeil((text) => shown.push(text));
  fail("");
  assert.deepEqual(sent, []);
  fail("Oppgi en gyldig pris.");
  assert.deepEqual(sent, ["Reject"]);
  assert.deepEqual(shown, ["", "Oppgi en gyldig pris."]);
});

test("en effekt telefonen avviser stopper ikke handlingen", async () => {
  const { h } = device("android", 34, true);
  let done = false;
  h.trykk(() => { done = true; }, false);
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(done);
});

test("all haptikk i appen går gjennom haptics.ts", () => {
  const folder = new URL("./", import.meta.url);
  const direct = readdirSync(folder)
    .filter((name) => /\.tsx?$/.test(name) && name !== "haptics.ts")
    .filter((name) => /expo-haptics|Vibration\b/.test(readFileSync(new URL(name, folder), "utf8")));
  assert.deepEqual(direct, []);
});
