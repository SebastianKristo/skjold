import { comparisonSvg, postcodes } from "./shared.js";
import { kg, report, reportFilter, resetReport } from "./reports.js";
import { art, view, draw, names, bindMotion, updateStudio } from "./views.js";
document.body.classList.add("v-" + view);
import {
  carrierHints,
  shapes,
  icons,
  trackingURL,
  allNames,
} from "./shared.js";
import { city } from "./map.js";
const $ = (q) => document.querySelector(q),
  esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
function icon(n, size = 20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[
    n
  ]
    .map(
      ([t, a]) =>
        "<" +
        t +
        " " +
        Object.entries(a)
          .filter(([k]) => k !== "key")
          .map(([k, v]) => k + '="' + v + '"')
          .join(" ") +
        "/>",
    )
    .join("")}</svg>`;
}
const btn = (action, ico, label, cls = "round") =>
  `<button class="${cls}" data-do="${action}" aria-label="${label}" title="${label}">${icon(ico)}</button>`;
const seed = [
  [
    "Nike",
    "UPS",
    "1Z84F32W0394826105",
    "truck",
    "Kommer i dag",
    "14:00 – 17:00",
    2,
  ],
  ["Apple", "FedEx", "778912340567", "plane", "I morgen", "I morgen", 1],
  [
    "Amazon",
    "PostNord",
    "00354078364001220387",
    "warehouse",
    "På terminal",
    "24. des.",
    1,
  ],
  ["adidas", "DHL Express", "3802103592", "stamp", "I tollen", "26. des.", 1],
  ["Zara", "Posten", "LL123455009NO", "house", "Levert hjem", "I går", 3],
  [
    "IKEA",
    "Bring",
    "70712345678912342",
    "store",
    "Hentet i butikk",
    "19. des.",
    3,
  ],
  [
    "Nike",
    "Posten",
    "LL123452227NO",
    "house",
    "Levert hjem",
    "10. des.",
    3,
    true,
  ],
].map(([name, carrier, id, icon, title, date, stage, archive]) => ({
  name,
  carrier,
  id,
  icon,
  title,
  date,
  stage,
  archive,
  demo: true,
}));
const today = new Date();
const sampleWeights = [1.4, 0.7, 4.2, 1.3, 0.5, 18, 1.5];
seed.forEach((a, i) =>
  Object.assign(a, {
    weight: sampleWeights[i],
    cm: [
      [35, 23, 14],
      [26, 20, 9],
      [41, 32, 22],
      [38, 25, 12],
      [26, 20, 9],
      [87, 42, 47],
      [36, 22, 12],
    ][i],
    sent: false,
    created: new Date(
      today.getFullYear(),
      today.getMonth(),
      Math.max(1, today.getDate() - [1, 1, 2, 2, 3, 6, 15][i]),
    ).getTime(),
  }),
);
[
  ["IKEA", "Bring", 24, true],
  ["Apple", "DHL Express", 3, false],
  ["Amazon", "PostNord", 12, true],
  ["Nike", "UPS", 2, false],
  ["IKEA", "Posten", 17, true],
  ["adidas", "PostNord", 8, false],
  ["Zara", "Bring", 14, true],
].forEach(([name, carrier, weight, sent], i) => {
  const created = new Date(
    today.getFullYear(),
    today.getMonth() - 1 - (i % 5),
    4 + i * 2,
  );
  seed.push({
    name,
    carrier,
    id: "DEMO-2026-00" + i,
    icon: "house",
    title: "Levert hjem",
    date: new Date(+created + 2 * 86400000).toLocaleDateString("nb-NO", {
      day: "numeric",
      month: "short",
    }),
    stage: 3,
    archive: true,
    demo: true,
    weight,
    cm: weight > 10 ? [88, 55, 41] : [38, 24, 18],
    sent,
    created: +created,
  });
});
const states = {
  "package-check": "Levert",
  truck: "Ute for levering",
  plane: "På vei med fly",
  warehouse: "På pakkesentral",
  stamp: "Til tollbehandling",
  house: "Levert ved døren",
  store: "Hentet i butikk",
  package: "Nummer lagret",
};
const cloudLibrary = JSON.parse(document.getElementById("cloud-library")?.textContent || "null");
let writes = Promise.resolve(), pendingWrites = 0, writeFailed = false;
function saveLibrary(items) {
  const snapshot = JSON.stringify(items.filter(item => !item.demo));
  pendingWrites++;
  writes = writes.then(async () => {
    if (writeFailed) return;
    const response = await fetch("/api/share/save", {
      method: "POST", headers: {"Content-Type":"application/json"},
      body: JSON.stringify({items:JSON.parse(snapshot),revision:cloudLibrary.revision,account:cloudLibrary.account}),
      redirect: "error", signal: AbortSignal.timeout(15000)
    });
    const result = await response.json();
    if (!response.ok || !Number.isInteger(result.revision)) throw Error();
    cloudLibrary.revision = result.revision;
    if (pendingWrites === 1) toast("Lagret i Skjold Cloud");
  }).catch(() => {
    writeFailed = true;
    const error = document.createElement("p");
    error.setAttribute("role","alert");
    error.textContent = "Endringer er ikke lagret. Kontroller tilkoblingen og kopier endringene før du laster inn på nytt.";
    document.querySelector("main").prepend(error);
  }).finally(() => {pendingWrites--});
}
if (cloudLibrary) window.addEventListener("beforeunload", e => {
  if (pendingWrites || writeFailed) {e.preventDefault();e.returnValue = true;}
});
const load = (k, d) => {
  if (cloudLibrary && k === "web1") return cloudLibrary.items;
  if (cloudLibrary && ["readEvents","read","examples"].includes(k)) return d;
  try {
    return JSON.parse(localStorage.getItem("skjold." + k)) ?? d;
  } catch {
    return d;
  }
};
function save(k, d) {
  if (cloudLibrary && k === "web1") return saveLibrary(d);
  if (cloudLibrary && ["readEvents","read","examples"].includes(k)) return;
  try {
    localStorage.setItem("skjold." + k, JSON.stringify(d));
  } catch {
    toast("Lagring er ikke tilgjengelig");
  }
}
const sections = ["", "kart", "arkiv", "innsikt"];
const sectionIndex = () =>
  Math.max(0, sections.indexOf(location.hash.slice(1)));
let parcels = load("web1", seed),
  mode = load(
    "mode." + view,
    view === "pulse" || view === "atlas"
      ? "dark"
      : view === "studio"
        ? "light"
        : load("mode", "system"),
  ),
  tab = sectionIndex(),
  filter = 0,
  sort = 0,
  selected = parcels[0]?.id,
  at,
  zoom = 1;
let list = [],
  p,
  timer,
  drag,
  examples = load("examples", !cloudLibrary);
for (const sample of seed) {
  const saved = parcels.find((a) => a.demo && a.id === sample.id);
  if (saved) Object.assign(saved, { ...sample, ...saved });
  else if (
    !parcels.some((a) => a.id === sample.id) &&
    (cloudLibrary || sample.id.startsWith("DEMO-"))
  )
    parcels.push(sample);
}
for (const item of parcels) item.sent ??= false;
const dialog = $("dialog"),
  q = $("input"),
  desk = $("#desk");
function toast(t) {
  clearTimeout(timer);
  $("#toast").textContent = t;
  $("#toast").classList.add("show");
  timer = setTimeout(() => $("#toast").classList.remove("show"), 2700);
}
const dark = matchMedia("(prefers-color-scheme:dark)");
function theme() {
  document.body.classList.toggle(
    "night",
    mode === "system" ? dark.matches : mode === "dark",
  );
  $("#theme").innerHTML = icon(
    document.body.classList.contains("night") ? "sun" : "moon",
  );
  save("mode." + view, mode);
}
dark.onchange = theme;
theme();
$("#glass").innerHTML = icon("search");
$("#add").insertAdjacentHTML("afterbegin", icon("plus"));
$("#theme").onclick = () => {
  mode = document.body.classList.contains("night") ? "light" : "dark";
  theme();
};
function logo(a) {
  const art = {
    Nike: '<svg width="72%" viewBox="0 0 24 24"><path d="M24 7.8 6.45 15.37C4.58 16.17 2.12 17 .72 15.4c-1.56-1.75-.44-4.59 1.68-6.95-1.06 3.21.47 4.75 3.94 3.85Z"/></svg>',
    Apple:
      '<svg width="55%" viewBox="0 0 24 24" fill="white"><path d="M17 0c.1 2.6-2 5.3-4.8 5.2C12 2.9 14.3.3 17 0M21.7 17.6c-.5 1.5-2.9 6.3-5.2 6.3-1.4 0-2.3-.9-4.2-.9-1.8 0-3 1-4.3.9-3.1-.2-6.1-7-6.1-11.2 0-4.1 2.6-7 6.1-7 1.7 0 3.3 1.1 4.3 1.1 1 0 3-1.3 5-1.2 1.9.1 3.5.9 4.6 2.5-4 2.3-3.9 7.2-.2 9.5"/></svg>',
    Amazon:
      '<b>a</b><svg width="56%" viewBox="0 0 31 9"><path d="M0 0Q14 8 27 2Q15 14 0 0M24 1Q29 -1 30 1Q30 5 27 7L28 2Z"/></svg>',
    adidas:
      '<svg width="64%" viewBox="0 0 32 24"><path fill="white" d="M0 16l5-3 5 9H3zM8 10l5-3 9 15h-7zM16 4l5-3 11 21h-7z"/></svg>',
    Zara: "ZARA",
    IKEA: "IKEA",
  };
  return `<span class="logo ${a.demo ? a.name : ""}">${a.demo ? art[a.name] : Object.hasOwn(icons, a.carrier) ? '<img width="72%" src="' + icons[a.carrier] + '">' : icon("package")}</span>`;
}
const visible = () => parcels.filter((a) => examples || !a.demo);
const active = () => visible().filter((a) => !a.archive);
const match = (a) =>
  [a.name, a.carrier, a.id, states[a.icon]]
    .join(" ")
    .toLowerCase()
    .includes(q.value.trim().toLowerCase());
function row(a) {
  return `<button class="row ${tab && a === p ? "selected" : ""}" data-do="select" data-id="${esc(a.id)}">${logo(a)}<span class="identity"><strong>${esc(a.name)}</strong><small>${esc(a.carrier)}</small></span><span class="status ${a.icon}">${icon(a.icon, 16)}${states[a.icon]}</span><b class="date">${a.date}</b>${icon("chevron-right", 18)}</button>`;
}
function hero() {
  const idx = list.indexOf(p),
    cell = ["plane", "stamp", "warehouse", "house", "store", "package"].indexOf(
      p.icon === "package-check" ? "package" : p.icon,
    );
  const steps = [
    p.demo ? "Registrert" : "Lagret",
    "Underveis",
    "Ute for levering",
    "Levert",
  ];
  return `<article class="hero">
 <svg class="skytrack" viewBox="0 0 300 100" fill="none"><path d="M44 56 Q88 7 144 36 T278 59" stroke="#ffffff85" stroke-width="2" stroke-linecap="round" stroke-dasharray="5 9"/><path fill="#d0ff3a" fill-rule="evenodd" d="M41 59Q27 45 27 36A14 14 0 1 1 55 36Q55 45 41 59M36 36A5 5 0 1 0 46 36A5 5 0 1 0 36 36"/></svg>
 <div class="herotop">${logo(p)}<span class="identity"><strong>${esc(p.name)}</strong><small>${esc(p.carrier)}</small></span>
 ${list.length > 1 ? `<div class="pager">${btn("prev", "chevron-left", "Forrige pakke")}<b>${idx + 1} / ${list.length}</b>${btn("next", "chevron-right", "Neste pakke")}</div>` : ""}</div>
 <button class="art" data-do="details" aria-label="Åpne pakkedetaljer">${cell < 0 ? '<img draggable="false" src="truck.png" alt="">' : `<span style="background-position:${(cell % 3) * 50}% ${cell > 2 ? 100 : 0}%"></span>`}</button>
 <div class="summary"><h2>${p.title}</h2><div>${icon(p.icon === "truck" ? "clock-3" : p.icon, 21)} ${p.icon === "truck" ? "Kl. " + p.date : states[p.icon]}</div></div>
 <div class="steps" style="--fraction:${(p.stage / 3) * 100}%">${steps.map((s, i) => `<span class="${i < p.stage ? "past" : i === p.stage ? "now" : ""}"><i>${icon(i < p.stage ? "check" : i === p.stage ? p.icon : ["package", "warehouse", "truck", "house"][i], i === p.stage ? 21 : 15)}</i><b>${i === p.stage && p.stage === 1 ? states[p.icon] : s}</b></span>`).join("")}</div>
 </article>`;
}
function history(a) {
  if (!a.demo)
    return [
      [
        a.stage === 3 ? "Merket som levert" : "Sporingsnummer lagret",
        a.carrier,
        "Lokalt",
      ],
    ];
  const end = a.stage === 3 ? a.date : "I dag";
  const h = [
    ["Sendingen er registrert", "Lillestrøm", "16:02"],
    ["På vei til terminalen", "Lørenskog", "21:36"],
    ["Ute for levering", "Alnabru, Oslo", "09:42"],
    [states[a.icon], "Oslo", "14:17"],
  ];
  const hours = {
    plane: ["07:15", "10:35"],
    stamp: ["11:50", "16:34"],
    warehouse: ["13:10", "17:04"],
    house: ["08:20", "11:12", "13:00", "14:17"],
    store: ["07:20", "10:41", "15:12", "18:40"],
  };
  if (view !== "original" && hours[a.icon])
    hours[a.icon].forEach((t, i) => (h[i][2] = t));
  h[a.stage][0] = states[a.icon];
  return h
    .slice(0, a.stage + 1)
    .map(([s, l, t], i) => [
      s,
      l,
      (i === a.stage ? end : a.stage === 3 ? "Tidligere" : "I går") + " · " + t,
    ]);
}
function timeline() {
  return `<div class="events">${history(p)
    .map(
      ([s, l, t], i) =>
        `<button class="event ${at === i ? "chosen" : ""}" data-do="event" data-i="${i}"><i>${icon(i === p.stage ? p.icon : i === 0 ? "package" : "warehouse", 19)}</i><span><strong>${s}</strong><small>${esc(l)}</small></span><time>${t}</time></button>`,
    )
    .reverse()
    .join("")}</div>`;
}
function map(full) {
  return p.demo
    ? `<div class="map">${city(p, at, icon, zoom)}<div class="mapactions">${full ? btn("plus", "plus", "Zoom inn") + btn("minus", "minus", "Zoom ut") + btn("center", "locate-fixed", "Vis hele ruten") : btn("expand", "expand", "Utvid kart")}</div><small>Demokart</small></div>`
    : `<div class="empty">${icon("map-pin", 32)}Ingen registrerte steder ennå</div>`;
}
function panel() {
  return `<aside><div class="head"><h2>${tab ? esc(p.name) : "Sporing"}</h2>${btn("share", "share-2", "Del pakke")}${btn("details", "ellipsis", "Flere valg")}</div>${tab === 1 ? "" : map(false)}<div class="code"><span><small>Sporingsnummer</small><strong>${esc(p.id)}</strong></span>${btn("copy", "copy", "Kopier sporingsnummer")}</div><div class="line"></div><h3>Sporingshistorikk</h3>${timeline()}<button class="more" data-do="details">Vis pakkedetaljer ${icon("arrow-up-right", 18)}</button></aside>`;
}
desk.onchange = (e) => {
  if (e.target.dataset.report) {
    const key = e.target.dataset.report;
    reportFilter(key, e.target.value);
    render();
    desk
      .querySelector('[data-report="' + key + '"]')
      ?.focus({ preventScroll: true });
  }
};
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let playback,
  starred = false;
$("#design").innerHTML =
  icon("layers", 17) + names[view] + icon("chevron-down", 15);
$("#design").onclick = () =>
  modal(
    "Velg design",
    Object.entries(names)
      .map(
        ([k, n], i) =>
          `<a class="choice" href="?design=${k}"><i>${icon(["layout-grid", "map", "package", "activity"][i])}</i><span><strong>${n}</strong><small>${["Original oversikt", "Kart og ruteavspilling", "Bilder og pakkekort", "Aktivitet og analyse"][i]}</small></span>${icon(view === k ? "check" : "arrow-up-right")}</a>`,
      )
      .join(""),
  );
$(".brand").href = "?design=" + view;
let showRoute = false;
window.onhashchange = () => {
  if (tab !== sectionIndex())
    document.querySelector('nav [data-i="' + sectionIndex() + '"]')?.click();
};
let previousTab = 0;
function render() {
  if (tab !== previousTab) {
    const direction = [0, 1, 3, 2][tab] > [0, 1, 3, 2][previousTab] ? 1 : -1;
    previousTab = tab;
    window.scrollTo({ top: 0, behavior: "instant" });
    if (!reduced.matches) {
      desk.getAnimations().forEach((a) => a.cancel());
      desk.animate(
        [
          { opacity: 0, transform: "translate(" + direction * 20 + "px,6px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 360, easing: "cubic-bezier(.16,.85,.3,1)" },
      );
      $("h1").animate(
        [
          { opacity: 0, translate: "0 6px" },
          { opacity: 1, translate: "0 0" },
        ],
        { duration: 260 },
      );
    }
  }

  if (tab !== sectionIndex())
    window.history.replaceState(
      null,
      "",
      location.pathname + location.search + (tab ? "#" + sections[tab] : ""),
    );
  clearInterval(playback);
  document.body.classList.toggle("front", !tab);

  $("nav").innerHTML = ["Oversikt", "Kart", "Innsikt", "Arkiv"]
    .map((v, k) => {
      const i = [0, 1, 3, 2][k];
      return `<button class="${tab === i ? "on" : ""}" data-i="${i}" data-do="nav">${icon(["layout-grid", "map", "archive", "chart-no-axes-column"][i], 18)}${v}</button>`;
    })
    .join("");
  bell();
  $("h1").textContent = ["Mine pakker", "Kartoversikt", "Arkiv", "Innsikt"][
    tab
  ];
  $(".search").hidden = tab === 3;
  $("#scope").textContent = examples
    ? "Demodata og egne pakker"
    : "Egne pakker";
  if (tab === 3 || tab === 2) {
    const result = report({
      rows: visible().filter((a) => tab === 3 || (a.archive && match(a))),
      archive: tab === 2,
      esc,
      icon,
      logo,
      states,
      examples,
    });
    list = result.data;
    p = list.find((a) => a.id === selected) || list[0];
    desk.innerHTML = result.html;
    return;
  }
  list = visible().filter(
    (a) =>
      !!a.archive === (tab === 2) &&
      match(a) &&
      (!starred || tab || a.star) &&
      (!filter || (filter === 1 ? a.stage !== 3 : a.stage === 3)),
  );
  if (sort === 1) list.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === 2) list.sort((a, b) => a.carrier.localeCompare(b.carrier));
  const old = p;
  p = list.find((a) => a.id === selected) || list[0];
  if (!p?.demo) at = 0;
  else if (p !== old || at == null) {
    at = p?.stage;
    zoom = 1;
  }
  const filters =
    tab === 0
      ? `<div class="filters">${["Alle", "Aktive", "Leverte"].map((s, i) => `<button class="${filter === i ? "on" : ""}" data-do="filter" data-i="${i}">${s} <small>${active().filter((a) => !i || (i === 1 ? a.stage !== 3 : a.stage === 3)).length}</small></button>`).join("")}</div>`
      : "";
  if (view !== "original" && !tab) {
    $("h1").textContent = {
      atlas: "Sporingskart",
      studio: "Mine pakker",
      pulse: "Pakkeoversikt",
    }[view];
    const rail = $(".railist")?.scrollTop || 0;
    const markup = draw({
      showRoute,
      p,
      list,
      active: active(),
      icon,
      btn,
      esc,
      filters,
      history,
      states,
      at,
      logo,
      map,
      timeline,
      starred,
      sort,
    });
    if (view === "studio") updateStudio(desk, markup, reduced.matches);
    else desk.innerHTML = markup;
    if ($(".railist")) $(".railist").scrollTop = rail;
    bindMotion(desk, reduced.matches);
    return;
  }
  const other = list.filter((a) => a !== p || tab > 0);
  const rows = `<section class="list"><div class="head">${filters || "<h2>" + (tab === 1 ? "Pakker" : "Arkiverte pakker") + "</h2>"}<button data-do="sort" class="sort">${icon("arrow-down-up", 17)}${["Sorter", "Navn", "Transportør"][sort]}</button></div>${other.map(row).join("") || '<div class="empty">' + (p ? "Ingen andre pakker" : "Ingen pakker å vise") + "</div>"}</section>`;
  desk.innerHTML = `<div class="column">${p && tab !== 2 ? (tab === 1 ? '<section class="big">' + map(true) + "</section>" : hero()) : ""}${rows}</div>${p ? panel() : ""}`;
}
function modal(title, body, wide = false) {
  dialog.setAttribute("aria-label", title);
  dialog.className = wide ? "wide" : "";
  dialog.innerHTML =
    `<div class="head"><h2>${esc(title)}</h2>${btn("close", "x", "Lukk")}</div>` +
    body;
  if (!dialog.open) dialog.showModal();
}
const parties = {
  sender: "Avsender",
  recipient: "Mottaker",
  delivery: "Leveringsadresse",
};
const addressFields = {
  person: "Navn",
  street: "Gateadresse",
  zip: "Postnummer",
  town: "Poststed / by",
  country: "Land",
};
function addressForm(a) {
  return `<details class="contacts" ${a ? "open" : ""}><summary>Avsender, mottaker og leveringsadresse</summary>
