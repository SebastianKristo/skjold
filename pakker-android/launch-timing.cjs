// Browser-only measurement. A device trace is needed to establish native frame rate.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage({
      viewport: { width: 402, height: 874 },
      colorScheme: "dark",
    });
    await p.addInitScript(() => {
      window.launchFrames = [];
      const observer = new MutationObserver(() => {
        const cover = document.querySelector('[data-testid="skjold-launch"]');
        if (!cover) return;
        observer.disconnect();
        function measure(t) {
          if (!cover.isConnected) {
            window.ended = t;
            return;
          }
          const style = getComputedStyle(cover.firstElementChild);
          window.launchFrames.push([
            t,
            new DOMMatrix(style.transform).a,
            Number(getComputedStyle(cover).opacity),
          ]);
          requestAnimationFrame(measure);
        }
        requestAnimationFrame(measure);
      });
      observer.observe(document, { childList: true, subtree: true });
    });
    await p.goto("http://localhost:8197/?screen=adaptive");
    await p.waitForFunction(() => window.ended, null, { timeout: 9000 });
    const info = await p.evaluate(() => {
      const frames = window.launchFrames;
      const elapsed = window.ended - frames[0][0];
      return {
        elapsed,
        frames: frames.length,
        rate: (1000 * frames.length) / elapsed,
        first: frames[0][1],
        peak: Math.max(...frames.filter((f) => f[2] === 1).map((f) => f[1])),
        last: frames.at(-1)[1],
      };
    });
    console.log(info);
    assert.ok(info.first < 0.82 && info.peak > 1.03 && info.last > 1.05);
  } finally {
    await browser.close();
  }
})();
