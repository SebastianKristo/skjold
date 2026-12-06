// Sidepanelet: fanene i dette vinduet, fanegruppene, faner på andre enheter (synket via Skjold Cloud) og leselisten.
// Titler og adresser settes alltid som tekst.
const $ = (id) => document.getElementById(id);
const FARGER = { blue: "#5AA9FF", cyan: "#4FD1F5", green: "#7FCB6B", yellow: "#F2C94C", orange: "#F2994A", red: "#EB5757", pink: "#F06BAA", purple: "#A78BFA", grey: "#9DA398" };

function rad({ ikon, bilde, tekst, antall, klasse = "", tittel, klikk }) {
  const li = document.createElement("li");
  const b = document.createElement("button");
  b.type = "button";
  b.className = "rad " + klasse;
  if (tittel) b.title = tittel;
  const i = document.createElement("span");
  i.className = "ikon";
  if (bilde) { const img = document.createElement("img"); img.src = bilde; img.alt = ""; i.append(img); }
  else if (ikon) i.append(ikon);
  const t = document.createElement("span");
  t.className = "tekst";
  t.textContent = tekst;
  b.append(i, t);
  if (antall !== undefined) { const a = document.createElement("span"); a.className = "antall"; a.textContent = String(antall); b.append(a); }
  b.addEventListener("click", klikk);
  li.append(b);
  return li;
}
const svg = (kode) => { const s = document.createElement("span"); s.innerHTML = kode; return s.firstChild; };
const GLOBUS = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z"/></svg>';
const PERSON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="#5AA9FF"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5z"/></svg>';
const SKJERM = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#5AA9FF" stroke-width="1.8"><rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M10.5 18h3"/></svg>';
const prikk = (farge) => { const s = document.createElement("span"); s.className = "prikk"; s.style.background = FARGER[farge] || FARGER.grey; return s; };

let vinduId = null;
async function tegnVindu() {
  const w = await browser.windows.getCurrent();
  vinduId = w.id;
  const faner = await browser.tabs.query({ windowId: w.id });
  const navn = "Dette vinduet";
  const ul = $("vindu");
  ul.replaceChildren(rad({ ikon: svg(PERSON), tekst: `${navn} – ${faner.length} ${faner.length === 1 ? "fane" : "faner"}`, klasse: "hoved valgt", klikk: () => {} }));
  for (const f of faner) {
    ul.append(rad({
      bilde: f.favIconUrl && /^(https?|data):/.test(f.favIconUrl) ? f.favIconUrl : "../felles/merke.svg",
      tekst: f.title || f.url, tittel: f.url, klasse: "fane" + (f.active ? " valgt" : ""),
      klikk: () => browser.tabs.update(f.id, { active: true }),
    }));
  }
  if (browser.tabGroups && browser.tabGroups.query) {
    let grupper = [];
    try { grupper = await browser.tabGroups.query({ windowId: w.id }); } catch { /* ikke støttet */ }
    $("grupperTittel").hidden = !grupper.length;
    $("grupper").replaceChildren(...grupper.map((g) => {
      const antall = faner.filter((f) => f.groupId === g.id).length;
      return rad({ ikon: prikk(g.color), tekst: g.title || "Uten navn", antall, klikk: async () => {
        const forste = faner.find((f) => f.groupId === g.id);
        try { await browser.tabGroups.update(g.id, { collapsed: false }); } catch { /* ok */ }
        if (forste) browser.tabs.update(forste.id, { active: true });
      } });
    }));
  }
}

