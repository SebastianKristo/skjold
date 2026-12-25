const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch();
  try {
    for (const name of ["atlas", "studio", "pulse"]) {
      const page = await b.newPage({ reducedMotion: "reduce" });
      page.setDefaultTimeout(2500);
      const errors = [];
      page.on("pageerror", (e) => {
        console.log(e.message);
        errors.push(e);
      });
      await page.goto("http://127.0.0.1:48627/?design=" + name);
      const click = (sel) => page.locator(sel).first().click();
      for (const width of [1440, 1024, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 960 });
        await page.waitForTimeout(150);
        await page.screenshot({ path: "/tmp/" + name + width + ".png" });
        const w = await page.evaluate(
          () => document.documentElement.scrollWidth,
        );
        assert.equal(w, width);
        if (name === "atlas")
          assert.ok((await page.locator(".canvas").boundingBox()).height > 240);
      }
      await page.setViewportSize({ width: 1440, height: 960 });
      await page.emulateMedia({ reducedMotion: "no-preference" });
      if (name === "atlas") {
        await click("[data-do=atlasZoom]");
        assert.ok((await page.locator(".canvas").boundingBox()).height > 240);
        await click("[data-do=play]");
        await click("[data-do=play]");
        await click("[data-do=play]");
        await page.waitForFunction(
          () => !document.querySelector(".playing"),
          null,
          { timeout: 7000 },
        );
        assert.equal(await page.locator(".tick.lit").count(), 3);
        await click(".tick");
        await click(".parcel:nth-child(2)");
      }
      if (name === "studio") {
        await click(".switcher [data-do=route]");
        await page.waitForSelector(".routePane .city");
        assert.equal(
          await page.textContent(".routePane strong"),
          "Alnabru, Oslo",
        );
        await click("[data-do=earlier]");
        assert.equal(await page.textContent(".routePane strong"), "Lørenskog");
        await page.waitForTimeout(540);
        await page.screenshot({ path: "/tmp/studiokart.png" });
        await click("[data-do=journey]");
        await click(".ticket .event:last-child");
        assert.equal(await page.textContent(".routePane strong"), "Lillestrøm");
        const box = await page.locator(".vista").boundingBox();
        await page.mouse.move(box.x + 300, box.y + 150);
        await page.mouse.down();
        await page.mouse.move(box.x + 180, box.y + 150, { steps: 6 });
        await page.mouse.up();
        assert.match(await page.textContent(".tile.picked"), /Apple/);
        assert.equal(await page.textContent(".routePane strong"), "Lørenskog");
        await click("[data-do=journey]");
        await click(".tile:nth-child(2)");
        await click("[data-do=next]");
      }
      if (name === "pulse") {
        await click("[data-do=hour]");
        await page.keyboard.press("Escape");
      }
      await click("[data-do=details]");
      await click("[data-do=note]");
      await page.fill("textarea", "Test");
      await click("form button");
      await click("dialog [data-do=star]");
      await click("[data-do=stars]");
      await click("[data-do=download]");
      await click("#theme");
      await click("#design");
      assert.equal(await page.locator(".choice").count(), 4);
      await click('.choice[href="?design=original"]');
      await page.waitForSelector(".hero");
      await click("#design");
      await click('.choice[href="?design=' + name + '"]');
      await click('[data-do="stars"]');
      await click('[data-do="details"]');
      assert.equal(await page.textContent(".memo"), "Test");
      assert.equal(errors.length, 0);
      await page.close();
      console.log(name, "OK");
    }
  } finally {
    await b.close();
  }
})();
