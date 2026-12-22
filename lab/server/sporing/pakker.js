import { Hono } from "hono";
import { db, q, kv, OWNER } from "../db.js";
import { runAsUser, openSecret } from "../settings.js";
import { pakkeBruker } from "../auth/pakker.js";
import { skjoldKontoFor } from "../cloud/konto.js";
import { cloudUrl, hentFraCloud } from "../cloud/kobling.js";
import { CARRIERS, CARRIER, detect, normNo, STATUS_TEXT } from "./carriers.js";
import { upsertShipment, trk42, trk46 } from "./shipments.js";
import { manuell } from "./utland.js";

const nummer = (n) =>
  typeof n === "string" && /^[A-Z0-9]{6,40}$/.test(n) && /\d/.test(n);
const gyldig = (id) => typeof id === "string" && Object.hasOwn(CARRIER, id);
const aktive = ["posten", "bring", "postnord", "aliexpress"];
const post = process.env.SKJOLD_PAKKEPOST === "1";
const mappe = "Skjold Cloud";
const nokkel = "pakker_cloud";
db.exec(
  "CREATE TABLE IF NOT EXISTS pakker_import (bruker TEXT, hendelse TEXT, PRIMARY KEY(bruker,hendelse))",
);
export const importer = db.transaction((user, x) => {
  if (
    !user ||
    !x ||
    typeof x.id !== "string" ||
    !/^[a-f0-9]{64}$/.test(x.id) ||
    !nummer(x.trackingNo) ||
    !gyldig(x.carrier) ||
    !Object.hasOwn(STATUS_TEXT, x.status) ||
    x.status === "unknown" ||
    !Number.isFinite(Date.parse(x.at)) ||
    (x.localNo != null && !nummer(x.localNo)) ||
    (x.localCarrier != null && !gyldig(x.localCarrier))
  )
    throw Error("Ugyldig sporingshendelse");
  if (
    !q("INSERT OR IGNORE INTO pakker_import VALUES(?,?)").run(user, x.id)
      .changes
  )
    return false;
  const tidligere = q(
    "SELECT tracking_no FROM hl_shipments WHERE user_id=? AND local_no=?",
  ).all(user, x.trackingNo);
  const no = tidligere.length === 1 ? tidligere[0].tracking_no : x.trackingNo;
  const { shipment: r, created } = upsertShipment({
    user,
    trackingNo: no,
    source: "email",
    sourceDate: x.at,
    carrier: x.carrier === "other" ? detect(no) : x.carrier,
    status: x.status,
    sourceNote: mappe,
  });
  if (created) q("UPDATE hl_shipments SET gratis=1 WHERE id=?").run(r.id);
  if (
    !created &&
    r.carrier === "other" &&
    x.carrier !== "other" &&
    no === x.trackingNo
  )
    q(
      "UPDATE hl_shipments SET carrier=?, gratis=1 WHERE id=? AND carrier_override IS NULL",
    ).run(x.carrier, r.id);
  if (x.localNo && x.localNo !== no)
    q(
      "UPDATE hl_shipments SET local_no=?,local_carrier=? WHERE id=? AND local_no IS NULL",
    ).run(x.localNo, x.localCarrier || detect(x.localNo), r.id);
  trk42.addEvent(
    r.id,
    Date.parse(x.at),
    "E-post · " + STATUS_TEXT[x.status],
    "",
  );
  return true;
});
export async function hentPost(u, send = hentFraCloud) {
  if (!post) return null;
  const konto = skjoldKontoFor(u),
    config = kv.get(OWNER, "skjold_cloud", {}),
    server = config?.servere?.lab;
  if (!konto || !server?.serverId) return null;
  const base = cloudUrl(config),
    secret = openSecret(server.hemmelighet);
  if (!secret || !base.startsWith("https://")) return null;
  const stamp = JSON.stringify([
    base,
    server.serverId,
    konto.sub,
    konto.kobletAt,
  ]);
  const lagret = kv.get(u, nokkel, {});
  let ack = lagret.stamp === stamp ? lagret.ack : undefined,
    found = 0;
  for (let i = 0; i < 10; i++) {
    const res = await send(
      base +
        "/api/cloud/servers/" +
        encodeURIComponent(server.serverId) +
        "/mail/packages/pull",
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        headers: {
          authorization:
            "Basic " +
            Buffer.from(server.serverId + ":" + secret).toString("base64"),
          "content-type": "application/json",
        },
        body: JSON.stringify({ sub: konto.sub, ack }),
      },
    );
    if (res.status === 409 && ack) {
      kv.set(u, nokkel, { stamp, enabled: false });
      break;
    }
    if (!res.ok) {
      if ([401, 403, 410].includes(res.status))
        kv.set(u, nokkel, { stamp, enabled: false });
      throw Error("Kunne ikke hente pakkepost");
    }
    const data = await res.json();
    const nå = skjoldKontoFor(u);
    if (nå?.sub !== konto.sub || nå?.kobletAt !== konto.kobletAt) return null;
    if (data.enabled !== true || !data.item) {
      kv.set(u, nokkel, { stamp, enabled: data.enabled === true });
      break;
    }
    if (importer(u, data.item)) found++;
    if (ack === data.item.id) break;
    ack = data.item.id;
    kv.set(u, nokkel, { stamp, ack, enabled: true });
  }
  if (found) trk46.changed(u, "import");
  return { ok: true, found };
}

