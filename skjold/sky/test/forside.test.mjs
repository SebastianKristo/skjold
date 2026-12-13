import { test } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, B } from "./hjelp.mjs";

// Roten er Skjold Cloud-dashbordet (konto.html, se web.test.mjs). De gamle lenkene til enhets-appen (/?app fra
// Skjold-hjem-kortet og manifestet) går til /lyd/.
test("forsiden er Skjold Cloud-dashbordet, ?app sender til Skjold-appen på /lyd/", async () => {
  const mf = lagMiniflare({ serviceBindings: { ASSETS: () => new Response("<html>Skjold-appen</html>", { headers: { "content-type": "text/html" } }) } });
  try {
    const r = await mf.dispatchFetch(B + "/", { redirect: "manual" });
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-security-policy") || "", /frame-ancestors 'none'/);
    await r.text();
    const a = await mf.dispatchFetch(B + "/?app", { redirect: "manual" });
    assert.equal(a.status, 302);
    assert.equal(a.headers.get("location"), "/lyd/?app");
    await a.text();
  } finally {
    await mf.dispose();
  }
});
