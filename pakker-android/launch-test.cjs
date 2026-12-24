const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch();
  try {
    for (const [scheme, motion] of [
      ["dark", "no-preference"],
      ["light", "reduce"],
      ["light", "no-preference"],
    ]) {
      const p = await b.newPage({
        viewport: { width: 402, height: 874 },
        colorScheme: scheme,
        reducedMotion: motion,
      });
      const errors = [];
      p.on("pageerror", (e) => {
        errors.push(e.message);
        console.log(e.message);
      });
      p.setDefaultTimeout(9000);
      await p.goto("http://localhost:8197/?screen=adaptive");
      const cover = p.getByTestId("skjold-launch");
      await cover.waitFor();
      const t = Date.now();
      const start = await cover.evaluate((el) => [
        getComputedStyle(el).backgroundColor,
        getComputedStyle(el.children[1] || el).transform,
      ]);
      await p.waitForTimeout(850);
      await p.screenshot({
        path: "frame-start-" + scheme + "-" + motion + ".png",
      });
      await cover.waitFor({ state: "detached" });
      console.log(scheme, motion, Date.now() - t, start);
      await p
        .getByRole("button", {
          name: "Andre måter å komme i gang på",
          exact: true,
        })
        .click();
      await p
        .getByRole("button", { name: "Fortsett lokalt", exact: true })
        .click();
      await p.getByRole("button", { name: "Profil" }).click();
      assert.equal(await cover.count(), 0);
      assert.deepEqual(errors, []);
      await p.close();
    }
  } finally {
    await b.close();
  }
})();
