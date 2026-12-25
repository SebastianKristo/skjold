const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch();
  try {
    const page = await b.newPage({
      viewport: { width: 1440, height: 990 },
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(2500);
    const errors = [];
    page.on("pageerror", (e) => {
      console.log(e.message);
      errors.push(e);
    });
    await page.goto(process.env.URL || "http://127.0.0.1:48627/");
    const click = (s) => page.locator(s).first().click();
    for (const width of [1440, 1024, 940, 820, 741, 390, 320]) {
      await page.setViewportSize({ width, height: 990 });
      await page.waitForTimeout(250);
      await page.screenshot({ path: "/tmp/desk" + width + ".png" });
      assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
    }
    await page.setViewportSize({ width: 1440, height: 980 });
    await click("[data-do=next]");
    await page.waitForSelector(".hero .Apple");
    await click("[data-do=prev]");
    await click("[data-do=expand]");
    await click("dialog [data-do=plus]");
    await click('dialog [data-do=event][data-i="0"]');
    await page.keyboard.press("Escape");
    await click("#add");
    await page.fill("[name=id]", "TEST1234");
    await page.fill("[name=carrier]", "Posten");
    await click("form button");
    await page.reload();
    await page.waitForSelector(".hero .identity");
    assert.match(await page.textContent(".code"), /TEST1234/);
    await click("[data-do=details]");
    await click("[data-do=archive]");
    await click('nav [data-i="2"]');
    await click('.record[data-id="TEST1234"]');
    await click("[data-do=archive]");
    await click('nav [data-i="0"]');
    await page.fill(".search input", "Nike");
    await page.waitForSelector(".hero .Nike");
    await page.fill(".search input", "");
    await click("#theme");
    await page.waitForSelector(".night");
    await click('nav [data-i="1"]');
    await page.waitForSelector(".big");
    await click('nav [data-i="0"]');
    await click('[data-do="next"]');
    await click("[data-do=next]");
    await page.waitForTimeout(2700);
    await page.screenshot({ path: "/tmp/desk-night.png" });
    await click('nav [data-i="3"]');
    await click('[data-do="carrier"][data-name="Posten"]');
    await click('dialog [data-do="select"]');
    await click("#profile");
    await click('[data-do="examples"]');
    await page.waitForSelector(".code");
    assert.match(await page.textContent(".code"), /TEST1234/);
    await click("#profile");
    await click('[data-do="examples"]');
    assert.equal(errors.length, 0);
    console.log("OK");
  } finally {
    await b.close();
  }
})();
