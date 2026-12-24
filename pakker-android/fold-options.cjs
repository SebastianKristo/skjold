const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  try {
    const p = await b.newPage({
      viewport: { width: 900, height: 1000 },
      colorScheme: "dark",
      deviceScaleFactor: 1.5,
    });
    p.setDefaultTimeout(8000);
    p.on("pageerror", (e) => console.log(e.message));
    await p.goto("http://127.0.0.1:48702/?device=fold&meny=A");
    const frame = p.frameLocator("iframe");
    await frame.getByText("Sporingshistorikk").first().waitFor();
    await p.waitForTimeout(2400);
    for (const k of "ABC") {
      await p.getByRole("button", { name: k, exact: true }).click();
      await p.waitForTimeout(650);
      await frame.getByTestId("skjold-launch").waitFor({ state: "detached" });
      await p.screenshot({ path: "../Fold-" + k + ".png" });
      await frame.getByRole("tab", { name: "Varsler" }).click();
      await p.waitForTimeout(480);
      await frame.getByRole("tab", { name: "Pakker" }).click();
      await p.waitForTimeout(550);
    }
    await p.getByText("Brett inn").click();
    await p.waitForTimeout(950);
    await p.getByText("Brett ut").click();
    await p.waitForTimeout(950);
    await frame.getByText("Sporingshistorikk").first().waitFor();
    console.log("OK");
  } finally {
    await b.close();
  }
})();
