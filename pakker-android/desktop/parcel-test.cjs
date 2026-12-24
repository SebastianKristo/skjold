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
    await p.click(".tile:nth-child(5)");
    await p.click(".receipt");
    for (const width of [1440, 390, 320]) {
      await p.setViewportSize({ width, height: 910 });
      await p.screenshot({ path: "/tmp/details" + width + ".png" });
      assert.ok(
        await p
          .locator("dialog")
          .evaluate((e) => e.scrollWidth <= e.clientWidth),
      );
    }
    await p.click(
      ".journey .scan:last-of-type:not(.proofLink),.journey .scan[data-i='0']",
    );
    assert.equal(await p.getAttribute(".parcelMap", "data-stop"), "0");
    await p.click("[data-do=detailExpand]");
    await p.click("[data-do=detailPlus]");
    assert.equal(await p.getAttribute(".parcelMap", "data-zoom"), "1.5");
    await p.click("[data-do=detailExpand]");
    await p.click(".proofLink");
    await p.click("dialog [data-do=details]");
    await p.keyboard.press("Escape");
    await p.click("#add");
    const id = p.locator("[name=id]"),
      carrier = p.locator("[name=carrier]");
    await id.fill("1z 123456 7890123456");
    assert.equal(await carrier.inputValue(), "UPS");
    await id.fill("LL123456789NO");
    assert.equal(await carrier.inputValue(), "Posten");
    await id.fill("00357000000000000000");
    assert.equal(await carrier.inputValue(), "");
    await p.click("[data-choice=PostNord]");
    await id.fill("LL987654321NO");
    assert.equal(await carrier.inputValue(), "PostNord");
    for (const [i, val] of ["45", "20", "38"].entries())
      await p.locator("[name=cm]").nth(i).fill(val);
    await p.fill("[name=weight]", "0,86");
    await p.click(".contacts summary");
    await p.fill("[name=sender-person]", "Nettbutikk");
    await p.fill("[name=recipient-person]", "Ola");
    await p.fill("[name=recipient-zip]", "0150");
    assert.equal(await p.inputValue("[name=recipient-town]"), "Oslo");
    await p.check("[name=different]");
    await p.fill("[name=delivery-zip]", "5003");
    await p.fill("[name=delivery-street]", "Testveien 3");
    await p.click("form .primary");
    await p.reload();
    await p.click(".receipt");
    assert.match(await p.textContent(".measure"), /45 × 20 × 38 cm/);
    assert.match(await p.textContent(".destination"), /5003 Bergen/);
    assert.match(await p.textContent(".contactsGrid"), /0150 Oslo/);
    await p.route("https://www.openstreetmap.org/**", (r) =>
      r.fulfill({ body: "Map" }),
    );
    await p.click("[data-do=postalMap]");
    assert.match(await p.getAttribute(".postalFrame", "src"), /60.393,5.3242/);
    console.log("Details OK");
    await p.setViewportSize({ width: 500, height: 980 });
    await p.addInitScript(() => localStorage.setItem("parcel.welcome", "done"));
    await p.goto("http://127.0.0.1:48702/?screen=adaptive");
    await p
      .getByRole("button", { name: "Legg til pakke", exact: true })
      .first()
      .click();
    const code = p.getByLabel("Sporingsnummer", { exact: true });
    await code.fill("1Z1234567890123456");
    await p.getByText("Spor hos UPS", { exact: true }).waitFor();
    await code.fill("00357000000000000000");
    await p.waitForTimeout(400);
    await p.screenshot({ path: "/tmp/mobileAuto.png" });
    await p
      .getByRole("button", { name: "PostNord", exact: true })
      .first()
      .click();
    await p.getByText("Spor hos PostNord", { exact: true }).waitFor();
    await p
      .getByRole("button", { name: "Tilbake", exact: true })
      .first()
      .click();
    await p
      .getByRole("button", { name: /[Vv]arsler/ })
      .first()
      .click();
    await p.waitForTimeout(600);
    await p.screenshot({ path: "/tmp/mobileNotice.png" });
    assert.equal(errors.length, 0);
    console.log("Mobile OK");
  } finally {
    await b.close();
  }
})();
