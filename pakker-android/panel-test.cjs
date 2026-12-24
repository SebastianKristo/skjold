const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage({
      viewport: { width: 474, height: 948 },
      colorScheme: "dark",
    });
    const failures = [];
    p.on("pageerror", (e) => failures.push(e.message));
    p.setDefaultTimeout(8000);
    await p.goto("http://127.0.0.1:48702/?iphone=17");
    const frame = p.frameLocator("iframe");
    const shot = async (name) => {
      await p.waitForTimeout(600);
      await p.screenshot({ path: "../Detalj-" + name + ".png" });
    };
    await frame.getByText("Logg inn med Skjold").waitFor();
    await frame.getByTestId("skjold-launch").waitFor({ state: "detached" });
    await shot("welcome");
    await frame.getByText("Andre måter å komme i gang på").click();
    await frame.getByText("Fortsett lokalt").waitFor();
    await shot("start");
    await frame.getByText("Fortsett lokalt").click();
    await frame.getByText("Pakker", { exact: true }).first().waitFor();
    await shot("home");
    await frame.getByText("Nike").filter({ visible: true }).first().click();
    const tap = (name) =>
      frame.getByRole("button", { name, exact: true }).click();
    await frame.getByText("Sporingshistorikk").waitFor();
    await shot("start");
    const handle = frame.getByRole("button", {
      name: "Endre høyde på pakkedetaljer",
    });
    const drag = async (dy) => {
      const r = await handle.boundingBox();
      let x = r.x + r.width / 2,
        y = r.y + 15;
      await p.mouse.move(x, y);
      await p.mouse.down();
      await p.mouse.move(x, y + dy, { steps: 16 });
      await p.mouse.up();
      await p.waitForTimeout(600);
    };
    const start = (await handle.boundingBox()).y;
    await drag(250);
    if ((await handle.boundingBox()).y < start + 120)
      throw Error("Kartet ble ikke større");
    await shot("map");
    await drag(-455);
    if ((await handle.boundingBox()).y > start - 100)
      throw Error("Panelet åpnet ikke");
    await shot("full");
    await p.emulateMedia({ colorScheme: "light" });
    await handle.click();
    await shot("light");
    await tap("Åpne kart i fullskjerm");
    await frame.getByTestId("fullmap").waitFor();
    await tap("Lukk kart");
    await tap("Del pakke");
    await frame.getByText("Del pakke", { exact: true }).first().waitFor();
    console.log(failures);
  } finally {
    await browser.close();
  }
})();
