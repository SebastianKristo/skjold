const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch();
  try {
    const page = await b.newPage({ reducedMotion: "reduce" }),
      errors = [];
    page.on("pageerror", (e) => {
      console.error(e);
      errors.push(e);
    });
    page.setDefaultTimeout(2400);
    const nav = (i) => page.click('nav [data-i="' + i + '"]');
    await page.goto("http://127.0.0.1:48627/?design=studio");
    for (const i of [3, 2]) {
      await nav(i);
      for (const width of [1440, 1024, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.mouse.move(0, 0);
        await page.screenshot({
          path: "/tmp/rapport" + i + "-" + width + ".png",
          fullPage: true,
        });
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth),
          width,
        );
      }
    }
    await nav(3);
    assert.equal(await page.textContent(".mass strong"), "100 kg");
    await page.click(".bars button");
    await page.waitForSelector("dialog .row");
    await page.keyboard.press("Escape");
    await nav(0);
    await page.click("#add");
    await page.fill("[name=id]", "PACK2026");
    await page.fill("[name=carrier]", "Posten");
    await page.fill("[name=weight]", "12,85");
    await page.selectOption("[name=flow]", "out");
    await page.click("form button");
    await page.reload();
    await nav(3);
    await page.selectOption("[data-report=source]", "own");
    assert.equal(await page.textContent(".mass strong"), "12,85 kg");
    await page.selectOption("[data-report=metric]", "count");
    await nav(0);
    await page.click(".receipt");
    await page.click("[data-do=archive]");
    await nav(2);
    await page.selectOption("[data-report=source]", "own");
    assert.equal(await page.locator(".record").count(), 1);
    await page.click(".record");
    await page.click("[data-do=archive]");
    await page.waitForSelector(".reports .empty");
    assert.equal(errors.length, 0);
    console.log("reports OK");
  } finally {
    await b.close();
  }
})();
