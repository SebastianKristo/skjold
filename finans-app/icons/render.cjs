const { chromium } = require("playwright"),
  fs = require("fs");
function svg(mode) {
  const light = mode === "light",
    mono = ["mono", "tinted"].includes(mode),
    adaptive = ["mono", "foreground"].includes(mode);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs>
<linearGradient id="sky" x2=".5" y2="1"><stop stop-color="${light ? "#fdfbf4" : "#24212a"}"/><stop offset="1" stop-color="${light ? "#f1e7de" : "#0e0d13"}"/></linearGradient>
<linearGradient id="leather" x2=".15" y2="1"><stop stop-color="#ffab86"/><stop offset=".28" stop-color="#fa7558"/><stop offset="1" stop-color="#c33731"/></linearGradient>
<linearGradient id="edge" x2="0" y2="1"><stop stop-color="#ffa38a"/><stop offset="1" stop-color="#a83431"/></linearGradient>
</defs>
${adaptive ? "" : `<rect width="1024" height="1024" fill="${mono ? "black" : "url(#sky)"}"/>`}
<g transform="${adaptive ? "translate(82 82) scale(.84)" : ""}">
<path d="M168 442Q168 381 232 359L655 199Q717 179 717 247V591H168Z" fill="${mono ? "white" : "url(#edge)"}"/>
<rect x="233" y="292" width="516" height="245" rx="41" transform="rotate(-13 491 414)" fill="${mono ? "white" : "#f4c260"}"/>
<rect x="262" y="325" width="530" height="240" rx="42" transform="rotate(-6 527 445)" fill="${mono ? "white" : "#61b9ae"}"/>
<rect x="168" y="378" width="681" height="426" rx="87" fill="${mono ? "white" : "url(#leather)"}"/>
<path d="M866 516H699a75 75 0 0 0 0 150H866Z" fill="${mono ? "none" : "#822a29"}"/>
<path d="M849 506H698a75 75 0 0 0 0 150H849q27 0 27-27v-96q0-27-27-27Z" fill="${mono ? "black" : "#45212a"}"/>
<circle cx="704" cy="581" r="29" fill="${mono ? "white" : "#ffce81"}"/></g></svg>`;
}
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
    for (const mode of ["light", "dark", "foreground", "mono", "tinted"]) {
      const source = svg(mode);
      fs.writeFileSync("icons/" + mode + ".svg", source);
      await p.setContent('<body style="margin:0">' + source + "</body>");
      if (mode === "mono")
        await p.evaluate(() => {
          const el = document.querySelector("svg"),
            g = el.querySelector("g");
          const path = g.querySelectorAll("path")[2];
          const mask = document.createElementNS(el.namespaceURI, "mask");
          mask.id = "clip";
          mask.innerHTML =
            '<rect width="1024" height="1024" fill="white"/>' +
            path.outerHTML +
            g.lastElementChild.outerHTML;
          el.querySelector("defs").append(mask);
          g.setAttribute("mask", "url(#clip)");
          path.setAttribute("fill", "white");
        });
      await p.screenshot({
        path: "icons/" + mode + ".png",
        omitBackground: true,
      });
    }
  } finally {
    await b.close();
  }
})();
