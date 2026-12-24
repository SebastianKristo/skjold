const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch();
  try {
    const p = await b.newPage({
      viewport: { width: 900, height: 1000 },
      colorScheme: "dark",
    });
    p.setDefaultTimeout(8500);
    await p.goto("http://127.0.0.1:48702/?device=fold&meny=A");
    const f = p.frameLocator("iframe");
    await f.getByText("Sporingshistorikk").first().waitFor();
    await f.getByTestId("skjold-launch").waitFor({ state: "detached" });
    for (const colorScheme of ["dark", "light"]) {
      await p.emulateMedia({ colorScheme });
      for (const mode of ["open", "closed"]) {
        await p.waitForTimeout(1050);
        const plus = f
          .getByRole("button", { name: "Legg til pakke", exact: true })
          .first();
        assert.equal(
          await plus.evaluate((e) => getComputedStyle(e.firstElementChild).backgroundColor),
          "rgb(206, 255, 55)",
        );
        await p.screenshot({
          path: "/tmp/accent-" + colorScheme + mode + ".png",
        });
        await p.getByText(mode === "open" ? "Brett inn" : "Brett ut").click();
      }
    }
    console.log("OK");
  } finally {
    await b.close();
  }
})();
