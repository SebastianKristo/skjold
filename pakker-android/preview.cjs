const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  try {
    const p = await b.newPage({
      viewport: { width: 393, height: 852 },
      hasTouch: true,
      isMobile: true,
    });
    p.setDefaultTimeout(10000);
    p.on("pageerror", (e) => console.log(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 250));
    });
    await p.goto("http://localhost:8197/");
    const shot = async (name) => {
      await p.waitForTimeout(440);
      await p.screenshot({ path: name + ".png" });
    };
    const click = (x) =>
      p.getByText(x, { exact: true }).filter({ visible: true }).first().click();
    const button = (x) =>
      p.getByRole("button", { name: x, exact: true }).click();
    await p.emulateMedia({ colorScheme: "light" });
    await button("Andre måter å komme i gang på");
    await button("Tilbake");
    await shot("welcome");
    await button("Andre måter å komme i gang på");
    await button("Fortsett lokalt");
    await p.getByText("Pakker", { exact: true }).first().waitFor();
    await shot("home");
    await p.emulateMedia({ colorScheme: "dark" });
    await shot("dark");
    await click("Nike");
    await shot("dark-map");
    await button("Tilbake");
    await button("Profil");
    await shot("profile");
    await click("Vis velkomstskjermen");
    await button("Andre måter å komme i gang på");
    await button("Fortsett lokalt");
    await p.getByText("Utseende").filter({ visible: true }).waitFor();
    await click("Lys");
    await button("Ferdig");
    await p.reload();
    await p.getByText("Pakker", { exact: true }).first().waitFor();
    const color = () =>
      p.locator("body").evaluate((el) => getComputedStyle(el).backgroundColor);
    if ((await color()) !== "rgb(255, 255, 255)")
      throw Error("Theme persistence");
    await button("Profil");
    await click("System");
    if ((await color()) !== "rgb(16, 18, 25)") throw Error("System theme");
    await button("Ferdig");
    await p.emulateMedia({ colorScheme: "light" });
    await button("Profil");
    await click("E-postimport");
    await button("Tilbake");
    await button("Ferdig");
    await p.setViewportSize({ width: 320, height: 650 });
    await shot("compact");
    await p.setViewportSize({ width: 393, height: 852 });
    await click("Nike");
    await shot("tracking");
    await button("Tilbake");
    await button("Legg til pakke");
    await click("Importer fra e-post");
    await shot("email");
    await button("Tilbake");
    await button("Tilbake");
    await click("Leverte");
    await click("Zara");
    await button("Tilbake");
    await button("Uleste varsler");
    await click("Merk alle som lest");
    await button("Pakker");
    await click("Alle");
    await button("Legg til pakke");
    await button("Posten");
    await button("Instabox");
    await p.getByLabel("Sporingsnummer").fill("TEST123");
    await p.getByLabel("Navn på pakken").fill("New shoes");
    await click("Lagre pakke");
    await click("Arkiver pakke");
    await click("Arkiv");
    await click("New shoes");
    await click("Gjenopprett pakke");
    await button("Pakker");
    await p.reload();
    await button("Søk i pakker");
    await p
      .getByPlaceholder("Navn, transportør eller sporingsnummer")
      .fill("TEST123");
    await click("New shoes");
    await button("Rediger pakke");
    await p.getByLabel("Navn på pakken").fill("New boots");
    await click("Lagre endringer");
    await click("New boots");
    console.log("flows passed");
  } finally {
    await b.close();
  }
})();
