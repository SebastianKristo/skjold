export const names = {
  original: "Original",
  atlas: "Atlas",
  studio: "Studio",
  pulse: "Puls",
};
const id = new URLSearchParams(location.search).get("design");
export const view = Object.hasOwn(names, id) ? id : document.getElementById("cloud-library") ? "studio" : "original";
const cells = ["plane", "stamp", "warehouse", "house", "store", "package"];
export function art(a) {
  const i = cells.indexOf(a.icon === "package-check" ? "package" : a.icon);
  return i < 0
    ? '<img class="toy" src="truck.png" alt="">'
    : `<span class="toy" style="background-position:${(i % 3) * 50}% ${i > 2 ? 100 : 0}%"></span>`;
}
function tools(c) {
  const { filters, icon, btn, starred } = c;
  return `<div class="kit">${filters}<span class="utility">${btn("stars", "star", "Favoritter", starred ? "round marked" : "round")}${btn("sort", "arrow-down-up", "Sorter")}${btn("download", "download", "Last ned CSV")}</span></div>`;
}
function tag(a, c) {
  return `<span class="who">${c.logo(a)}<span class="identity"><strong>${c.esc(a.name)}${a.star ? " ★" : ""}</strong><small>${c.esc(a.carrier)}</small></span></span>`;
}
function rail(c) {
  const { p, list, icon, states, esc } = c;
  return `<section class="rail">${tools(c)}<div class="railist">${list.map((a) => `<button class="parcel ${a === p ? "hot" : ""}" data-do="select" data-id="${esc(a.id)}">${tag(a, c)}<small>${a.date}</small><span>${icon(a.icon, 16)}${states[a.icon]}</span>${a === p ? `<em>${esc(a.id)}</em>` : ""}</button>`).join("")}</div></section>`;
}
const route =
  "M646 91 C610 114 613 148 578 155 L467 168 Q446 172 445 190 L438 241 Q435 253 421 253 L320 260 Q304 260 300 273 L271 338 Q266 353 246 352 L158 353";