${Object.entries(parties)
  .map(
    ([key, label]) =>
      `${key === "delivery" ? `<label class="delivered"><input type="checkbox" name="different" ${a?.delivery ? "checked" : ""}>Annen leveringsadresse</label>` : ""}<fieldset data-party="${key}"><legend>${label}</legend><div class="fields">${Object.entries(
        addressFields,
      )
        .map(
          ([field, name]) =>
            `<label class="${field}">${name}<input name="${key}-${field}" maxlength="${field === "zip" ? 14 : 100}" value="${esc(a?.[key]?.[field] || "")}" placeholder="${field === "country" ? "Norge" : ""}" autocomplete="off"></label>`,
        )
        .join("")}</div></fieldset>`,
  )
  .join("")}
<small>Hvis leveringsadressen er den samme som mottakerens, holder det å fylle ut mottaker.</small></details>`;
}
function readAddresses(f) {
  const result = {};
  for (const key of Object.keys(parties)) {
    const fields = Object.fromEntries(
      Object.keys(addressFields).map((k) => [k, f.get(key + "-" + k).trim()]),
    );
    if (
      (key === "delivery" && !f.has("different")) ||
      !Object.values(fields).some(Boolean)
    ) {
      result[key] = null;
      continue;
    }
    fields.country ||= "Norge";
    result[key] = fields;
  }
  return result;
}
function parcelAddresses(a) {
  if (!a.demo) return a;
  return {
    sender: {
      person: a.sent ? "Sebastian" : a.name,
      street: "Eksempelveien 12",
      zip: "2000",
      town: "Lillestrøm",
      country: "Norge",
    },
    recipient: {
      person: a.sent ? a.name : "Sebastian",
      street: "Eksempelgata 8B",
      zip: "0550",
      town: "Oslo",
      country: "Norge",
    },
    delivery:
      a.icon === "store"
        ? {
            person: "Hentested · Sentrum",
            street: "Demogata 4",
            zip: "0150",
            town: "Oslo",
            country: "Norge",
          }
        : null,
  };
}
function locationText(place) {
  return [
    place?.street,
    [place?.zip, place?.town].filter(Boolean).join(" "),
    place?.country,
  ].filter(Boolean);
}
function addressPanel(a) {
  const { sender, recipient, delivery } = parcelAddresses(a),
    dest = delivery || recipient;
  const address = locationText(dest);
  const person = (key, contact) =>
    `<div class="contact"><small>${parties[key]}</small><b>${esc(contact?.person || "Ikke oppgitt")}</b><address>${locationText(contact).map(esc).join("<br>")}</address></div>`;
  return `<div class="addressPanel"><div class="destination">${icon(a.icon === "store" ? "store" : "map-pin", 21)}<div><small>Leveringsadresse${a.demo ? " · Eksempel" : ""}</small>
 ${delivery?.person ? `<b>${esc(delivery.person)}</b>` : ""}<address>${address.length ? address.map(esc).join("<br>") : "Ikke oppgitt"}</address></div>
 ${!a.demo && (dest?.street || dest?.town || dest?.zip) ? `<a href="https://maps.apple.com/?q=${encodeURIComponent(address.join(", "))}" target="_blank" rel="noreferrer" aria-label="Åpne leveringsadressen i Apple Kart" title="Åpne i Apple Kart">${icon("arrow-up-right")}</a>` : ""}</div>
 <div class="contactsGrid">${person("sender", sender)}${person("recipient", recipient)}</div></div>`;
}
function postalPoint(a) {
  const dest = a.delivery || a.recipient;
  if (
    !dest ||
    !/^(norge|norway|no)$/i.test(dest.country) ||
    !Object.hasOwn(postcodes, dest.zip)
  )
    return;
  const point = postcodes[dest.zip];
  if (!dest.town || dest.town.toLowerCase() === point[0].toLowerCase())
    return point;
}
function parcelMap(a) {
  if (!a.demo) {
    const point = postalPoint(a);
    return `<div class="postalMap">${icon("map", 30)}<b>${point ? "Leveringsområde · " + esc(point[0]) : "Ingen kartposisjon ennå"}</b>
 ${point ? `<small>Kartet viser poststedet, ikke pakkens posisjon. Når du åpner kartet, sendes områdets koordinater til OpenStreetMap.</small><button data-do="postalMap">Vis kart ${icon("map-pin", 16)}</button>` : '<small>Oppgi et norsk postnummer og tilhørende poststed for å vise leveringsområdet.</small><button data-do="edit">Rediger adresser</button>'}</div>`;
  }
  return `<div class="map parcelMap">${city(a, a.stage, icon)}<div class="mapactions">${btn("detailExpand", "expand", "Utvid kart")}${btn("detailPlus", "plus", "Zoom inn")}${btn("detailMinus", "minus", "Zoom ut")}</div><small>Demokart</small></div>`;
}
function form(a) {
  modal(
    a ? "Rediger pakke" : "Legg til pakke",
    `<form><label>Sporingsnummer<input name="id" required maxlength="64" pattern="[A-Za-z0-9\\x2d]{5,40}" placeholder="Skriv inn sporingsnummer" value="${esc(a?.id || "")}" ${a ? "readonly" : ""}></label><label>Transportør<input name="carrier" required list="carriers" placeholder="Velg eller søk" value="${esc(a?.carrier || "")}"><datalist id="carriers">${allNames.map((n) => '<option value="' + esc(n) + '"></option>').join("")}</datalist></label><div class="hints" hidden aria-live="polite"></div><label>Pakkenavn (valgfritt)<input name="name" maxlength="40" placeholder="F.eks. nye sko" value="${esc(a?.name || "")}"></label><div class="fields"><label>Retning<select name="flow"><option value="in">Til meg</option><option value="out" ${a?.sent ? "selected" : ""}>Fra meg</option></select></label><label>Vekt i kg<input name="weight" inputmode="decimal" placeholder="Valgfritt" pattern="[0-9]{1,6}([.,][0-9]{1,3})?" value="${a?.weight ?? ""}"></label></div><label>Mål i cm (valgfritt)<span class="sizes">${["Lengde", "Bredde", "Høyde"].map((v, i) => `<input name="cm" inputmode="decimal" aria-label="${v}" placeholder="${v}" pattern="[0-9]{1,4}([.,][0-9]{1,2})?" value="${a?.cm?.[i] ?? ""}">`).join("")}</span></label>${addressForm(a)}<label class="delivered"><input type="checkbox" name="delivered" ${a?.stage === 3 ? "checked" : ""}>Pakken er levert</label><small>Lagres i denne nettleseren. Du kan åpne sporingen hos transportøren.</small><button class="primary">Lagre pakke</button></form>`,
  );
  dialog.scrollTop = 0;
  for (const key of Object.keys(parties)) {
    const input = (k) => dialog.querySelector('[name="' + key + "-" + k + '"]');
    const zip = input("zip"),
      town = input("town"),
      country = input("country");
    const suggest = () => {
      const v = zip.value.trim(),
        match =
          /^(norge|no|norway)?$/i.test(country.value.trim()) &&
          Object.hasOwn(postcodes, v)
            ? postcodes[v][0]
            : "";
      if (!town.value || town.value === town.dataset.auto) {
        town.value = match;
        town.dataset.auto = match;
      }
    };
    zip.oninput = suggest;
    country.oninput = suggest;
    suggest();
  }
  if (!a) {
    const code = $("[name=id]"),
      carrier = $("[name=carrier]"),
      hint = $(".hints");
    let manual = false;
    carrier.oninput = () => {
      manual = !!carrier.value.trim();
      hint.hidden = true;
    };
    code.oninput = () => {
      code.value = code.value.replace(/\s/g, "").toUpperCase();
      if (!code.value) manual = false;
      if (manual) return;
      const choices = carrierHints(code.value);
      carrier.value = choices.length === 1 ? choices[0] : "";
      hint.hidden = !choices.length;
      hint.innerHTML =
        choices.length === 1
          ? icon("check", 16) +
            "Foreslått ut fra nummeret. Du kan endre valget."
          : choices
              .map(
                (n) =>
                  `<button type="button" data-choice="${esc(n)}">${esc(n)}</button>`,
              )
              .join("");
    };
    hint.onclick = (e) => {
      const n = e.target.closest("[data-choice]")?.dataset.choice;
      if (n) {
        carrier.value = n;
        manual = true;
        hint.hidden = true;
      }
    };
  }
  $("form").onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target),
      id = f.get("id").toUpperCase(),
      carrier = f.get("carrier").trim(),
      name = f.get("name").trim() || carrier;
    if (!carrier || (!a && parcels.some((v) => v.id === id))) {
      e.target.querySelector(":scope > small").textContent = !carrier
        ? "Velg transportør"
        : "Nummeret er allerede lagret.";
      return;
    }
    const done = f.has("delivered"),
      weight = Number(f.get("weight").replace(",", "."));
    if (f.get("weight") && !(weight > 0)) {
      e.target.querySelector(":scope > small").textContent =
        "Vekten må være større enn null.";
      return;
    }
    const dims = f.getAll("cm"),
      cm = dims.some(Boolean)
        ? dims.map((n) => Number(n.replace(",", ".")))
        : null;
    if (cm?.some((n) => !(n > 0))) {
      e.target.querySelector(":scope > small").textContent =
        "Oppgi lengde, bredde og høyde, eller la alle tre stå tomme.";
      return;
    }
    const attrs = {
      ...readAddresses(f),
      cm,
      carrier,
      name,
      weight: weight || null,
      sent: f.get("flow") === "out",
      stage: done ? 3 : 0,
      title: done ? "Levert" : "Venter på sporing",
      date: done ? "Levert" : "Lagret",
      icon: done ? "package-check" : "package",
    };
    if (a) Object.assign(a, attrs);
    else parcels.unshift({ ...attrs, id, created: Date.now() });
    resetReport();
    select(id);
    save("web1", parcels);
    if (a) details();
    else toast(cloudLibrary ? "Lagrer i Skjold Cloud …" : "Pakken er lagret");
  };
}
function select(id) {
  starred = false;
  dialog.close();
  selected = id;
  filter = 0;
  tab = parcels.find((a) => a.id === id)?.archive ? 2 : 0;
  q.value = "";
  at = null;
  render();
  window.scrollTo({
    top: 0,
    behavior: matchMedia("(prefers-reduced-motion:reduce)").matches
      ? "instant"
      : "smooth",
  });
}
function sizeFigure(a) {
  if (!a.cm)
    return `<div class="noMeasures">${art(a)}<small>Mål er ikke registrert</small></div>`;
  return `<div class="sizeScene" role="img" aria-label="Størrelsessammenligning med en person på 170 cm">${comparisonSvg(a.cm, a.weight, document.body.classList.contains("night"))}</div>${a.cm[0] !== a.cm[1] ? '<button class="turnBox" data-do="turnBox">' + icon("rotate-ccw-clock", 16) + "Vis bredden</button>" : ""}`;
}
function details() {
  const url = trackingURL(p.carrier, p.id);
  const photo = p.demo && p.icon === "house";
  const dimensions = p.cm
    ? p.cm.map((n) => n.toLocaleString("nb-NO")).join(" × ") + " cm"
    : "Ikke oppgitt";
  const events = history(p).slice().reverse();
  modal(
    p.name,
    `<div class="detailBody">
 <div class="detailIntro"><div><small>${esc(p.carrier)} · ${p.sent ? "Fra meg" : "Til meg"}${p.demo ? " · Demo" : ""}${p.archive ? " · Arkivert" : ""}${p.created ? " · Registrert " + new Date(p.created).toLocaleDateString("nb-NO") : ""}</small>
 <h3>${states[p.icon]}</h3><button data-do="copy" aria-label="Kopier sporingsnummer ${esc(p.id)}">${esc(p.id)} ${icon("copy", 15)}</button></div>${art(p)}</div>
 <div class="quick"><button data-do="star">${icon("star", 16)}${p.star ? "Fjern favoritt" : "Favoritt"}</button><button data-do="note">${icon("notebook-pen", 16)}Notat</button><button data-do="share">${icon("share-2", 16)}Del</button></div>${p.note ? `<p class="memo">${esc(p.note)}</p>` : ""}
 <div class="detailGrid"><div class="mapSlot">${parcelMap(p)}</div>${addressPanel(p)}<div class="journey"><h3>Sporingshistorikk</h3>
 ${events.map(([event, location, time], i) => `<button class="scan" data-do="detailStop" data-i="${events.length - i - 1}" aria-pressed="${!i}" ${p.demo ? "" : "disabled"} style="--i:${i}"><i>${icon(i === 0 ? p.icon : "check", 16)}</i><div><b>${esc(event)}</b><small>${esc(location)} · ${esc(time)}</small></div></button>`).join("")}
 ${photo ? `<button class="proofLink" data-do="proof"><img src="door.png" alt=""><span>Leveringsbilde<small>Vis hele bildet</small></span>${icon("expand", 17)}</button>` : ""}
 </div><div class="measure"><h3>Mål og vekt</h3><div><span><small>Dimensjoner</small>${dimensions}</span><span><small>Vekt</small>${kg(p.weight)}</span></div>${sizeFigure(p)}</div></div>
 </div><div class="detailActions">${!p.demo && url ? `<a target="_blank" rel="noreferrer" href="${esc(url)}">Spor hos ${esc(p.carrier)} ${icon("arrow-up-right", 17)}</a>` : ""}
 ${!p.demo ? '<button data-do="edit">Rediger pakke</button>' : ""}<button data-do="archive">${icon(p.archive ? "archive-arrow-up" : "archive", 17)}${p.archive ? "Gjenopprett" : "Arkiver"} pakke</button></div>`,
  );
  dialog.className = "parcelDetails";
  dialog.querySelector(".head").insertAdjacentHTML("afterbegin", logo(p));
  dialog.scrollTop = 0;
}
function sharePanel(item) {
  const base = ["http://127.0.0.1:48627", "http://127.0.0.1:48703"].includes(
    location.origin,
  )
    ? "http://127.0.0.1:48703"
    : location.origin;
  modal(
    item ? "Del pakke" : "Delte pakker",
    '<iframe title="Deling i Skjold Pakker" class="shareWindow" allow="clipboard-write; web-share"></iframe><small class="shareFail" hidden>Delingstjenesten er ikke tilgjengelig. Prøv igjen senere.</small>',
  );
  const frame = dialog.querySelector(".shareWindow");
  const timer = setTimeout(() => {
    if (frame.isConnected) {
      frame.hidden = true;
      dialog.querySelector(".shareFail").hidden = false;
    }
  }, 6000);
  const ready = (e) => {
    if (
      e.origin !== base ||
      e.source !== frame.contentWindow ||
      e.data !== "skjold-share-ready"
    )
      return;
    clearTimeout(timer);
    window.removeEventListener("message", ready);
    frame.contentWindow.postMessage(
      {
        type: "skjold-share",
        dark: document.body.classList.contains("night"),
        parcel: item
          ? {
              id: item.id,
              carrier: item.carrier,
              status: states[item.icon],
              demo: !!item.demo,
            }
          : null,
      },
      base,
    );
  };
  window.addEventListener("message", ready);
  dialog.addEventListener(
    "close",
    () => {
      clearTimeout(timer);
      window.removeEventListener("message", ready);
    },
    { once: true },
  );
  frame.src = base + "/deling.html";
}
$("#add").onclick = () => form();
$("#profile").onclick = () =>
  modal(
    "Innstillinger",
    `${cloudLibrary ? `<p>Skjold Cloud · ${esc(cloudLibrary.email)}</p><a href="/oauth2/sign_out">Logg ut av Pakker</a>` : ""}<button class="more" data-do="inboxShares">${icon("share-2", 18)} Delte pakker</button><h3>Utseende</h3><div class="options">${["system", "light", "dark"].map((m, i) => `<button class="more" data-do="mode" data-mode="${m}">${["System", "Lyst", "Mørkt"][i]} ${m === mode ? icon("check") : ""}</button>`).join("")}</div><p>Pakkene lagres lokalt. Når du deler, lagres sporingsnummer, transportør og status på delingstjenesten i sju dager.</p><button class="more" data-do="examples">${examples ? "Skjul" : "Vis"} demopakker</button>`,
  );
const readEvents = new Set(
  load(
    "readEvents",
    load("read", false) ? parcels.filter((a) => a.demo).map((a) => a.id) : [],
  ),
);
function notices() {
  return active()
    .filter((a) => a.demo)
    .map((a) => {
      const [status, place, when] = history(a).at(-1);
      const [day, time] = when.split(" · ");
      return { a, status, place, day, time, unread: !readEvents.has(a.id) };
    })
    .sort((a, b) =>
      a.day === b.day
        ? b.time.localeCompare(a.time)
        : b.a.created - a.a.created,
    );
}
function bell() {
  const count = notices().filter((n) => n.unread).length;
  $("#bell").innerHTML = icon("bell") + (count ? "<i></i>" : "");
  $("#bell").setAttribute(
    "aria-label",
    count ? "Varsler, " + count + " uleste" : "Varsler",
  );
}
function inbox(filter = 0) {
  const all = notices(),
    count = all.filter((n) => n.unread).length;
  const items = all.filter(
    (n) => filter === 0 || (filter === 1 ? n.unread : n.a.stage === 3),
  );
  let group = "";
  const feed = items
    .map(({ a, status, place, day, time, unread }, index) => {
      const heading = day === group ? "" : `<h3>${esc(day)}</h3>`;
      group = day;
      return (
        heading +
        `<button class="notice ${unread ? "unread" : ""}" style="--order:${index}" data-do="notice" data-id="${esc(a.id)}">
 ${logo(a)}<span class="noticeText"><span><strong>${esc(a.name)}</strong> · ${esc(a.carrier)}</span><b>${esc(status)}</b><small>${esc(place)}${a.icon === "truck" ? " · " + a.date : ""}</small></span>
 <span class="noticeTime"><time>${time}</time>${a.icon === "house" ? '<img src="door.png" alt="Leveringsbilde">' : art(a)}</span></button>`
      );
    })
    .join("");
  const previous = dialog.open ? document.activeElement?.dataset.do : null;
  dialog.className = "inbox";
  dialog.setAttribute("aria-label", "Varsler");
  dialog.innerHTML = `<div class="inboxTop"><div class="head"><h2>Varsler</h2>${count ? `<button class="readAll" data-do="readAll" data-i="${filter}">${icon("check", 16)}Merk alle som lest</button>` : ""}${btn("close", "x", "Lukk")}</div>
 <div class="noticeTabs">${["Alle", "Uleste", "Levert"].map((label, n) => `<button data-do="noticeFilter" data-i="${n}" aria-pressed="${filter === n}">${label}${n === 1 && count ? " <b>" + count + "</b>" : ""}</button>`).join("")}</div></div>
 <div class="feed">${feed || `<div class="quiet">${icon("bell", 32)}<h3>${filter === 1 ? "Du er à jour" : filter === 2 ? "Ingen leveringsvarsler" : "Ingen varsler ennå"}</h3><small>${filter === 1 ? "Alle varsler er lest." : "Her vises oppdateringer fra demopakkene."}</small></div>`}</div>
 <div class="noticeFoot">${icon("package", 16)}${all.length ? "Siste hendelse for hver demopakke" : "Demovarsler"}<button data-do="settings">Innstillinger ${icon("chevron-right", 14)}</button></div>`;
  if (!dialog.open) {
    dialog.showModal();
    dialog.querySelector("[data-do=close]").focus({ preventScroll: true });
  } else if (previous)
    dialog
      .querySelector('[data-i="' + filter + '"][data-do=noticeFilter]')
      .focus({ preventScroll: true });
}
$("#bell").onclick = () => inbox();
q.oninput = () => {
  filter = 0;
  render();
};
document.onkeydown = (e) => {
  if (
    !dialog.open &&
    e.target === document.body &&
    list.length &&
    tab === 0 &&
    view !== "original" &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey
  ) {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      step(e.key === "ArrowRight" ? 1 : -1);
      $(".railist .hot")?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (e.key === "Enter") {
      details();
      return;
    }
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (!dialog.open) {
      if (tab === 3) {
        tab = 0;
        render();
      }
      q.focus();
    }
  }
};
function printMap() {
  modal("Pakkens rute · " + p.name, map(true) + timeline(), true);
}
function step(d) {
  selected = list[(list.indexOf(p) + d + list.length) % list.length].id;
  render();
}
desk.onpointerdown = (e) => {
  drag = null;
  if (e.target.closest(".hero,.vista") && !e.target.closest("button")) {
    drag = e.clientX;
    if (e.target.closest(".vista")) desk.setPointerCapture(e.pointerId);
  }
};
desk.onpointercancel = () => {
  drag = null;
};
desk.onpointerup = (e) => {
  if (drag != null && Math.abs(drag - e.clientX) > 60) {
    step(drag > e.clientX ? 1 : -1);
  }
  drag = null;
};
dialog.onclick = (e) => {
  const r = dialog.getBoundingClientRect();
  if (
    e.target === dialog &&
    (e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom)
  )
    dialog.close();
};
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-do]");
  if (!b) return;
  const { do: act, id, i, mode: m } = b.dataset;
  switch (act) {
    case "noticeFilter":
      return inbox(+i);
    case "notice":
      readEvents.add(id);
      save("readEvents", [...readEvents]);
      return select(id);
    case "readAll":
      notices().forEach((n) => readEvents.add(n.a.id));
      save("readEvents", [...readEvents]);
      bell();
      return inbox(+i);
    case "reset":
      q.value = "";
      filter = 0;
      starred = false;
      break;
    case "hour":
      return modal(
        "Hendelser kl. " + String(i).padStart(2, "0"),
        active()
          .filter((a) => a.demo)
          .flatMap((a) =>
            history(a)
              .filter((h) => parseInt(h[2].split(" · ")[1]) === +i)
              .map(
                (h) =>
                  `<button class="row" data-do="select" data-id="${esc(a.id)}">${logo(a)}<span class="identity"><strong>${esc(a.name)}</strong><small>${h[0]}</small></span><time>${h[2]}</time></button>`,
              ),
          )
          .join(""),
      );
    case "inspect":
      selected = id;
      at = null;
      render();
      return details();
    case "note":
      modal(
        "Notat · " + p.name,
        `<form><textarea aria-label="Notat" maxlength="800" rows="5" placeholder="Legg til informasjon om pakken">${esc(p.note || "")}</textarea><button class="primary">Lagre notat</button></form>`,
      );
      $("form").onsubmit = (e) => {
        e.preventDefault();
        p.note = $("textarea").value.trim();
        save("web1", parcels);
        render();
        details();
      };
      return;
    case "star":
      p.star = !p.star;
      save("web1", parcels);
      toast(p.star ? "Lagt til i favoritter" : "Fjernet fra favoritter");
      dialog.close();
      break;
    case "stars":
      starred = !starred;
      break;
    case "download": {
      const cell = (v) =>
        '"' +
        String(v)
          .replace(/^[=+@\-\t\r]/, "'$&")
          .replaceAll('"', '""') +
        '"';
      const csv = [
        [
          "Navn",
          "Transportør",
          "Sporingsnummer",
          "Status",
          "Vekt (kg)",
          "Retning",
          "Registrert",
          "Kilde",
          "Notat",
        ],
        ...list.map((a) => [
          a.name,
          a.carrier,
          a.id,
          states[a.icon],
          a.weight == null ? "" : String(a.weight).replace(".", ","),
          a.sent ? "Fra meg" : "Til meg",
          a.created ? new Date(a.created).toLocaleDateString("nb-NO") : "",
          a.demo ? "Demo" : "Egen",
          a.note || "",
        ]),
      ]
        .map((r) => r.map(cell).join(";"))
        .join("\r\n");
      const a = document.createElement("a");
      a.download = "Skjold-pakker.csv";
      a.href = URL.createObjectURL(
        new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
      );
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      return;
    }
    case "atlasZoom": {
      const map = $(".atlas-map");
      const scale = Math.max(
        1,
        Math.min(3, Number(map.dataset.scale || 1) + Number(i)),
      );
      map.dataset.scale = scale;
      map.style.transformOrigin = ["81% 19%", "56% 37%", "39% 53%", "20% 72%"][
        at
      ];
      map.style.scale = scale;
      return;
    }
    case "play": {
      const scene = $(".scene"),
        path = scene.querySelector(".course"),
        marker = scene.querySelector(".vehicle");
      if (playback && scene.classList.contains("playing")) {
        clearInterval(playback);
        scene.classList.remove("playing");
        b.innerHTML = icon("play", 17) + " Fortsett";
        return;
      }
      scene.classList.add("playing");
      b.innerHTML = icon("pause", 17) + " Pause";
      const len = path.getTotalLength(),
        points = [0, 0.39, 0.69, 1],
        end = points[p.stage];
      $(".atlas-map").style.scale = "1";
      $(".atlas-map").dataset.scale = 1;
      scene.querySelector(".course").style.animation = "none";
      let t = Number(scene.dataset.t || 0);
      playback = setInterval(() => {
        t += 0.012;
        scene.dataset.t = t;
        const xy = path.getPointAtLength(len * Math.min(t, end));
        if (!reduced.matches)
          path.setAttribute(
            "stroke-dasharray",
            Math.min(t, end) * 100 + " 100",
          );
        if (!reduced.matches)
          marker.setAttribute("transform", `translate(${xy.x} ${xy.y})`);
        const index = points.filter((x) => x <= t).length - 1;
        scene
          .querySelectorAll(".tick")
          .forEach((x, k) => x.classList.toggle("lit", k <= index));
        scene.querySelector(".readout").textContent = history(p)
          [index].slice(0, 2)
          .join(" · ");
        if (t >= end) {
          at = p.stage;
          marker.setAttribute("transform", `translate(${xy.x} ${xy.y})`);
          path.setAttribute("stroke-dasharray", end * 100 + " 100");
          clearInterval(playback);
          scene.dataset.t = 0;
          scene.classList.remove("playing");
          b.innerHTML = icon("play", 17) + " Spill av";
        }
      }, 65);
      return;
    }
    case "month": {
      const d = new Date(+i),
        end = new Date(d.getFullYear(), d.getMonth() + 1, 1);
      return modal(
        "Registrert i " +
          d.toLocaleDateString("nb-NO", { month: "long", year: "numeric" }),
        list
          .filter((a) => a.created >= +i && a.created < +end)
          .map(row)
          .join(""),
      );
    }
    case "carrier":
      return modal(
        b.dataset.name,
        list
          .filter((a) => a.carrier === b.dataset.name)
          .map(row)
          .join(""),
      );
    case "examples":
      resetReport();
      examples = !examples;
      save("examples", examples);
      dialog.close();
      q.value = "";
      filter = 0;
      selected = null;
      break;
    case "settings":
      return $("#profile").click();
    case "reportReset":
      q.value = "";
      resetReport();
      break;
    case "help":
      return modal(
        "Slik bruker du Pakker",
        "<h3>Registrering</h3><p>Legg til sporingsnummer og transportør. Oppgi vekt i kilo for å få vektstatistikk. Velg Rediger pakke under Detaljer for å endre status selv.</p><h3>Sporing</h3><p>Åpne transportørens nettside fra pakkedetaljene for oppdatert status. Kart og automatiske hendelser i nettversjonen er eksempler.</p><h3>Lagring og eksport</h3><p>Pakkene lagres bare i denne nettleseren. Eksporter utvalget fra Innsikt eller Arkiv før du sletter nettleserdata. Demopakker kan skjules i innstillingene.</p>",
      );
    case "nav":
      resetReport();
      tab = +i;
      filter = 0;
      q.value = "";
      starred = false;
      zoom = 1;
      break;
    case "select":
      if (dialog.open) {
        resetReport();
        select(id);
        if (tab === 2) return details();
        return;
      }
      selected = id;
      at = null;
      render();
      if (!tab && view !== "original") {
        if (view === "pulse") return details();
        const focus = $(".scene") || $(".feature");
        if (focus.getBoundingClientRect().top < 0 || innerWidth < 960)
          focus.scrollIntoView({
            block: "nearest",
            behavior: reduced.matches ? "instant" : "smooth",
          });
        return;
      }
      if (tab === 2) return details();
      if (innerWidth < 940)
        $(
          tab === 0 ? ".hero" : tab === 1 ? ".big" : "#desk aside",
        ).scrollIntoView({ block: "start" });
      else if (desk.getBoundingClientRect().top < 0) desk.scrollIntoView();
      return;
    case "filter":
      filter = +i;
      selected = null;
      break;
    case "sort":
      return modal(
        "Sorter etter",
        ["Standard", "Navn", "Transportør"]
          .map(
            (v, k) =>
              `<button class="more" data-do="order" data-i="${k}">${v} ${sort === k ? icon("check") : ""}</button>`,
          )
          .join(""),
      );
    case "order":
      sort = +i;
      dialog.close();
      break;
    case "prev":
      return step(-1);
    case "next":
      return step(1);
    case "close":
      return dialog.close();
    case "mode":
      mode = m;
      theme();
      return dialog.close();
    case "journey":
      showRoute = false;
      break;
    case "route":
      showRoute = true;
      break;
    case "earlier":
    case "later":
      at = (at + (act === "earlier" ? -1 : 1) + p.stage + 1) % (p.stage + 1);
      zoom = 1;
      break;
    case "expand":
      clearInterval(playback);
      if (view === "atlas" && !tab) render();
      return printMap();
    case "plus":
    case "minus":
    case "center":
    case "event":
      if (act === "event") {
        at = +i;
        if (!tab && view === "studio" && !dialog.open) showRoute = true;
      } else
        zoom =
          act === "center"
            ? 1
            : Math.min(3, Math.max(1, zoom + (act === "plus" ? 0.5 : -0.5)));
      if (dialog.open) printMap();
      if (!tab && view !== "original") {
        render();
        return;
      }
      if (tab === 1) $(".big").innerHTML = map(true);
      $("aside").outerHTML = panel();
      return;
    case "postalMap": {
      const point = postalPoint(p);
      if (!point) return;
      const [name, x, y] = point;
      dialog.querySelector(".mapSlot").innerHTML =
        `<iframe class="postalFrame" title="Leveringsområde" referrerpolicy="no-referrer" src="https://www.openstreetmap.org/export/embed.html?bbox=${x - 0.065},${y - 0.022},${x + 0.065},${y + 0.022}&amp;layer=mapnik&amp;marker=${y},${x}"></iframe><small>Poststed · ${esc(name)} · <a href="./poststeder-LICENSE.txt" target="_blank">© GeoNames</a></small>`;
      return;
    }
    case "detailExpand": {
      const expanded = dialog.classList.toggle("largeRoute");
      dialog
        .querySelector(".mapSlot .city")
        .setAttribute(
          "preserveAspectRatio",
          expanded ? "xMidYMid meet" : "xMidYMid slice",
        );
      b.innerHTML = icon(expanded ? "x" : "expand");
      b.title = expanded ? "Vis pakkedetaljer" : "Utvid kart";
      b.setAttribute("aria-label", b.title);
      dialog.querySelector(".mapSlot").scrollIntoView({
        block: "center",
        behavior: reduced.matches ? "instant" : "smooth",
      });
      return;
    }
    case "turnBox": {
      const side = b.dataset.side !== "true";
      b.dataset.side = String(side);
      dialog.querySelector(".sizeScene").innerHTML = comparisonSvg(
        p.cm,
        p.weight,
        document.body.classList.contains("night"),
        side,
      );
      b.innerHTML =
        icon("rotate-ccw-clock", 16) + (side ? "Vis lengden" : "Vis bredden");
      return;
    }
    case "detailStop":
    case "detailPlus":
    case "detailMinus": {
      const map = dialog.querySelector(".parcelMap");
      const stop =
        act === "detailStop" ? +i : Number(map.dataset.stop ?? p.stage);
      const scale =
        act === "detailStop"
          ? 1
          : Math.max(
              1,
              Math.min(
                3,
                Number(map.dataset.zoom || 1) +
                  (act === "detailPlus" ? 0.5 : -0.5),
              ),
            );
      map.dataset.stop = stop;
      map.dataset.zoom = scale;
      map.querySelector(".city").outerHTML = city(p, stop, icon, scale);
      if (dialog.classList.contains("largeRoute"))
        map
          .querySelector(".city")
          .setAttribute("preserveAspectRatio", "xMidYMid meet");
      dialog
        .querySelectorAll(".scan")
        .forEach((s) =>
          s.setAttribute("aria-pressed", String(+s.dataset.i === stop)),
        );
      if (
        act === "detailStop" &&
        map.getBoundingClientRect().top <
          dialog.getBoundingClientRect().top + 72
      )
        map.scrollIntoView({
          block: "center",
          behavior: reduced.matches ? "instant" : "smooth",
        });
      return;
    }
    case "proof":
      modal(
        "Leveringsbilde",
        '<img class="fullProof" src="door.png" alt="Pakken ved døren"><button class="more" data-do="details">Tilbake til pakken</button>',
        true,
      );
      dialog.scrollTop = 0;
      return;
    case "details":
      if (id) {
        selected = id;
        p = list.find((a) => a.id === id);
        if (!p) return;
      }
      return details();
    case "edit":
      return form(p);
    case "archive":
      p.archive = !p.archive;
      save("web1", parcels);
      dialog.close();
      toast(p.archive ? "Pakken er arkivert" : "Pakken er gjenopprettet");
      break;
    case "share":
      return sharePanel(p);
    case "inboxShares":
      return sharePanel();
    case "copy": {
      const value = p.id;
      try {
        await navigator.clipboard.writeText(value);
        if (dialog.open) dialog.close();
        toast("Kopiert");
      } catch {
        modal("Kopier", "<textarea readonly>" + esc(value) + "</textarea>");
        $("textarea").select();
      }
      return;
    }
  }
  render();
});
render();
