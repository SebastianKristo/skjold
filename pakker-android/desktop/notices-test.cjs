const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch();
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 960 } }),
      errors = [];
    p.on("pageerror", (e) => {
      console.log(e);
      errors.push(e);
    });
    p.setDefaultTimeout(4000);
    await p.goto("http://127.0.0.1:48627/?design=studio");
    await p.click(".tile:nth-child(4)");
    await p.waitForTimeout(950);
    await p.screenshot({ path: "/tmp/stamp.png" });
    await p.click("#bell");
    await p.waitForTimeout(650);
    await p.screenshot({ path: "/tmp/varsler.png" });
    await p.click('[data-do=noticeFilter][data-i="2"]');
    assert.equal(await p.locator(".notice").count(), 2);
    await p.click(".notice");
    await p.waitForSelector(".visual-house");
    await p.reload();
    await p.click("#theme");
    await p.emulateMedia({ reducedMotion: "reduce" });
    for (const width of [390, 320, 768]) {
      await p.setViewportSize({ width, height: 810 });
      await p.click("#bell");
      assert.equal(await p.locator(".notice.unread").count(), 5);
      await p.screenshot({ path: "/tmp/varsler" + width + ".png" });
      assert.ok(
        await p
          .locator(".feed")
          .evaluate((e) => e.scrollWidth === e.clientWidth),
      );
      await p.keyboard.press("Escape");
      await p.click(".tile:nth-child(4)");
      await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await p.waitForTimeout(450);
      await p.screenshot({ path: "/tmp/toll" + width + ".png" });
    }
    await p.click("#bell");
    await p.click(".readAll");
    await p.click('[data-do=noticeFilter][data-i="1"]');
    await p.waitForSelector(".quiet");
    await p.keyboard.press("Escape");
    assert.equal(await p.locator("#bell i").count(), 0);
    assert.equal(errors.length, 0);
    console.log("Varsler OK");
  } finally {
    await b.close();
  }
})();