async function tegnEnheter() {
  const { andreFaner } = await browser.storage.local.get("andreFaner");
  const med = (andreFaner || []).filter((e) => e.faner && e.faner.length);
  $("enheterTittel").hidden = !med.length;
  const ul = $("enheter");
  ul.replaceChildren();
  for (const e of med) {
    ul.append(rad({ ikon: svg(SKJERM), tekst: e.navn, antall: e.faner.length, klikk: () => {
      const apen = ul.querySelector(`[data-enhet="${CSS.escape(e.navn)}"]`);
      if (apen) { apen.remove(); return; }
      const under = document.createElement("ul");
      under.className = "liste under";
      under.dataset.enhet = e.navn;
      for (const f of e.faner) {
        if (!/^https?:\/\//i.test(f.url)) continue;
        under.append(rad({ ikon: svg(GLOBUS), tekst: f.tittel || f.url, tittel: f.url, klikk: () => browser.tabs.create({ url: f.url }) }));
      }
      ul.querySelectorAll("li")[med.indexOf(e)].after(under);
    } }));
  }
}

async function leseliste() { return (await browser.storage.local.get("leseliste")).leseliste || []; }
async function tegnLeseliste() {
  const l = await leseliste();
  $("leselisteAntall").textContent = l.length ? String(l.length) : "";
  $("leseliste").replaceChildren(...l.map((x) => rad({ ikon: svg(GLOBUS), tekst: x.tittel || x.url, tittel: x.url, klikk: async () => {
    await browser.tabs.create({ url: x.url });
    await browser.storage.local.set({ leseliste: (await leseliste()).filter((y) => y.url !== x.url) });
  } })));
}
$("leselisteKnapp").addEventListener("click", () => { $("leseliste").hidden = !$("leseliste").hidden; });
$("leggTil").addEventListener("click", async () => {
  const [f] = await browser.tabs.query({ active: true, windowId: vinduId });
  if (!f || !/^https?:/.test(f.url)) return;
  const l = (await leseliste()).filter((x) => x.url !== f.url);
  await browser.storage.local.set({ leseliste: [{ url: f.url, tittel: f.title, t: Date.now() }, ...l].slice(0, 200) });
  $("leseliste").hidden = false;
});
// Bokmerker og historikk vises rett under knappen (trykk igjen for å lukke).
function vekslUnder(knapp, lag) {
  const li = knapp.closest("li");
  const neste = li.nextElementSibling;
  if (neste && neste.classList.contains("under")) { neste.remove(); return; }
  const ul = document.createElement("ul");
  ul.className = "liste under";
  li.after(ul);
  lag(ul);
}
const MAPPE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#5AA9FF" stroke-width="1.8" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
function bokmerkeRader(ul, noder) {
  for (const n of noder) {
    if (n.type === "separator") continue;
    if (n.url) {
      if (!/^https?:/.test(n.url)) continue;
      ul.append(rad({ ikon: svg(GLOBUS), tekst: n.title || n.url, tittel: n.url, klikk: () => browser.tabs.update({ url: n.url }) }));
    } else {
      const li = rad({ ikon: svg(MAPPE), tekst: n.title || "Mappe", antall: (n.children || []).length, klikk: (e) => vekslUnder(e.currentTarget, (u) => bokmerkeRader(u, n.children || [])) });
      ul.append(li);
    }
  }
}
$("bokmerker").addEventListener("click", (e) => vekslUnder(e.currentTarget, async (ul) => {
  const [rot] = await browser.bookmarks.getTree();
  bokmerkeRader(ul, (rot.children || []).filter((n) => (n.children || []).length));
}));
$("historikk").addEventListener("click", (e) => vekslUnder(e.currentTarget, async (ul) => {
  const h = await browser.history.search({ text: "", maxResults: 30, startTime: Date.now() - 7 * 864e5 });
  for (const x of h) {
    if (!/^https?:/.test(x.url)) continue;
    ul.append(rad({ ikon: svg(GLOBUS), tekst: x.title || x.url, tittel: x.url, klikk: () => browser.tabs.update({ url: x.url }) }));
  }
}));
$("oversikt").addEventListener("click", () => browser.tabs.create({ url: browser.runtime.getURL("faner/oversikt.html") }));
$("nyGruppe").addEventListener("click", async () => {
  if (!browser.tabs.group) return;
  const faner = await browser.tabs.query({ windowId: vinduId, pinned: false });
  const uten = faner.filter((f) => f.groupId === undefined || f.groupId === -1);
  if (uten.length) await browser.tabs.group({ tabIds: uten.map((f) => f.id) });
});

let vent = null;
const senere = () => { clearTimeout(vent); vent = setTimeout(tegnVindu, 80); };
for (const h of ["onCreated", "onRemoved", "onUpdated", "onActivated", "onMoved", "onAttached", "onDetached"]) browser.tabs[h].addListener(senere);
if (browser.tabGroups) for (const h of ["onCreated", "onRemoved", "onUpdated"]) browser.tabGroups[h]?.addListener(senere);
browser.storage.onChanged.addListener((e) => { if (e.andreFaner) tegnEnheter(); if (e.leseliste) tegnLeseliste(); });
tegnVindu(); tegnEnheter(); tegnLeseliste();
