import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { sendPush } from "../src/musikkpush.js";

const rid = "abcdefghijkl", ut = Math.floor(Date.now()/1000) + 180;
const mottaker = { type: "android", token: "a".repeat(100) };
test("Uten oppsett sendes ingenting", async () => {
  assert.equal(await sendPush({}, mottaker, rid, ut, assert.fail), "av");
});
test("Android sender bare ID, med utløp, og fjerner ugyldige enheter", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const env = { MUSIKK_FCM: JSON.stringify({ client_email: "test@example.org", project_id: "musikk-test",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }) }) };
  const status = await sendPush(env, mottaker, rid, ut, async (url, opts) => {
    if (url === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "test" });
    assert.equal(url, "https://fcm.googleapis.com/v1/projects/musikk-test/messages:send");
    const { message } = JSON.parse(opts.body);
    assert.deepEqual(JSON.parse(message.data.body), { skjoldRid: rid });
    assert.ok(parseInt(message.android.ttl) <= 180);
    return Response.json({ error: { details: [{ errorCode: "UNREGISTERED" }] } }, { status: 404 });
  });
  assert.equal(status, "slett");
  assert.equal(await sendPush(env, mottaker, rid, ut - 200, assert.fail), "utlopt");
});
