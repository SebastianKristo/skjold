const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
const { html } = require("./posten-test.cjs");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({
    viewport: { width: 402, height: 874 },
    colorScheme: "dark",
  });
  p.setDefaultTimeout(6500);
  const tap = (name) =>
    p
      .getByRole("button", { name, exact: true })
      .filter({ visible: true })
      .first()
      .click();
  const show = (text) =>
    p
      .getByText(text, { exact: false })
      .filter({ visible: true })
      .first()
      .waitFor();
  const pic = async (name) => {
    await p.waitForTimeout(400);
    await p.screenshot({ path: "/tmp/card-" + name + ".png" });
  };
  try {
    await p.addInitScript(() => localStorage.setItem("parcel.welcome", "done"));
    await p.goto("http://localhost:8198/?screen=adaptive");
    await tap("Legg til pakke");
    await tap("Posten");
    await pic("picker");
    await p.getByLabel("Søk etter transportør").fill("instabox");
    await tap("Instabox");
    await p.getByLabel("Sporingsnummer", { exact: true }).fill("DE12345678");
    await tap("Lagre pakke");
    await tap("Legg til hendelse");
    await p.getByPlaceholder("Poststed (valgfritt)").fill("Bergen");
    await tap("Lagre hendelse");
    await show("Bergen");
    await tap("Tilbake");
    await tap("Legg til pakke");
    await p.route("**/posten", (route) =>
      route.fulfill({
        body: html.replace(
          "</main>",
          '<div data-testid="parcel-details-dimensions-list"><dl> Lengde 26 cm Bredde 20 cm Høyde 9 cm Vekt 0,5 kg </dl></div></main>',
        ),
        contentType: "text/plain",
      }),
    );
    await p.getByLabel("Sporingsnummer", { exact: true }).fill("LL123456789NO");
    await tap("Spor hos Posten");
    await show("26 × 20 × 9 cm");
    await p.getByText("Mål og vekt").scrollIntoViewIfNeeded();
    await pic("size");
    await tap("Tilbake");
    await tap("Leverte");
    await p.mouse.move(210, 560);
    await p.mouse.wheel(0, 600);
    await p.waitForTimeout(550);
    await pic("sheet");
    console.log("Lokal pakke, historikk, kart og mål OK");
  } catch (e) {
    await pic("error");
    throw e;
  } finally {
    await b.close();
  }
})();