function vector(c) {
  const { p, at, icon } = c;
  let seed = 51;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const blocks = Array.from({ length: 65 }, (_, i) => {
    const x = (i % 10) * 90 - 65,
      y = Math.floor(i / 10) * 95 - 52;
    return `<g transform="translate(${x} ${y}) rotate(${Math.round(rand() * 40 - 17)} 45 45)"><rect width="84" height="88" rx="5" fill="url(#blocks)"/><path d="M0 0H84V88H0Z" fill="none" stroke="var(--minor)" stroke-width="2"/></g>`;
  }).join("");
  const roads = Array.from(
    { length: 16 },
    () =>
      `M${rand() * 840} -50 Q${rand() * 780} ${rand() * 530} ${rand() * 780} 560`,
  ).join(" ");
  const pts = [
      [646, 91],
      [450, 180],
      [309, 262],
      [158, 353],
    ],
    [x, y] = pts[at];
  return `<svg class="atlas-map" viewBox="0 0 800 490" role="img" aria-label="Illustrert rute mellom Lillestrøm og Oslo">
 <defs><pattern id="blocks" width="25" height="31" patternUnits="userSpaceOnUse"><path fill="var(--block)" d="M1 1h12v15H1zM15 1h8v15h-8zM1 18h22v10H1z"/></pattern><filter id="glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="5"/></filter></defs>
 <rect width="800" height="490" fill="var(--land)"/>${blocks}
 <path fill="var(--park)" d="M0 0H602L522 42 455 33 422 102 344 111 259 180 201 151 147 190 114 152 0 186ZM413 498L465 350 564 304 613 356 701 312 820 336V498ZM804 167L724 185 675 104 749 66 800 40"/>
 <path d="${roads} M-80 375Q135 330 240 350T480 285 T850 78M-30 213 Q258 258 357 178 T812 40M85 90Q40 254 202 273 T509 176L777 258M90 480L189 338Q208 243 145 176L105 -5" fill="none" stroke="var(--major)" stroke-width="2.2"/>
 <path fill="var(--water)" d="M-5 321L50 390 82 364 110 398 134 361 155 392 183 366 191 419 249 448 263 510H-5ZM725 0Q608 77 709 184 T691 366L720 369Q822 251 727 181 T750 0ZM211 132L242 105 262 122 239 161Z"/>
 <g fill="var(--label)" font-size="14" font-weight="700" text-anchor="middle" stroke="var(--land)" stroke-width="4" paint-order="stroke">
 ${[
   ["Oslo", 142, 324, 29],
   ["Grorud", 357, 131],
   ["Lillestrøm", 617, 48],
   ["Lørenskog", 508, 216],
   ["Bærum", 42, 302],
   ["Alnabru", 312, 315],
   ["Skedsmo", 470, 59],
   ["Nittedal", 209, 55],
   ["Sinsen", 181, 239],
   ["Rælingen", 702, 279],
   ["Østmarka", 533, 399],
   ["Nordstrand", 302, 428],
   ["Bekkestua", 77, 179],
 ]
   .map(
     ([t, x, y, f]) =>
       `<text x="${x}" y="${y}" font-size="${f || 14}">${t}</text>`,
   )
   .join("")}</g>
 <g fill="none" stroke-linecap="round"><path d="${route}" stroke="var(--signal)" stroke-width="11" opacity=".45" filter="url(#glow)"/><path d="${route}" stroke="var(--signal)" stroke-width="4" opacity=".6" stroke-dasharray="4 10"/><path d="${route}" class="course" stroke="var(--signal)" stroke-width="5" pathLength="100" stroke-dasharray="${[0, 39, 69, 100][at]} 100"/></g>
 ${pts.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="7" fill="var(--land)" stroke="var(--signal)" stroke-width="4"/>`).join("")}
 <g class="vehicle" transform="translate(${x} ${y})"><circle r="36" fill="var(--signal)" opacity=".26" class="pulse"/><circle r="23" fill="var(--signal)" stroke="#fff" stroke-width="2"/><g transform="translate(-11 -11)" color="white">${icon(at === p.stage ? p.icon : "package", 22)}</g></g></svg>`;
}
function atlas(c) {
  const { p, history, btn, icon, at, esc } = c;
  const h = history(p);
  return (
    rail(c) +
    `<div class="scene">
 <div class="canvas">${p.demo ? vector(c) : c.map(false)}
 ${p.demo ? `<div class="magnify"><button data-do="atlasZoom" data-i=".5" aria-label="Zoom inn">${icon("plus", 17)}</button><button data-do="atlasZoom" data-i="-.5" aria-label="Zoom ut">${icon("minus", 17)}</button></div>` : ""}
 <div class="instruments"><span>${icon("navigation", 16)} ${p.demo ? "Demokart" : "Sporingskart"}</span>${p.demo ? btn("expand", "expand", "Utvid kart") : ""}</div>
 <div class="dock">${tag(p, c)}<div><small>Siste registrering</small><strong>${esc(h.at(-1)[1])}</strong></div><div><small>${p.stage === 3 ? "Levert" : "Forventet"}</small><strong>${p.date}</strong></div>${btn("details", "arrow-up-right", "Pakkedetaljer")}</div></div>
 <div class="playback"><div class="strip"><span class="readout">${esc(h[at].slice(0, 2).join(" · "))}</span>${p.demo ? `<button data-do="play">${icon("play", 17)} Spill av</button>` : ""}</div>
 <div class="ticks">${h.map((a, i) => `<button data-do="event" data-i="${i}" class="tick ${i <= at ? "lit" : ""}"><i></i><b>${esc(a[1])}</b><small>${a[2]}</small></button>`).join("")}</div></div></div>`
  );
}
function artwork(p) {
  const route =
    {
      plane: "M-20 265 Q200 -35 400 154 T940 90",
      stamp: "M-20 170 C180 35 270 300 405 176 S625 30 930 180",
      warehouse:
        "M-20 154 H260 Q300 154 300 114 V110 Q300 70 340 70 H525 Q565 70 565 110 V244 H960",
    }[p.icon] || "M-30 150 C200 30 210 245 430 175 S655 100 950 275";
  return `<svg class="routeArt" viewBox="0 0 900 420" preserveAspectRatio="none" fill="none" stroke="currentColor" aria-hidden="true"><path d="${route}" stroke-dasharray="6 9" stroke-width="2"/><path class="routeInk" d="${route}" pathLength="100" stroke-width="3" stroke-linecap="round"/></svg>
 <div class="showpiece"><svg viewBox="-170 -170 340 340" aria-hidden="true" fill="none" stroke="currentColor"><circle r="152"/><circle r="145" stroke-dasharray="1 7" stroke-width="6"/><circle r="130"/>${p.icon === "stamp" ? '<ellipse rx="70" ry="130"/><path d="M-130 0H130 M-110 -68H110 M-110 68H110 M0 -130V130"/>' : ""}</svg>${art(p)}</div>`;
}
function studio(c) {
  const { p, list, icon, states, btn, esc, at, showRoute } = c;
  const h = c.history(p),
    route = showRoute && p.demo;
  const progress = (a) =>
    `<span class="stagebar" aria-hidden="true">${[0, 1, 2, 3].map((i) => `<i class="${i <= a.stage ? "reached" : ""}"></i>`).join("")}</span>`;
  const mode = (action, s, label, active) =>
    `<button data-do="${action}" aria-pressed="${active}" aria-label="${label}" title="${label}">${icon(s, 17)}</button>`;
  const mark = p.demo
    ? `<button class="stampmark" data-do="expand" aria-label="Vis demorute fra Lillestrøm til Oslo">${icon("map-pin", 16)} Lillestrøm <span class="flightline">${icon(p.stage === 3 ? "check" : p.icon, 16)}</span> Oslo</button>`
    : "";
  const event = h[at];
  return `<div class="feature">
 <div class="vista visual-${p.icon}" data-key="${esc(p.id)}">
 ${artwork(p)}
 ${mark}<div class="floats">${btn("star", "star", p.star ? "Fjern favoritt" : "Merk som favoritt", p.star ? "round marked" : "round")}${btn("share", "share-2", "Del pakke")}</div>
 <div class="photo-text" aria-live="polite">${tag(p, c)}<h2>${p.title}</h2>
 <span>${p.demo && p.date !== p.title ? icon("clock-3", 18) + p.date + "<em></em>" : ""}<span class="beacon"></span>${states[p.icon]}</span></div>
 ${list.length > 1 ? `<div class="turn">${btn("prev", "chevron-left", "Forrige pakke")}<span><b>${String(list.indexOf(p) + 1).padStart(2, "0")}</b> / ${String(list.length).padStart(2, "0")}</span>${btn("next", "chevron-right", "Neste pakke")}</div>` : ""}
 </div>
 <section class="ticket"><div class="strip"><h2>Pakkereisen</h2>${p.demo ? `<div class="switcher ${route ? "mapped" : ""}">${mode("journey", "list", "Vis historikk", !route)}${mode("route", "map", "Vis kart", route)}</div>` : ""}</div>
 <div class="ticketBody ${route ? "onMap" : ""}" data-key="${esc(p.id)}-${at}-${route}">
 ${route ? `<div class="routePane">${c.map(false)}<div class="strip">${btn("earlier", "chevron-left", "Forrige hendelse")}<span><strong>${esc(event[1])}</strong><small>${event[2]}</small></span>${btn("later", "chevron-right", "Neste hendelse")}</div></div>` : c.timeline()}
 </div>
 <div class="tear"></div><div class="strip"><button data-do="copy" class="barcode" title="Kopier sporingsnummer" aria-label="Kopier sporingsnummer"><i></i><span>${esc(p.id)} ${icon("copy", 13)}</span></button>
 <button class="receipt" data-do="details">Detaljer ${icon("arrow-up-right", 17)}</button></div></section></div>
 <div class="shelf">${tools(c)}<div class="cards">${list.map((a, i) => `<button class="tile ${a === p ? "picked" : ""}" aria-pressed="${a === p}" style="--n:${i % 8}" data-do="select" data-id="${esc(a.id)}">${tag(a, c)}<span class="artwell">${art(a)}</span><b>${states[a.icon]}</b><small>${a.date}</small>${progress(a)}</button>`).join("")}</div></div>`;
}

// Keep the photo, tab switch and cards mounted while only the selected stop changes.
export function updateStudio(root, markup, reduce) {
  const temp = document.createElement("template");
  temp.innerHTML = markup;
  const next = temp.content;
  const old = root.querySelector(".vista:not(.outgoing)"),
    incoming = next.querySelector(".vista");
  if (!old || !incoming) {
    root.replaceChildren(next);
    return;
  }
  const photoChanged = old.dataset.key !== incoming.dataset.key;
  const focus = document.activeElement;
  const recover = focus?.closest(".feature") ? focus.dataset.do : null;
  if (photoChanged) {
    if (!reduce) {
      const ghost = old.cloneNode(true);
      ghost
        .querySelectorAll(":scope > :not(.showpiece,.routeArt)")
        .forEach((el) => el.remove());
      ghost.inert = true;
      ghost.classList.add("outgoing");
      ghost.setAttribute("aria-hidden", "true");
      old.parentElement.querySelector(".outgoing")?.remove();
      old.after(ghost);
      ghost.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 250,
        easing: "ease-out",
        fill: "forwards",
      }).onfinish = () => ghost.remove();
    }
    old.replaceWith(incoming);
  } else {
    for (const s of [".floats", ".turn", ".photo-text"]) {
      const a = old.querySelector(s),
        b = incoming.querySelector(s);
      if (a && b && a.innerHTML !== b.innerHTML) a.replaceWith(b);
      else if (a && !b) a.remove();
      else if (!a && b) old.append(b);
    }
  }
  const ticket = root.querySelector(".ticket"),
    fresh = next.querySelector(".ticket");
  const toggle = ticket.querySelector(".switcher"),
    target = fresh.querySelector(".switcher");
  if (!toggle || !target) ticket.replaceWith(fresh);
  else {
    toggle.className = target.className;
    [...toggle.children].forEach((b, i) =>
      b.setAttribute(
        "aria-pressed",
        target.children[i].getAttribute("aria-pressed"),
      ),
    );
    const body = ticket.querySelector(".ticketBody"),
      content = fresh.querySelector(".ticketBody");
    if (body.dataset.key !== content.dataset.key) body.replaceWith(content);
    if (photoChanged)
      ticket
        .querySelector(".barcode")
        .replaceWith(fresh.querySelector(".barcode"));
  }
  const kit = root.querySelector(".kit"),
    newKit = next.querySelector(".kit");
  if (kit.innerHTML !== newKit.innerHTML) kit.replaceWith(newKit);
  const cards = root.querySelector(".cards"),
    tiles = [...cards.children];
  const before = new Map(
    tiles.map((t) => [t.dataset.id, { t, r: t.getBoundingClientRect() }]),
  );
  const updated = [...next.querySelector(".cards").children].map((b) => {
    const t = before.get(b.dataset.id)?.t;
    if (!t) return b;
    if (t.innerHTML !== b.innerHTML) t.innerHTML = b.innerHTML;
    if (t.className !== b.className) {
      t.className = b.className;
      t.setAttribute("aria-pressed", b.getAttribute("aria-pressed"));
      if (!reduce && b.matches(".picked"))
        t.querySelector(".artwell").animate(
          [
            { transform: "translateY(4px) scale(.93)" },
            { transform: "translateY(-5px) scale(1.04)", offset: 0.6 },
            { transform: "none" },
          ],
          { duration: 440, easing: "ease-out" },
        );
    }
    return t;
  });
  if (
    tiles.length !== updated.length ||
    updated.some((t, i) => t !== tiles[i])
  ) {
    cards.replaceChildren(...updated);
    if (!reduce)
      for (const t of updated) {
        const r = before.get(t.dataset.id)?.r;
        if (!r) continue;
        const end = t.getBoundingClientRect();
        t.animate(
          [
            { translate: r.left - end.left + "px " + (r.top - end.top) + "px" },
            { translate: "0 0" },
          ],
          { duration: 360, easing: "cubic-bezier(.2,.8,.2,1)" },
        );
      }
  }
  if (recover && !focus.isConnected)
    root
      .querySelector('[data-do="' + recover + '"]')
      ?.focus({ preventScroll: true });
}
function pulse(c) {
  const { p, list, active, history, icon, btn, esc, states } = c;
  const days = active.filter((a) => a.demo),
    count = days.reduce((t, a) => t + history(a).length, 0);
  const carriers = [...new Set(active.map((a) => a.carrier))];
  const data = Array.from({ length: 24 }, (_, hour) =>
    days.flatMap((a) =>
      history(a)
        .filter((h) => parseInt(h[2].split(" · ")[1]) === hour)
        .map((h) => [a, h]),
    ),
  );
  const stats = [
    ["Pakker", active.length, "package"],
    ["Underveis", active.filter((a) => a.stage < 3).length, "truck"],
    ["Levert", active.filter((a) => a.stage === 3).length, "package-check"],
    ["Transportører", carriers.length, "layers"],
  ];
  return `<div class="meters">${stats.map(([n, v, s], i) => `<button data-do="${i === 3 ? "nav" : "filter"}" data-i="${i}"><i>${icon(s)}</i><span><small>${n}</small><strong>${v}</strong></span>${icon("arrow-up-right", 16)}</button>`).join("")}</div>
 <div class="analytics"><section class="heat"><div class="strip"><h3>Aktivitet per time</h3><small>Demohistorikk · maks ${Math.max(...data.map((v) => v.length))}/t</small></div><strong>${count} <small>hendelser</small></strong>
 <div class="histogram">${data.map((d, j) => `<button ${d.length ? 'data-do="hour"' : "disabled"} data-i="${j}" title="Kl. ${j} · ${d.length} hendelser" style="--n:${j}">${Array.from({ length: 6 }, (_, k) => `<i class="${k < Math.round((6 * d.length) / Math.max(1, ...data.map((v) => v.length))) ? "fire" : ""}"></i>`).join("")}<label>${j % 3 ? "" : String(j).padStart(2, "0")}</label></button>`).join("")}</div></section>
 <section class="preview"><div class="strip">${tag(p, c)}${btn("details", "arrow-up-right", "Pakkedetaljer")}</div><div class="tiny">${c.map(false)}</div><div class="strip"><b>${states[p.icon]}</b><small>${p.date}</small></div></section></div>
 <div class="ledger">${tools(c)}<div class="tablehead"><span>Avsender</span><span>Sporingsnummer</span><span>Status</span><span>Fremdrift</span><span>Levering</span></div>
 ${list.map((a) => `<button class="entry" data-do="select" data-id="${esc(a.id)}">${tag(a, c)}<span>${esc(a.id)}</span><span>${icon(a.icon, 16)} ${states[a.icon]}</span><span class="segments">${Array.from({ length: 4 }, (_, i) => `<i class="${i <= a.stage ? "full" : ""}"></i>`).join("")}</span><b>${a.date}</b>${icon("chevron-right", 16)}</button>`).join("")}</div>`;
}
export function draw(c) {
  if (!c.p)
    return (
      '<div class="void">' +
      tools(c) +
      '<section class="empty">' +
      c.icon("package-open", 40) +
      '<h2>Ingen pakker her</h2><button class="more" data-do="reset">Nullstill filtre</button></section></div>'
    );
  return { atlas, studio, pulse }[view](c);
}
export function bindMotion(root, reduce) {
  const route = root.querySelector(".course");
  if (route) {
    const len = route.getTotalLength();
    const pts = [0, 0.39, 0.69, 1].map((t) => route.getPointAtLength(len * t));
    const xy = pts[root.querySelectorAll(".tick.lit").length - 1];
    root
      .querySelector(".vehicle")
      .setAttribute("transform", `translate(${xy.x} ${xy.y})`);
  }
  if (reduce || matchMedia("(pointer:coarse)").matches) return;
  for (const tile of root.querySelectorAll(".tile,.vista:not(.outgoing)")) {
    tile.onpointermove = (e) => {
      const r = tile.getBoundingClientRect(),
        x = (e.clientX - r.left) / r.width - 0.5,
        y = (e.clientY - r.top) / r.height - 0.5;
      tile.style.setProperty("--x", x.toFixed(3));
      tile.style.setProperty("--y", y.toFixed(3));
    };
    tile.onpointerleave = () => {
      tile.style.removeProperty("--x");
      tile.style.removeProperty("--y");
    };
  }
}
