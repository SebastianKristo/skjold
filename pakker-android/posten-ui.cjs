const { chromium } = require("playwright");
const { html } = require("./posten-test.cjs");
(async () => {
  const b = await chromium.launch();
  try {
    const p = await b.newPage({
      viewport: { width: 402, height: 874 },
      colorScheme: "dark",
    });
    p.setDefaultTimeout(30000);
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
    p.on("pageerror", (err) => console.error(err.message));
    await p.goto("http://localhost:8198/?screen=adaptive");
    await tap("Andre måter å komme i gang på");
    await tap("Fortsett lokalt");
    await tap("Legg til pakke");
    let calls = 0;
    await p.route("**/posten", (route) =>
      route.fulfill({
        body: [html, html.replace("Underveis", "Levert"), ""][calls++],
        contentType: "text/plain",
      }),
    );
    await p.getByLabel("Sporingsnummer", { exact: true }).fill("AB123456789NO");
    await tap("Spor hos Posten");
    await show("5003 Bergen");
    await tap("Åpne kart i fullskjerm");
    await tap("Forrige hendelse");
    await show("0024 Oslo");
    await tap("Lukk kart");
    await tap("Oppdater");
    await show("Levert");
    await tap("Oppdater");
    await show("Viser sist lagrede historikk");
    await show("5003 Bergen");
    console.log("Posten UI OK");
  } finally {
    await b.close();
  }
})();
