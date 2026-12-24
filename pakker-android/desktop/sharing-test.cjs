const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch(),
    errors = [];
  let p;
  try {
    p = await b.newPage({ viewport: { width: 1240, height: 900 } });
    p.setDefaultTimeout(5400);
    p.on("pageerror", (e) => {
      console.log(e);
      errors.push(e);
    });
    await p.goto("http://127.0.0.1:48627/?design=studio");
    await p.click(".floats [data-do=share]");
    const frame = p.frameLocator(".shareWindow"),
      click = (s) => frame.locator(s).first().click();
    await click("[data-act=test]");
    await click("[data-value=email]");
    await p.waitForTimeout(350);
    await p.screenshot({ path: "/tmp/share-pakker.png" });
    await frame.locator("[name=recipient]").fill("nora@example.test");
    await click(".cta");
    await frame.getByText("E-post simulert").waitFor();
    const url = await frame.locator("input").inputValue();
    assert.ok(url.startsWith("http://127.0.0.1:48703/deling.html#"));
    const r = await b.newPage();
    r.setDefaultTimeout(3500);
    await r.goto(url);
    await r.getByText("Ute for levering").waitFor();
    await click("[data-act=manage]");
    await click("[data-act=stop]");
    await frame.getByText("Delingen er stoppet.").waitFor();
    await r.reload();
    await r.getByText(/utløpt/).waitFor();
    await click("[data-act=back]");
    await click("[data-value=app]");
    const recipient = "nora" + Date.now() + "@example.test";
    await frame.locator("[name=recipient]").fill(recipient);
    await click(".cta");
    await frame.getByText("Delt i appen").waitFor();
    await r.goto("http://127.0.0.1:48703/deling.html");
    await r.fill("input", recipient);
    await r.click(".cta");
    await r.fill("input[name=code]", await r.textContent("p b"));
    await r.click(".cta");
    await r.getByText("Ute for levering").waitFor();
    await click("[data-act=manage]");
    await click("[data-act=stop]");
    await frame.getByText("Delingen er stoppet.").waitFor();
    await r.reload();
    await r.getByText("Ingen aktive delinger.").first().waitFor();
    console.log("Web shares OK");
    await p.setViewportSize({ width: 402, height: 890 });
    await p.addInitScript(() => localStorage.setItem("parcel.welcome", "done"));
    await p.goto("http://127.0.0.1:48702/?screen=adaptive");
    await p.getByText("Nike", { exact: true }).first().click();
    await p
      .getByRole("button", { name: "Del pakke", exact: true })
      .first()
      .click();
    const mobile = p.frameLocator('iframe[title="Del pakke"]');
    await mobile.locator("[data-value=sms]").click();
    await p.screenshot({ path: "/tmp/share-mobile.png" });
    await mobile.locator("[data-value=link]").click();
    await mobile.locator(".cta").click();
    await mobile.getByText("Lenken er klar").waitFor();
    await mobile.locator("[data-act=manage]").click();
    await mobile.locator("[data-act=stop]").first().click();
    await mobile.getByText("Delingen er stoppet.").waitFor();
    assert.equal(errors.length, 0);
    console.log("Mobile shares OK");
  } catch (e) {
    await p.screenshot({ path: "/tmp/sharefail.png" });
    throw e;
  } finally {
    await b.close();
  }
})();
