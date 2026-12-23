import Storage from "@react-native-async-storage/async-storage";
import { AppState, Platform } from "react-native";
import { status, type Parcel } from "./data";
import type { Snapshot } from "./posten";
import { inBackground, mergeScan, signature, trackable } from "./updates";

const native = Platform.OS !== "web";
const N: typeof import("expo-notifications") = native
  ? require("expo-notifications")
  : null;
const B: typeof import("expo-background-task") = native
  ? require("expo-background-task")
  : null;
const Tasks: typeof import("expo-task-manager") = native
  ? require("expo-task-manager")
  : null;
const task = "pakker.tracking.v1",
  channelId = "sporing",
  preference = "pakker.notify";
const key = (p: Parcel) => "pakker.update." + p.carrier + "." + p.id;
export async function alertsEnabled() {
  return (
    native &&
    (await Storage.getItem(preference)) === "on" &&
    (await N.getPermissionsAsync()).granted
  );
}
export async function toggleAlerts(enable: boolean) {
  if (enable) {
    if (Platform.OS === "android")
      await N.setNotificationChannelAsync(channelId, {
        name: "Sporingshendelser",
        importance: N.AndroidImportance.HIGH,
        enableVibrate: true,
        sound: "default",
      });
    const perm = await N.requestPermissionsAsync({
      ios: { allowAlert: true, allowSound: true, allowBadge: false },
    });
    if (!perm.granted) return false;
  }
  if (!enable) await N.cancelScheduledNotificationAsync("pakker-demo");
  await Storage.setItem(preference, enable ? "on" : "off");
  return true;
}
export function isDemo(p: Parcel) {
  return !p.archived && !p.local && !p.posten;
}
export async function testAlert(p: Parcel) {
  if (!isDemo(p) || !(await alertsEnabled())) return false;
  await N.scheduleNotificationAsync({
    identifier: "pakker-demo",
    content: {
      title: "Testvarsel · Pakker",
      body: p.name + " · " + status(p),
      sound: "default",
      data: { parcelId: p.id },
    },
    trigger: {
      type: N.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 5,
      repeats: false,
      ...(Platform.OS === "android" ? { channelId } : {}),
    },
  });
  return true;
}
const pending = new Set<string>();
export async function announce(p: Parcel, data: Snapshot) {
  if (
    !native ||
    !trackable(p) ||
    !data.scans.length ||
    data.checked < p.posten!.checked ||
    signature(p.posten!) === signature(data)
  )
    return;
  const id = key(p) + ".sent";
  if (pending.has(id)) return;
  pending.add(id);
  try {
    if (
      !(await alertsEnabled()) ||
      (await Storage.getItem(id)) === signature(data)
    )
      return;
    await N.scheduleNotificationAsync({
      content: {
        title: "Pakker · " + p.carrier,
        body: data.heading,
        sound: "default",
        data: { parcelId: p.id },
      },
      trigger: Platform.OS === "android" ? { channelId } : null,
    });
    await Storage.setItem(id, signature(data));
  } finally {
    pending.delete(id);
  }
}
export function onAlert(open: (id: string) => void) {
  if (!native) return;
  let last = "";
  const handle = (
    response: import("expo-notifications").NotificationResponse | null,
  ) => {
    const request = response?.notification.request;
    const id = request?.content.data?.parcelId;
    const token = request?.identifier + "-" + response?.notification.date;
    if (request && typeof id === "string" && token !== last) {
      last = token;
      open(id);
      N.clearLastNotificationResponse();
    }
  };
  const sub = N.addNotificationResponseReceivedListener(handle);
  handle(N.getLastNotificationResponse());
  return () => sub.remove();
}
export async function readInbox(items: Parcel[]) {
  const active = items.filter(trackable);
  const updates = new Map<string, Snapshot>();
  if (!native || !active.length) return updates;
  const records = await Storage.multiGet(active.map(key));
  for (const [k, value] of records) {
    const p = active.find((x) => key(x) === k);
    if (!value || !p) continue;
    const s: Snapshot = JSON.parse(value);
    if (s.checked > p.posten!.checked) updates.set(k, s);
  }
  return updates;
}
export function hydrate(items: Parcel[], updates: Map<string, Snapshot>) {
  return items.map((p) => {
    const s = updates.get(key(p));
    return s && trackable(p) ? mergeScan(p, s) : p;
  });
}
async function saved(): Promise<Parcel[]> {
  return JSON.parse((await Storage.getItem("parcel.v1")) || "[]");
}
async function run() {
  if (AppState.currentState === "active") return;
  const items = await saved();
  const due = hydrate(items, await readInbox(items)).filter(
    (p) => trackable(p) && Date.now() - p.posten!.checked >= 900000,
  );
  const attempts = new Map(
    await Storage.multiGet(due.map((p) => key(p) + ".attempt")),
  );
  const recent = (p: Parcel) =>
    Math.max(Number(attempts.get(key(p) + ".attempt")), p.posten!.checked);
  await Promise.all(
    due
      .sort((a, b) => recent(a) - recent(b))
      .slice(0, 5)
      .map(async (p) => {
        try {
          await Storage.setItem(key(p) + ".attempt", String(Date.now()));
          const data = await inBackground(p);
          if (!data) return;
          const current = (await saved()).find((x) => key(x) === key(p));
          if (
            !current ||
            !trackable(current) ||
            current.privateLink !== p.privateLink ||
            current.posten!.checked > data.checked
          )
            return;
          const base =
            current.posten!.checked > p.posten!.checked ? current : p;
          await Storage.setItem(
            key(p),
            JSON.stringify(mergeScan(base, data).posten),
          );
          await announce(base, data);
        } catch {
          /* Keep the previous scan when one carrier is unavailable. */
        }
      }),
  );
}
if (native) {
  N.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  Tasks.defineTask(task, async () => {
    try {
      await run();
      return B.BackgroundTaskResult.Success;
    } catch {
      return B.BackgroundTaskResult.Failed;
    }
  });
}
export async function register(enabled: boolean) {
  if (!native) return;
  const registered = await Tasks.isTaskRegisteredAsync(task);
  if (enabled && !registered)
    await B.registerTaskAsync(task, { minimumInterval: 15 });
  if (!enabled && registered) await B.unregisterTaskAsync(task);
}
export async function available() {
  return (
    native && (await B.getStatusAsync()) === B.BackgroundTaskStatus.Available
  );
}
