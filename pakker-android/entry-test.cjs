// Welcome and Skjold sign-in in the web export. Skjold OS is simulated with
// fictional values. Nothing leaves this machine.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
const host = "sky.example.org",
  os = "https://" + host,
  service = os + ":18787";
const code = "042917",
  proof = "a".repeat(64),
  ref = "b".repeat(32),
  token = "skm_" + "c".repeat(64);
(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 393, height: 852 },
      hasTouch: true,
      isMobile: true,
      colorScheme: "dark",
    });
    const seen = [];
    let claims = 0,
      approve = true,
      refuse = 0;
    const json = (route, status, body) =>
      route.fulfill({
        status,
        contentType: "application/json",
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
        },
        body: JSON.stringify(body),
      });
    await context.route(os + "/**", (route) => {
      const request = route.request(),
        url = new URL(request.url());
      if (request.method() === "OPTIONS") return json(route, 204, {});
      seen.push(
        request.method() +
          " " +
          url.pathname +
          " " +
          (request.postData() ?? ""),
      );
      if (url.pathname === "/api/pair-start") {
        if (refuse === "abort") return route.abort();
        if (refuse === "form") return json(route, 200, { code: "1" });
        if (refuse) return json(route, refuse, {});
        assert.deepEqual(JSON.parse(request.postData()), { app: "pakker" });
        return json(route, 200, { code, proof, ref });
      }
      if (url.pathname === "/api/pair-claim") {
        assert.deepEqual(JSON.parse(request.postData()), { ref, proof });
        if (!approve) return json(route, 404, {});
        return ++claims < 2
          ? json(route, 202, {})
          : json(route, 200, { app: "pakker", token });
      }
      return route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "Skjold OS",
      });
    });
    await context.route(service + "/**", (route) => {
      const request = route.request(),
        path = new URL(request.url()).pathname;
      if (request.method() === "OPTIONS") return json(route, 204, {});
      assert.equal(request.headers().authorization, "Bearer " + token);
      seen.push(request.method() + " service " + path);
      if (path === "/studio/me") return json(route, 200, { name: "Nora" });
      if (path === "/api/share/library")
        return json(route, 200, {
          account: "nora",
          revision: 1,
          items: [
            {
              id: "t1",
              carrier: "Posten",
              name: "Testpakke fra Skjold OS",
              stage: 0,
              created: Date.now(),
              date: "Lagret",
              title: "Venter på sporing",
              icon: "package",
            },
          ],
        });
      return json(route, 200, {});
    });
    const p = await context.newPage();
    p.setDefaultTimeout(15000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const button = (name) => p.getByRole("button", { name, exact: true });
    await p.goto("http://localhost:8197/?screen=adaptive");
    await p.getByTestId("welcome").waitFor();
    await p.getByTestId("skjold-launch").waitFor({ state: "detached" });

    // The background reaches every edge. Controls stay inside the safe areas.
    const screen = await p.getByTestId("welcome").boundingBox();
    assert.deepEqual(
      [screen.x, screen.y, screen.width, screen.height],
      [0, 0, 393, 852],
    );
    const slide = await button("Logg inn med Skjold").boundingBox();
    assert.ok(slide.y + slide.height <= 852 - 20, "slide above home indicator");
    assert.ok(slide.x >= 12 && slide.x + slide.width <= 393 - 12);
    assert.equal(await p.locator("iframe, webview").count(), 0);
    assert.equal(await p.locator("input[type=password]").count(), 0);

    await button("Andre måter å komme i gang på").click();
    await p.getByText("Velg innlogging").waitFor();
    await button("Finn eller bytt server").click();
    const address = p.getByLabel("Skjold OS-adresse");
    for (const bad of [
      "",
      "ikke gyldig",
      "sky.example.org/sti",
      "bruker@sky.example.org",
      "sky..example.org",
      "sky.example.org:99999",
    ]) {
      await address.fill(bad);
      await button("Fortsett").click();
      await p.getByRole("alert").waitFor();
    }
    assert.deepEqual(seen, [], "no request for an invalid address");

    // Every fault of the sign-in layer has its own message.
    await address.fill("https://" + host + "/");
    for (const [answer, message] of [
      [400, "Appen har ikke tilgang"],
      [403, "Appen har ikke tilgang"],
      [429, "For mange forsøk"],
      ["form", "Ugyldig svar fra serveren"],
      ["abort", "Kunne ikke koble til"],
    ]) {
      refuse = answer;
      await button("Fortsett").click();
      await button("Fortsett").click();
      await p.getByText(message, { exact: true }).waitFor();
      await button("Prøv igjen").click();
    }
    refuse = 0;

    // Refused while waiting: the app stays signed out and offers a retry.
    approve = false;
    await button("Fortsett").click();
    await p.getByText("Fortsett til Skjold Pakker på " + host + ".").waitFor();
    await button("Fortsett").click();
    await p.getByText("Godkjenn i Skjold OS").waitFor();
    await p.getByText(code).waitFor();
    assert.equal(await p.locator("input[type=password]").count(), 0);
    let [popup] = await Promise.all([
      context.waitForEvent("page"),
      button("Åpne Skjold OS").click(),
    ]);
    assert.equal(popup.url(), os + "/mobil/Pakker#pair-" + ref);
    await popup.close();
    await p.getByText("Innlogging avvist").waitFor();
    await button("Prøv igjen").click();
    await button("Fortsett").click();

    // Cancel while the code is shown. No claim is sent afterwards.
    approve = true;
    await button("Fortsett").click();
    await p.getByText(code).waitFor();
    await button("Avbryt").click();
    await address.waitFor();
    const before = seen.length;
    await p.waitForTimeout(2500);
    assert.equal(seen.length, before, "cancelled pairing stays silent");

    // Approved: waits through 202, then opens the library of that account.
    await button("Fortsett").click();
    await button("Fortsett").click();
    await p.getByText(code).waitFor();
    [popup] = await Promise.all([
      context.waitForEvent("page"),
      button("Åpne Skjold OS").click(),
    ]);
    assert.ok(!popup.url().includes(proof) && !popup.url().includes(token));
    await popup.close();
    await button("Venter på godkjenning …").waitFor();
    await p.getByText("Testpakke fra Skjold OS").first().waitFor();
    assert.ok(seen.includes("GET service /studio/me"));
    // A package from Skjold OS has no tracking events yet. It opens anyway.
    await p.getByText("Testpakke fra Skjold OS").first().click();
    await p.getByText("Sporing", { exact: true }).first().waitFor();
    await button("Tilbake").first().click();

    assert.equal(await p.getByText("Nike").count(), 0, "local demo is hidden");
    const stored = await p.evaluate(() => JSON.stringify(localStorage));
    assert.ok(!stored.includes(token) && !stored.includes(proof));
    assert.equal(
      await p.evaluate(() => localStorage["skjold.server.pakker"]),
      host,
    );

    // The domain is asked for once. A new start with a domain but no account
    // goes to the sign-in choice, not to the domain field.
    const other = await browser.newContext({
      viewport: { width: 393, height: 852 },
    });
    const fresh = await other.newPage();
    await fresh.addInitScript(
      (value) => localStorage.setItem("skjold.server.pakker", value),
      host,
    );
    await fresh.goto("http://localhost:8197/?screen=adaptive");
    await fresh.getByTestId("skjold-launch").waitFor({ state: "detached" });
    await fresh
      .getByRole("button", { name: "Logg inn med Skjold", exact: true })
      .click();
    await fresh
      .getByText("Fortsett til Skjold Pakker på " + host + ".")
      .waitFor();
    await other.close();

    // A web preview keeps no access, so a restart with domain and account
    // opens «Velkommen tilbake» directly. The local profile is intact.
    await p.reload();
    await p.getByTestId("welcome").waitFor();
    await p.getByTestId("skjold-launch").waitFor({ state: "detached" });
    await p.getByText("Velkommen tilbake").waitFor();
    await button("Fortsett med " + host).waitFor();
    await button("Bytt domene").click();
    assert.equal(await address.inputValue(), host);
    await button("Tilbake").click();
    await button("Tilbake").click();
    await button("Andre måter å komme i gang på").click();
    assert.equal(await p.getByLabel(/tema/).count(), 0, "no theme switch");
    await button("Fortsett lokalt").click();
    await p.getByText("Nike").first().waitFor();
    assert.equal(await p.getByText("Testpakke fra Skjold OS").count(), 0);
    assert.deepEqual(errors, []);

    // Demo: one discreet link on the first screen, only where it is offered.
    // It has its own packages, saves nothing and has a clear way out.
    assert.equal(await p.getByText("Prøv demo").count(), 0);
    const kept = await p.evaluate(() => localStorage["parcel.v1"]);
    await p.evaluate(() => localStorage.removeItem("parcel.welcome"));
    await p.goto("http://localhost:8197/?screen=adaptive&demo");
    await p.getByTestId("skjold-launch").waitFor({ state: "detached" });
    await button("Tilbake").click();
    await button("Prøv demo").click();
    await p.getByText("Demo med eksempelpakker").waitFor();
    await p.getByText("Nike").first().waitFor();
    await button("Avslutt demo").click();
    await p.getByTestId("welcome").waitFor();
    assert.equal(await p.getByText("Demo med eksempelpakker").count(), 0);
    assert.equal(await p.evaluate(() => localStorage["parcel.v1"]), kept);
    await button("Tilbake").click();
    await button("Andre måter å komme i gang på").click();
    assert.equal(
      await p.getByText("Prøv demo").count(),
      0,
      "first screen only",
    );

    // Light theme, large text and reduced motion on a small phone.
    const small = await browser.newContext({
      viewport: { width: 320, height: 568 },
      hasTouch: true,
      isMobile: true,
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    const s = await small.newPage();
    await s.goto("http://localhost:8197/?screen=adaptive");
    await s.getByTestId("welcome").waitFor();
    await s.getByTestId("skjold-launch").waitFor({ state: "detached" });
    await s
      .getByRole("button", { name: "Andre måter å komme i gang på" })
      .scrollIntoViewIfNeeded();
    await s
      .getByRole("button", { name: "Andre måter å komme i gang på" })
      .click();
    await s
      .getByRole("button", { name: "Fortsett lokalt", exact: true })
      .click();
    await s.getByText("Nike").first().waitFor();

    // Tablet and desktop width use the two-column layout.
    const wide = await browser.newContext({
      viewport: { width: 1180, height: 820 },
    });
    const w = await wide.newPage();
    await w.goto("http://localhost:8197/?screen=adaptive");
    await w.getByText("Velkommen til").waitFor();
    await w
      .getByRole("button", { name: "Logg inn med Skjold", exact: true })
      .click();
    await w.getByLabel("Skjold OS-adresse").waitFor();
    console.log("entry passed");
  } finally {
    await browser.close();
  }
})();
