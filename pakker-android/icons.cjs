const { chromium } = require("playwright");
const fs = require("node:fs");
const paths = require("./assets/mark.json");
const variants = [
  ["icon", "#ffffff", "#455369", "#ed3e33", 0.763],
  ["icon-dark", "#101520", "#d3dbe6", "#ff5949", 0.763],
  ["icon-tinted", "#141414", "#ababab", "#ffffff", 0.763],
  ["adaptive", "transparent", "#455369", "#ed3e33", 0.66],
  ["themed", "transparent", "white", "white", 0.66],
];
function svg(upper, lower, scale) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g transform="translate(50 50) scale(${scale}) translate(-50 -50)"><path d="${paths.upper}" fill="${upper}"/><path d="${paths.lower}" fill="${lower}"/><path d="${paths.dot}" fill="${lower}"/></g></svg>`;
}
fs.writeFileSync("assets/parcel.svg", svg("#455369", "#ed3e33", 1));
(async () => {
  const b = await chromium.launch();
  try {
    const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
    for (const [name, bg, top, bottom, scale] of variants) {
      await p.setContent(
        `<body style="margin:0;background:${bg}">${svg(top, bottom, scale)}`,
      );
      await p.screenshot({
        path: "assets/" + name + ".png",
        omitBackground: bg === "transparent",
      });
    }
    await p.setViewportSize({ width: 810, height: 210 });
    await p.setContent(
      `<body style="margin:0;background:#dfe5ed;display:flex;gap:24px;justify-content:center;align-items:center;font:500 15px -apple-system,Arial;color:#233248">${variants.map(([name, bg, top, bottom, scale], i) => `<div style="text-align:center"><div style="width:128px;height:128px;border-radius:${i > 2 ? 64 : 29}px;background:${i === 3 ? "white" : i === 4 ? "#446084" : bg};margin-bottom:12px">${svg(top, bottom, scale)}</div>${["Lys", "Mørk", "Tonet", "Android", "Material You"][i]}</div>`).join("")}</body>`,
    );
    await p.screenshot({ path: "icons.png" });
  } finally {
    await b.close();
  }
})();
