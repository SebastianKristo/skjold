// Alle faner i vinduet som kort med bilde av siden. Trykk på et kort for å gå til fanen; denne siden lukkes da.
const $ = (id) => document.getElementById(id);
const meg = await browser.tabs.getCurrent();
let faner = [];
let bilder = new Map();

async function hent() {
  faner = (await browser.tabs.query({ windowId: meg.windowId })).filter((f) => f.id !== meg.id);
  for (const f of faner) {
    if (bilder.has(f.id) || f.discarded || !/^(https?|moz-extension):/.test(f.url || "")) continue;
    try { bilder.set(f.id, await browser.tabs.captureTab(f.id, { format: "jpeg", quality: 70, scale: 0.5 })); } catch { /* ikke mulig for denne */ }
  }
  tegn();
}

async function ga(id) {
  await browser.tabs.update(id, { active: true });
  await browser.tabs.remove(meg.id);
}

function tegn() {
  const q = $("sok").value.trim().toLocaleLowerCase("nb");
  const rot = $("rutenett");
  rot.replaceChildren();
  // Kortene løftes inn første gang, ikke for hvert tastetrykk i søket.
  if (!rot.dataset.tegnet) { rot.dataset.tegnet = "1"; rot.classList.add("inn"); setTimeout(() => rot.classList.remove("inn"), 600); }
  for (const f of faner) {
    if (q && !`${f.title} ${f.url}`.toLocaleLowerCase("nb").includes(q)) continue;
    const kort = document.createElement("div");
    kort.className = "kort";
    kort.tabIndex = 0;
    const hode = document.createElement("div");
    hode.className = "hode";
    const lukk = document.createElement("button");
    lukk.className = "lukk";
    lukk.title = "Lukk fanen";
    lukk.innerHTML = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg>';
    lukk.addEventListener("click", async (e) => { e.stopPropagation(); await browser.tabs.remove(f.id); hent(); });
    const ikon = document.createElement("img");
    ikon.alt = "";
    ikon.src = f.favIconUrl && /^(https?|data):/.test(f.favIconUrl) ? f.favIconUrl : "../felles/merke.svg";
    const tittel = document.createElement("span");
    tittel.textContent = f.title || f.url;
    hode.append(lukk, ikon, tittel);
    const bilde = document.createElement("div");
    bilde.className = "bilde";
    if (bilder.has(f.id)) bilde.style.backgroundImage = `url("${bilder.get(f.id)}")`;
    else { bilde.classList.add("tom"); bilde.textContent = (f.title || "?")[0].toUpperCase(); }
    kort.append(hode, bilde);
    kort.addEventListener("click", () => ga(f.id));
    kort.addEventListener("keydown", (e) => { if (e.key === "Enter") ga(f.id); });
    rot.append(kort);
  }
  const ny = document.createElement("button");
  ny.className = "ny";
  ny.title = "Ny fane";
  ny.innerHTML = '<svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 4v16M4 12h16"/></svg>';
  ny.addEventListener("click", async () => { await browser.tabs.create({ windowId: meg.windowId }); await browser.tabs.remove(meg.id); });
  rot.append(ny);
}
$("sok").addEventListener("input", tegn);
$("sok").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { const forste = document.querySelector(".kort"); if (forste) forste.click(); }
  if (e.key === "Escape") browser.tabs.remove(meg.id);
});
hent();