const api = new Hono();
api.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  const okt = pakkeBruker(c);
  if (!okt) return c.json({ error: "Logg inn med Skjold på nytt" }, 401);
  c.set("user", okt.bruker);
  c.set("okt", okt.hash);
  return runAsUser(okt.bruker, next);
});
api.post("/logout", (c) => {
  q("DELETE FROM pakker_okter WHERE hash=?").run(c.get("okt"));
  return c.json({ ok: true });
});
api.get("/", (c) => {
  const u = c.get("user");
  const items = q(
    "SELECT * FROM hl_shipments WHERE user_id=? ORDER BY archived,updated_at DESC",
  )
    .all(u)
    .map((r) => {
      const v = trk42.view(r);
      return {
        id: r.id,
        trackingNo: v.trackingNo,
        name: v.title,
        carrier: v.carrierName,
        status: v.statusText,
        archived: v.archived,
        events: v.events,
        localNo: v.localNo,
        localCarrier: v.localCarrierName,
        url: v.carrier === "other" ? null : v.url,
        manual: manuell.has(v.carrier),
        via: v.viaLabel,
        error: v.updateError?.text,
        eta: v.eta,
      };
    });
  return c.json({
    items,
    carriers: CARRIERS.filter((x) => x.id !== "other").map(({ id, name }) => ({
      id,
      name,
      live: aktive.includes(id),
    })),
    mail: post && !!kv.get(u, nokkel, {}).enabled,
  });
});
api.post("/", async (c) => {
  const b = await c.req.json().catch(() => null),
    u = c.get("user"),
    no = normNo(b?.trackingNo);
  if (!nummer(no) || (b?.carrier && !gyldig(b.carrier)))
    return c.json({ error: "Kontroller nummer og transportør" }, 400);
  const { shipment: r, created } = upsertShipment({
    user: u,
    trackingNo: no,
    carrier: b.carrier || detect(no),
    name: String(b.name || "").slice(0, 120),
  });
  if (!created && gyldig(b.carrier)) {
    q(
      "UPDATE hl_shipments SET carrier_override=?,gratis=1,checked_at=NULL WHERE id=? AND user_id=?",
    ).run(b.carrier, r.id, u);
    trk46.changed(u, "updated", { id: r.id });
  }
  if (created) {
    q("UPDATE hl_shipments SET gratis=1 WHERE id=?").run(r.id);
    trk46.changed(u, "created", { id: r.id });
    if (aktive.includes(r.carrier)) await trk42.refresh(trk42.byId(r.id));
  }
  return c.json({ ok: true, created });
});
api.put("/:id", async (c) => {
  const b = await c.req.json().catch(() => null),
    u = c.get("user");
  if (typeof b?.archived !== "boolean")
    return c.json({ error: "Ugyldig valg" }, 400);
  if (
    !q(
      "UPDATE hl_shipments SET archived=?,updated_at=? WHERE id=? AND user_id=?",
    ).run(+b.archived, Date.now(), c.req.param("id"), u).changes
  )
    return c.json({ error: "Ukjent sending" }, 404);
  trk46.changed(u, "updated");
  return c.json({ ok: true });
});
export default api;
