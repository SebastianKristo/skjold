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
    await handle.click();
    await p.waitForTimeout(650);
    await tap("Rediger pakke");
    await tap("Avsender og mottaker");
    const party = async (role, data) => {
      for (const [i, k] of [
        "Navn",
        "Gateadresse",
        "Postnummer",
        "Poststed",
        "Land",
      ].entries())
        await frame.getByLabel(role + " · " + k, { exact: true }).fill(data[i]);
    };
    await party("Mottaker", [
      "Sebastian",
      "Eksempelgata 8B",
      "0550",
      "Oslo",
      "Norge",
    ]);
    await tap("Avsender");
    await party("Avsender", [
      "Nike",
      "Eksempelveien 12",
      "2000",
      "Lillestrøm",
      "Norge",
    ]);
    await frame.getByText("Lagre endringer").click();
    await frame.getByText("Sebastian", { exact: true }).waitFor();
    const dest = frame.getByText("Leveringsadresse", { exact: true });
    await dest.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await shot("adresse");
    await p.emulateMedia({ colorScheme: "light" });
    await shot("adresse-lys");
    await tap("Rediger pakke");
    await tap("Avsender og mottaker");
    await frame
      .getByLabel("Annen leveringsadresse", { exact: true })
      .first()
      .click();
    await party("Leveringsadresse", [
      "Hentested",
      "Hentegata 7",
      "0123",
      "Oslo",
      "Norge",
    ]);
    await frame.getByText("Lagre endringer").click();
    await frame.getByText("Hentested", { exact: true }).waitFor();
    await frame.getByText("Sebastian", { exact: true }).waitFor();
    console.log("OK", failures);
  } finally {
    await browser.close();
  }
})();
