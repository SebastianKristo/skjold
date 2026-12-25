const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({
    viewport: { width: 402, height: 874 },
    colorScheme: "dark",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(8500);
  const tap = (label) =>
    p.getByRole("button", { name: label, exact: true }).click();
  const click = (x) =>
    p.getByText(x, { exact: true }).filter({ visible: true }).first().click();
  const shot = async (x) => {
    await p.waitForTimeout(520);
    await p.screenshot({ path: "frame-demo-" + x + ".png" });
  };
  try {
    await p.goto("http://localhost:8197/?screen=adaptive");
    await tap("Andre måter å komme i gang på");
    await tap("Fortsett lokalt");
    await tap("Legg til pakke");
    await tap("Lag demonummer");
    const id = await p
      .getByLabel("Sporingsnummer", { exact: true })
      .inputValue();
    await p.getByLabel("Navn på pakken").fill("Kamera");
    await click("Spor pakke");
    await click("Neste steg");
    await p.getByText("Sendt med fly").waitFor();
    await click("Neste steg");
    await p.getByText("Ankom tollen").waitFor();
    await shot("customs");
    await tap("Åpne kart i fullskjerm");
    await tap("Forrige hendelse");
    await tap("Vis hele ruten");
    await shot("map");
    await tap("Lukk kart");
    await click("Spill av");
    await p.getByText("Ankom pakkesentralen").waitFor({ timeout: 18000 });
    await click("Pause");
    await click("Neste steg");
    await click("Neste steg");
    await tap("Åpne leveringsbilde");
    await shot("photo");
    await tap("Tilbake");
    await tap("Tilbake");
    await p.reload();
    await tap("Søk i pakker");
    await p.getByPlaceholder("Navn, transportør eller sporingsnummer").fill(id);
    await click("Kamera");
    await p.getByText("Start demoen på nytt").waitFor();
    await click("Start demoen på nytt");
    await p.getByText("1 av 6").waitFor();
    await tap("Tilbake");
    await tap("Tilbake");
    await tap("Profil");
    await click("E-postimport");
    await click("Simuler ny e-post");
    await click("Fjellsko");
    await p.getByText("2 av 6").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "Demo: onboard, generate, tracking, map, playback, photo, restart, search, import passed",
    );
  } catch (e) {
    console.log(errors);
    await shot("fail");
    throw e;
  } finally {
    await b.close();
  }
})();
