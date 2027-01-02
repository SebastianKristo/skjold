// Konto-objektet serialiserer alle endringer. Én separat kobling per Lab-server.
const svar = (data, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const feil = (error, status = 400) => svar({ error }, status);
const dag = 86400000;
const statuser = new Set([
  "registered",
  "picked_up",
  "in_transit",
  "out_for_delivery",
  "ready_for_pickup",
  "delivered",
  "returned",
  "delayed",
]);
const felter = new Set(["id", "trackingNo", "carrier", "at", "status", "localNo", "localCarrier"]);
const passer = (x, re) => typeof x === "string" && re.test(x);
const nummer = (x) => passer(x, /^[A-Z0-9]{6,40}$/);
const transportor = (x) => passer(x, /^[a-z0-9]{2,24}$/);
const hendelse = (x) => passer(x, /^[a-f0-9]{64}$/);
function gyldig(x) {
  if (
    !Object.keys(x).every((k) => felter.has(k)) ||
    !hendelse(x.id) ||
    !statuser.has(x.status) ||
    !nummer(x.trackingNo) ||
    !transportor(x.carrier) ||
    ("localNo" in x && !nummer(x.localNo)) ||
    ("localCarrier" in x && !transportor(x.localCarrier))
  )
    return false;
  if (!passer(x.at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/) || !Number.isFinite(Date.parse(x.at)))
    return false;
  return new Date(x.at).toISOString().slice(0, 19) === x.at.slice(0, 19);
}
function mappe(x) {
  return (
    typeof x === "string" &&
    x.length <= 180 &&
    x.trim() === x &&
    !/[\x00-\x1f\x7f*%]/.test(x) &&
    !/^(?:inbox|sent|trash|spam|junk|drafts|archive|all mail|innboks|søppelpost|papirkurv|sendt|utkast|\[gmail\])(?:[/.]|$)/i.test(
      x,
    ) &&
    x.split("/").every((s) => s && s !== "." && s !== "..")
  );
}
async function alarm(st, tid) {
  const gammel = await st.getAlarm();
  if (!gammel || tid < gammel) await st.setAlarm(tid);
}
function rydd(v) {
  const now = Date.now();
  v.queue = v.queue.filter((x) => x.ut > now);
  v.seen = v.seen.filter((x) => x.ut > now);
}
export async function ryddPakker(st) {
  for (const [key, v] of await st.list({ prefix: "pakker:" })) {
    if (!v.folder && v.ut <= Date.now()) {
      await st.delete(key);
      continue;
    }
    rydd(v);
    await st.put(key, v);
    const neste = v.folder ? Math.min(v.queue[0]?.ut ?? Infinity, v.seen[0]?.ut ?? Infinity) : v.ut;
    if (Number.isFinite(neste)) await alarm(st, neste);
  }
}

export async function pakkepost(st, op, b, laas, apne) {
  const { server, data: x, hash } = b;
  const key = "pakker:" + server;
  if (op === "liste") {
    const rows = await st.list({ prefix: "pakker:" });
    return svar(
      [...rows.values()]
        .filter((v) => v.folder || v.ut > Date.now())
        .map((v) => ({
          server: v.server,
          provider: v.provider,
          folder: v.folder,
          folders: v.folders,
          revision: v.revision,
          pending: v.queue.filter((q) => q.ut > Date.now()).length,
          last: v.last,
        })),
    );
  }
  let v = await st.get(key);
  if (op === "slett") {
    await st.delete(key);
    return svar({ ok: true });
  }
  if (v && !v.folder && v.ut <= Date.now()) {
    await st.delete(key);
    v = null;
  }
  if (op === "ny") {
    if (v) return feil("Koblingen finnes allerede.", 409);
    if (!["gmail", "proton"].includes(x.provider) || x.listConsent !== true)
      return feil("Bekreft deling av mappenavn.");
    const ut = Date.now() + 30 * 60000;
    await alarm(st, ut);
    await st.put(key, {
      server,
      hash,
      provider: x.provider,
      folder: null,
      folders: [],
      revision: null,
      ut,
      queue: [],
      seen: [],
      last: null,
    });
    return svar({ ok: true });
  }
  if (op === "pull" && !v) return svar({ enabled: false, item: null });
  if (!v || (["inn", "config"].includes(op) && hash !== v.hash)) return feil("access_denied", 403);
  if (op === "velg") {
    if (v.folder || x.revision !== v.revision || !v.folders.includes(x.folder) || x.samtykke !== true)
      return feil("Oppdater mappelisten og bekreft én mappe.", 409);
    await st.put(key, { ...v, folder: x.folder, folders: [], revision: null });
    return svar({ ok: true });
  }
  if (op === "config") {
    if (Object.keys(x).length) {
      if (v.folder) return feil("already_enabled", 409);
      if (
        Object.keys(x).length !== 1 ||
        !Array.isArray(x.folders) ||
        x.folders.length > 200 ||
        !x.folders.every(mappe) ||
        new TextEncoder().encode(JSON.stringify(x.folders)).length > 40000
      )
        return feil("invalid_folders");
      const folders = [...new Set(x.folders)];
      if (JSON.stringify(folders) !== JSON.stringify(v.folders))
        await st.put(key, { ...v, folders, revision: crypto.randomUUID() });
    }
    return svar({ provider: v.provider, enabled: !!v.folder, folder: v.folder });
  }
  rydd(v);
  if (op === "pull") {
    if (Object.keys(x).some((k) => !["sub", "ack"].includes(k))) return feil("invalid_request");
    if (!v.folder) return svar({ enabled: false, item: null });
    if ("ack" in x) {
      if (!hendelse(x.ack)) return feil("invalid_ack");
      if (v.queue[0]?.id === x.ack) {
        v.queue.shift();
        v.seen.push({ id: x.ack, ut: Date.now() + dag });
        v.seen = v.seen.slice(-256);
        await st.put(key, v);
      } else if (!v.seen.some((q) => q.id === x.ack)) return feil("unknown_ack", 409);
    }
    const q = v.queue[0];
    if (!q) return svar({ enabled: true, item: null });
    const text = await apne(server + "|" + q.id, q.box);
    return text ? svar({ enabled: true, item: JSON.parse(text) }) : feil("unavailable", 503);
  }
  if (op !== "inn" || !v.folder) return feil("consent_required", 403);
  if (!gyldig(x)) return feil("invalid_item");
  if ([...v.queue, ...v.seen].some((q) => q.id === x.id)) return svar({ ok: true });
  if (v.queue.length >= 32) return feil("queue_full", 409);
  const box = await laas(server + "|" + x.id, JSON.stringify(x));
  v.last = Date.now();
  v.queue.push({ id: x.id, ut: v.last + dag, box });
  await alarm(st, v.queue[0].ut);
  await st.put(key, v);
  return svar({ ok: true });
}
