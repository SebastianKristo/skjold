const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch();
  try {
    const p = await b.newPage({
        viewport: { width: 1440, height: 950 },
        reducedMotion: "reduce",
      }),
      errors = [];
    p.on("pageerror", (e) => {
      console.log(e);
      errors.push(e);
    });
    p.setDefaultTimeout(5000);
    await p.goto("http://127.0.0.1:48627/?design=studio");
    await p.click("#theme");
    for (const [i, w, h] of [
      [1, 35, 14],
      [6, 87, 47],
      [5, 26, 9],
    ]) {
      await p.click(".tile:nth-child(" + i + ")");
      await p.click(".receipt");
      await p
        .locator(".measure")
        .screenshot({ path: "/tmp/figure" + i + ".png" });
      assert.match(await p.textContent(".measure"), /170 cm/);
      const rect = p.locator('.sizeScene rect[fill="#e89b50"]');
      assert.equal(+(await rect.getAttribute("width")), w);
      assert.equal(+(await rect.getAttribute("height")), h);
      await p.click(".turnBox");
      assert.notEqual(+(await rect.getAttribute("width")), w);
      await p.keyboard.press("Escape");
    }
    await p.addInitScript(() => localStorage.setItem("parcel.welcome", "done"));
    await p.setViewportSize({ width: 400, height: 865 });
    await p.goto("http://127.0.0.1:48702/?screen=adaptive");
    await p.getByText("Nike", { exact: true }).first().click();
    await p.getByText("Mål og vekt", { exact: true }).scrollIntoViewIfNeeded();
    await p.getByText("Vis bredden", { exact: true }).first().click();
    await p.waitForTimeout(350);
    await p.screenshot({ path: "/tmp/figmobile.png" });
    assert.equal(errors.length, 0);
    console.log("Scale OK");
  } finally {
    await b.close();
  }
})();
