const { chromium } = require("playwright");
const assert = require("node:assert/strict");
require("./posten-test.cjs");
const {
  readRows,
  readerScript,
  pageURL,
  trusted,
} = require("./dynamicTracking.ts");
const { applyPosten } = require("./posten.ts");
const cases = [
  [
    "Helthjem",
    "Pakken er levert",
    "22. desember 2026 kl. 12:45",
    "Oslo",
    "Levert",
  ],
  [
    "Porterbuddy",
    "Sjåføren er på vei",
    "22.12.2026 kl. 14:20",
    "Bergen",
    "Ute for levering",
  ],
  [
    "DHL Express",
    "Processed at OSLO",
    "December 22, 2026 13:25",
    "OSLO, NO",
    "Underveis",
  ],
  [
    "UPS",
    "Out for Delivery",
    "12/22/2026 8:20 AM",
    "Trondheim",
    "Ute for levering",
  ],
  [
    "FedEx",
    "Arrived at FedEx location",
    "Tuesday, December 22, 2026 10:45 AM",
    "Oslo",
    "På terminal",
  ],
];
assert.throws(() =>
  pageURL("Porterbuddy", "123456", "https://porterbuddy.com.example.org/foo"),
);
assert.equal(trusted("FedEx", "https://fedex.com@other.com/track"), false);
assert.equal(
  readRows([
    "Estimated delivery 22.12.2026 12:45",
    "Will be delivered 22.12.2026 12:45",
    "Please log in",
    "Access denied",
  ]),
  undefined,
);
assert.equal(readRows(["Not delivered 22.12.2026 12:45"]).delivered, false);
assert.equal(
  readRows(["Underveis 19.12.2026 11:00", "Delivered 22.12.2026 11:00"])
    .heading,
  "Levert",
);
(async () => {
  const browser = await chromium.launch();
  try {
    for (const [carrier, title, time, city, heading] of cases) {
      const url = pageURL(
        carrier,
        "TEST123",
        "https://tracking.porterbuddy.com/test",
      );
      assert.ok(trusted(carrier, url));
      const page = await browser.newPage();
      await page.setContent(
        "<main><h1>Tracking</h1><dl><dt>Avsender</dt><dd>Eksempel AS</dd><dt>Delivery address</dt><dd>Testgata 8B<br>0550 Oslo<br>Norge</dd></dl><div hidden><strong>Recipient</strong><p>Secret</p></div><button>Vis alle hendelser</button><section hidden><ol><li><time>" +
          time +
          "</time><div>" +
          title +
          "</div><p>" +
          city +
          "</p></li><li><time>20. desember 2026 kl. 09:00</time><div>Forhåndsmeldt</div></li></ol></section></main>",
      );
      await page.evaluate(() => {
        document.querySelector("button").onclick = () =>
          (document.querySelector("section").hidden = false);
        window.ReactNativeWebView = {
          postMessage: (value) => {
            window.data = JSON.parse(value);
          },
        };
      });
      await page.addScriptTag({ content: readerScript });
      await page.waitForFunction(() => window.data, null, { timeout: 5500 });
      const { rows, contacts } = await page.evaluate(() => window.data);
      const result = readRows(rows, contacts);
      assert.equal(result.addresses.sender.person, "Eksempel AS");
      assert.equal(result.addresses.delivery.zip, "0550");
      assert.equal(result.addresses.recipient, undefined);
      assert.equal(result?.heading, heading, carrier + JSON.stringify(result));
      assert.ok(result.scans[0].point);
      assert.equal(result.scans.length, 2, carrier + JSON.stringify(result));
      assert.equal(applyPosten({}, result).stage === 3, heading === "Levert");
      console.log(carrier, "OK");
      await page.close();
    }
  } finally {
    await browser.close();
  }
})();
