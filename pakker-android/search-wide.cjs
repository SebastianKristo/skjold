const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  try {
    for (const device of ["ipad", "fold"]) {
      const p = await b.newPage({
        viewport:
          device === "ipad"
            ? { width: 1290, height: 910 }
            : { width: 900, height: 1000 },
        colorScheme: "dark",
      });
      p.setDefaultTimeout(6000);
      p.on("pageerror", (e) => console.log(e.message));
      await p.goto(
        "http://127.0.0.1:48702/?device=" +
          device +
          (device === "fold" ? "&meny=A" : ""),
      );
      const f = p.frameLocator("iframe"),
        btn = (name) => f.getByRole("button", { name, exact: true });
      const shot = async (n) => {
        await p.waitForTimeout(720);
        await p.screenshot({ path: "../" + device + "-" + n + ".png" });
      };
      await btn("Andre måter å komme i gang på").or(btn("Søk i pakker")).first().waitFor();
      if (await btn("Andre måter å komme i gang på").count()) {
        await btn("Andre måter å komme i gang på").click();
        await btn("Fortsett lokalt").click();
      }
      await btn("Søk i pakker").first().waitFor();
      await f.getByTestId("skjold-launch").waitFor({ state: "detached" });
      await shot("home");
      await btn("Søk i pakker").first().click();
      const input = f.getByLabel("Søk etter navn, transportør eller nummer");
      await input.waitFor();
      await shot("search");
      await input.fill("San Francisco");
      await f.getByText("1 treff").waitFor();
      await btn("Vis Apple 782394156021").click();
      await input.fill("1Z84 A6900");
      await btn("Vis Nike 1Z84A6900391822671").waitFor();
      await btn("Leverte").click();
      await f.getByText("Ingen pakker funnet").waitFor();
      await btn("Vis alle pakker").click();
      await p.emulateMedia({ colorScheme: "light" });
      await shot("light-search");
      if (device === "fold") {
        await input.fill("Apple");
        await p.getByText("Brett inn").click();
        await p.waitForTimeout(1000);
        await p.getByText("Brett ut").click();
        await p.waitForTimeout(1000);
        if ((await input.inputValue()) !== "Apple") throw Error("query lost");
      }
      console.log(device, "OK");
    }
  } finally {
    await b.close();
  }
})();
