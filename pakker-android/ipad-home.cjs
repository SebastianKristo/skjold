const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  try {
    for (const device of ["ipad"]) {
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
      await btn("Vis sidefelt og kart").click();await shot("sidebar");
      await f.getByRole("button", { name: /Velg Apple/ }).click();
      await f
        .getByText(/San Francisco/)
        .first()
        .waitFor();
      await btn("Minimer sidefelt").click();
      await shot("compact");
      await btn("Utvid sidefelt").click();
      await p.emulateMedia({ colorScheme: "light" });
      await shot("day");
      for (const name of ["Varsler", "Arkiv", "Pakker"]) {
        await f.getByRole("tab", { name, exact: true }).click();
        await p.waitForTimeout(370);
      }
      await f.getByText("Sporingshistorikk").first().waitFor();
      await p.goto("http://127.0.0.1:48702/?screen=adaptive");
      await p.setViewportSize({ width: 768, height: 1024 });
      await p.getByRole("button",{name:"Vis sidefelt og kart"}).click()
      await p.getByRole("tab", { name: "Pakker" }).waitFor();
      await p.getByTestId("skjold-launch").waitFor({ state: "detached" });
      await shot("portrait");
      console.log("OK");
    }
  } finally {
    await b.close();
  }
})();
