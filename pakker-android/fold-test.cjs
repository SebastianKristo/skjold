const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch();
  try {
    const p = await b.newPage({
      viewport: { width: 1040, height: 910 },
      colorScheme: "dark",
    });
    p.setDefaultTimeout(6500);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto("http://localhost:8197/?device=fold");
    const frame = p.frameLocator("iframe");
    const shot = async (name) => {
      await p.waitForTimeout(550);
      await p.screenshot({ path: "frame-z-" + name + ".png" });
    };
    const flip = async (name) => {
      await p.getByRole("button", { name }).click();
      await p.waitForTimeout(850);
    };
    const button = (name) =>
      frame.getByRole(
        ["Arkiv", "Pakker", "Varsler"].includes(name) ? "tab" : "button",
        { name, exact: true },
      );
    await frame.getByText("Sporingshistorikk").waitFor();
    await frame.getByTestId("skjold-launch").waitFor({ state: "detached" });
    await shot("open");
    await button("Profil").click();
    await frame.getByText("Administrer konto").waitFor();
    await shot("profile");
    await flip("Brett inn");
    await shot("profile-closed");
    await button("Vis kontodetaljer").click();
    await frame.getByText(/Demoprofil/).waitFor();
    await flip("Brett ut");
    await button("Lukk profil").click();
    await frame.getByText("Sporingshistorikk").waitFor();
    await button("Neste pakke").click();
    await button("Spor hos FedEx").waitFor();
    await button("Forrige pakke").click();
    await button("Spor hos UPS").waitFor();
    await frame.getByRole("button", { name: /^Velg Apple/ }).click();
    await frame.getByText("Sendt med fly").waitFor();
    await button("Spor hos FedEx").waitFor();
    await frame.getByRole("button", { name: /^Velg Nike/ }).click();
    await button("Spor hos UPS").waitFor();
    await flip("Brett inn");
    await button("Spor hos UPS").waitFor();
    await button("Tilbake").click();
    await button("Skjul sporingskort").waitFor();
    await shot("closed");
    await p.mouse.move(505, 440);
    await p.mouse.wheel(0, 420);
    await button("Vis sporingskort").waitFor();
    await p.waitForTimeout(480);
    const heading = frame.getByText("Alle pakker", { exact: true });
    const before = await heading.boundingBox();
    await p.mouse.wheel(0, 840);
    await shot("bottom");
    const after = await heading.boundingBox();
    assert.ok(
      Math.abs(before.y - after.y) < 2,
      JSON.stringify({ before, after }),
    );
    await button("Vis sporingskort").click();
    await button("Skjul sporingskort").waitFor();
    await button("Aktive").click();
    await flip("Brett ut");
    await frame.getByText("Sporingshistorikk").waitFor();
    assert.equal(await frame.getByText("Zara", { exact: true }).count(), 0);
    await frame.getByText("Amazon", { exact: true }).waitFor();
    await p.setViewportSize({ width: 500, height: 800 });
    await shot("small");
    await p.setViewportSize({ width: 1040, height: 910 });
    await frame.getByRole("button", { name: /^Velg Apple/ }).click();
    await button("Åpne kart i fullskjerm").click();
    await button("Lukk kart").click();
    await flip("Brett inn");
    await button("Spor hos FedEx").waitFor();
    await flip("Brett ut");
    await button("Neste pakke").waitFor();
    await button("Spor hos FedEx").waitFor();
    await button("Arkiv").click();
    await frame.getByText("Arkivet er tomt").waitFor();
    await button("Pakker").click();
    await p.emulateMedia({ colorScheme: "light" });
    await button("Leverte").click();
    await button("Åpne leveringsbilde").waitFor();
    await shot("light");
    await p.goto("http://localhost:8197/?device=android");
    await button("Legg til pakke").waitFor();
    await button("Arkiv").click();
    await shot("android");
    await button("Pakker").click();
    await button("Søk i pakker").click();
    await frame.locator("input").first().waitFor();
    assert.deepEqual(errors, []);
    console.log("Fold + sticky passed");
  } finally {
    await b.close();
  }
})();
