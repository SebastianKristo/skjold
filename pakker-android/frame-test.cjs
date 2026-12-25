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
    await p.goto("http://localhost:8197/?iphone=17");
    const frame = p.frameLocator("iframe");
    const shot = async (name) => {
      await p.waitForTimeout(600);
      await p.screenshot({ path: "frame-" + name + ".png" });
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
    const action = (name) =>
      frame.getByRole("button", { name, exact: true }).click();
    await action("Søk i pakker");
    await frame.getByLabel("Norsk tastatur").waitFor();
    await shot("keyboard");
    for (const letter of ["n", "i", "k", "e"]) await action(letter);
    const field = frame.getByRole("textbox").or(frame.getByRole("searchbox"));
    if ((await field.inputValue()) !== "nike") throw Error("Typing failed");
    await field.press("ArrowLeft");
    await action("Slett");
    if ((await field.inputValue()) !== "nie") throw Error("Editing failed");
    await action("Søk");
    await action("Tilbake");
    await action("Profil");
    await shot("profile");
    await action("Ferdig");
    await p.mouse.move(330, 360);
    await p.mouse.down();
    await p.mouse.move(152, 365, { steps: 18 });
    await shot("transition");
    await p.mouse.move(120, 365, { steps: 5 });
    await p.mouse.up();
    await shot("swiped");
    await frame
      .getByText("Flyfrakt", { exact: true })
      .filter({ visible: true })
      .waitFor();
    await action("Forrige pakke");
    for (const status of ["plane", "hub", "customs", "house", "shop"]) {
      await action("Neste pakke");
      await shot(status);
    }
    await action("Neste pakke");
    await frame.getByText("Nike").filter({ visible: true }).first().click();
    await frame.getByText("Sporingshistorikk").waitFor();
    await shot("map");
    await action("Del pakke");
    await frame.getByText("Del pakke", { exact: true }).first().waitFor();
    await shot("share");
    await action("Tilbake");
    await frame.getByText("Sporingshistorikk").waitFor();
    await p.emulateMedia({ colorScheme: "light" });
    await shot("light");
    const tap = (name) =>
      frame.getByRole("button", { name, exact: true }).click();
    await tap("Åpne kart i fullskjerm");
    await shot("full");
    await p.emulateMedia({ colorScheme: "dark" });
    await shot("night");
    await tap("Forrige hendelse");
    await tap("Zoom inn");
    await shot("zoom");
    await tap("Vis hele ruten");
    await tap("Lukk kart");
    await frame.getByText("Sporingshistorikk").waitFor();
    await p.emulateMedia({ colorScheme: "dark" });
    await tap("Tilbake");
    await tap("Uleste varsler");
    await tap("Simuler ny sporingshendelse");
    await shot("notice");
    await tap("Vis på låseskjermen");
    await shot("lock");
    await tap("Utvid leveringsbilde");
    await shot("lock-photo");
    await tap("Åpne levert pakke");
    await frame.getByLabel("Åpne leveringsbilde").waitFor();
    await shot("proof");
    await tap("Åpne leveringsbilde");
    await frame.getByText("Eksempelbilde fra demoen").waitFor();
    await shot("photo");
    await tap("Tilbake");
    await tap("Tilbake");
    await frame.getByText("Tilbakestill demo").waitFor();
    if (await frame.getByText("Merk alle som lest").isVisible())
      await tap("Merk alle som lest");
    await shot("reset");
    await tap("Tilbakestill demo");
    await frame.getByText("Simuler ny sporingshendelse").waitFor();
    await tap("Vis på låseskjermen");
    await tap("Tilbake til Pakker");
    await frame.getByText("Simuler ny sporingshendelse").waitFor();
    await p.setViewportSize({ width: 747, height: 795 });
    await p.goto("http://localhost:8197/");
    await p
      .frameLocator("iframe")
      .getByText("Pakker", { exact: true })
      .first()
      .waitFor();
    await frame.getByTestId("skjold-launch").waitFor({ state: "detached" });
    await shot("desktop");
    await p.setViewportSize({ width: 474, height: 948 });
    await p.goto("http://localhost:8197/?iphone=17&lock=photo");
    await frame.getByLabel("Skjul stort bilde").waitFor();
    await frame.getByTestId("skjold-launch").waitFor({ state: "detached" });
    await shot("direct");
    await frame
      .locator("body")
      .evaluate(() => localStorage.removeItem("parcel.welcome"));
    await p.goto("http://localhost:8197/?iphone=17");
    const slide = frame.getByRole("button", {
      name: "Logg inn med Skjold",
      exact: true,
    });
    await slide.waitFor();
    await frame.getByTestId("skjold-launch").waitFor({ state: "detached" });
    const box = await slide.boundingBox();
    await p.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
    await p.mouse.down();
    await p.mouse.move(box.x + box.width * 0.9, box.y + box.height / 2, {
      steps: 20,
    });
    await p.mouse.up();
    await frame.getByLabel("Skjold OS-adresse").waitFor();
    if (failures.length) throw Error(failures.join(" "));
    console.log("frame passed");
  } finally {
    await browser.close();
  }
})();
