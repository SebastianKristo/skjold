const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch();
  try {
    const p = await b.newPage({
      viewport: { width: 402, height: 874 },
      colorScheme: "dark",
    });
    const errors = [];
    p.on("pageerror", (e) => {
      console.log(e.message);
      errors.push(e.message);
    });
    p.setDefaultTimeout(4000);
    const button = (name) => p.getByRole("button", { name, exact: true });
    const shot = async (name) => {
      await p.waitForTimeout(550);
      await p.screenshot({ path: "frame-" + name + ".png" });
    };
    await p.goto("http://localhost:8197/?screen=adaptive");
    await button("Andre måter å komme i gang på").click();
    await button("Fortsett lokalt").click();
    await button("Skjul sporingskort").waitFor();
    await shot("compact");
    async function drag(name, dy) {
      const r = await button(name).boundingBox();
      const x = r.x + r.width / 2,
        y = r.y + 14;
      await p.mouse.move(x, y);
      await p.mouse.down();
      await p.mouse.move(x, y + dy, { steps: 22 });
      await p.mouse.up();
    }
    await p.mouse.move(180, 380);
    await p.mouse.wheel(0, 215);
    await shot("scrolled");
    await button("Vis sporingskort").waitFor();
    await p.mouse.wheel(0, -440);
    await button("Skjul sporingskort").waitFor();
    await p.waitForTimeout(450);
    await drag("Skjul sporingskort", -270);
    await shot("hidden");
    await button("Vis sporingskort").waitFor();
    await p.getByText("Alle pakker", { exact: true }).waitFor();
    await drag("Vis sporingskort", 265);
    await shot("restored");
    await button("Skjul sporingskort").click();
    await button("Vis sporingskort").waitFor();
    await button("Vis sporingskort").click();
    await button("Skjul sporingskort").waitFor();
    for (const [name, width, height] of [
      ["android", 393, 852],
      ["fold", 844, 795],
      ["ipad", 1194, 834],
      ["narrow", 344, 810],
    ]) {
      await p.setViewportSize({ width, height });
      await shot(name);
      await p.getByText("Nike", { exact: true }).first().click();
      await button("Spor hos UPS").waitFor();
      await shot(name + "-detail");
      if (name === "ipad") {
        await p
          .context()
          .route("https://www.ups.com/**", (r) => r.fulfill({ body: "ok" }));
        const pending = p.context().waitForEvent("page", { timeout: 4000 });
        await button("Spor hos UPS").click();
        const tab = await pending;
        await tab.waitForLoadState();
        assert.equal(
          new URL(tab.url()).searchParams.get("tracknum"),
          "1Z84A6900391822671",
        );
        await tab.close();
      }
      await button("Tilbake").click();
    }
    assert.deepEqual(errors, []);
    console.log("adaptive passed");
  } finally {
    await b.close();
  }
})();
