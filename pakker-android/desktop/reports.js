const fmt = new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 3 });
export const kg = (n) => (n == null ? "Ukjent" : fmt.format(n) + " kg");

const date = (n, opts) => new Date(n).toLocaleDateString("nb-NO", opts);
const month = (n) =>
  n ? date(n, { month: "long", year: "numeric" }) : "Ukjent dato";
const sum = (rows) => rows.reduce((s, a) => s + (a.weight ?? 0), 0);
const total = (rows) =>
  rows.some((a) => a.weight != null) ? kg(sum(rows)) : "–";
const filters = {
  source: "all",
  period: "0",
  flow: "all",
  metric: "weight",
  order: "recent",
  carrier: "",
};
export function resetReport() {
  Object.assign(filters, {
    carrier: "",
    flow: "all",
    period: "0",
    source: "all",
  });
}
export function reportFilter(name, value) {
  filters[name] = value;
}
export function report({ rows, archive, esc, icon, logo, states, examples }) {
  const { flow, period, metric, order, source, carrier } = filters;
  const now = new Date();
  const start = (i) =>
    new Date(now.getFullYear(), now.getMonth() - i, 1).getTime();
  const carriers = [...new Set(rows.map((a) => a.carrier))].sort();
  const data = rows.filter(
    (a) =>
      (source === "all" || !a.demo) &&
      (!+period || a.created >= start(+period - 1)) &&
      (flow === "all" || a.sent === (flow === "out")) &&
      (!archive || !carrier || a.carrier === carrier),
  );
  const select = (key, label, options) =>
    '<select data-report="' +
    key +
    '" aria-label="' +
    label +
    '">' +
    options
      .map(
        ([v, l]) =>
          `<option value="${esc(v)}" ${filters[key] === v ? "selected" : ""}>${esc(l)}</option>`,
      )
      .join("") +
    "</select>";
  const bar = `<div class="reportTools">${select(
    "period",
    "Registreringsperiode",
    [
      ["0", "Hele perioden"],
      ["1", "Denne måneden"],
      ["3", "Siste 3 måneder"],
      ["6", "Siste 6 måneder"],
      ["12", "Siste 12 måneder"],
    ],
  )}
 ${select("flow", "Retning", [
   ["all", "Begge retninger"],
   ["in", "Til meg"],
   ["out", "Fra meg"],
 ])}
 ${
   examples
     ? select("source", "Datakilde", [
         ["all", "Inkluder demo"],
         ["own", "Kun egne pakker"],
       ])
     : ""
 }
 ${
   archive
     ? select("carrier", "Transportør", [
         ["", "Alle transportører"],
         ...[...new Set([...carriers, ...(carrier ? [carrier] : [])])].map(
           (n) => [n, n],
         ),
       ]) +
       select("order", "Sortering", [
         ["recent", "Nyeste først"],
         ["heavy", "Tyngste først"],
         ["old", "Eldste først"],
       ])
     : ""
 }
 <button data-do="download" ${data.length ? "" : "disabled"}>${icon("download", 16)}Eksporter CSV</button></div>`;
  const known = data
    .filter((a) => a.weight != null)
    .sort((a, b) => b.weight - a.weight);
  const sent = data.filter((a) => a.sent),
    incoming = data.filter((a) => !a.sent),
    received = incoming.filter((a) => a.stage === 3);
  const delivered = data.filter((a) => a.stage === 3).length;
  const stat = (title, value, subtitle, glyph) =>
    `<div class="figure"><span>${icon(glyph, 17)}${title}</span><strong>${value}</strong><small>${subtitle}</small></div>`;
  const coverage = known.length + " av " + data.length + " med vekt";
  const sub = archive ? "Pakker i arkivet" : "Pakker registrert";
  const figures = `<div class="figures">${stat(sub, data.length, delivered + " levert", "package")}${stat("Samlet vekt", total(data), coverage, "weight")}${stat("Sendt", sent.length, total(sent), "send")}${stat("Mottatt", received.length, total(received), "package-check")}</div>`;
  let html = bar;
  if (!data.length)
    html +=
      '<section class="empty">' +
      icon("package-open", 40) +
      '<h2>Ingen pakker i utvalget</h2><button class="more" data-do="reportReset">Nullstill søk og filtre</button></section>';
  else if (archive) {
    data.sort((a, b) =>
      order === "heavy"
        ? (b.weight ?? -1) - (a.weight ?? -1)
        : ((b.created || 0) - (a.created || 0)) * (order === "old" ? -1 : 1),
    );
    let last = "";
    html +=
      figures +
      '<section class="ledger">' +
      data
        .map((a) => {
          const m = month(a.created),
            head = last !== m && order !== "heavy" ? `<h3>${m}</h3>` : "";
          last = m;
          return (
            head +
            `<button class="record" data-do="details" data-id="${esc(a.id)}">${logo(a)}<span><strong>${esc(a.name)}${a.star ? " ★" : ""}</strong><small>${esc(a.carrier)} · ${esc(a.id)}</small></span><span>${a.sent ? "Fra meg" : "Til meg"}<small>${a.created ? date(a.created) : "Ukjent dato"}</small></span><span>${states[a.icon]}<small>${a.demo ? "Demo" : "Egen pakke"}</small></span><b>${kg(a.weight)}</b>${icon("chevron-right", 17)}</button>`
          );
        })
        .join("") +
      "</section>";
  } else {
    const groups = new Map();
    for (const a of data) {
      if (!groups.has(a.carrier)) groups.set(a.carrier, []);
      groups.get(a.carrier).push(a);
    }
    const byWeight = metric === "weight";
    const buckets = Array.from(
      { length: Math.min(+period || 6, 6) },
      (_, i) => {
        const n = Math.min(+period || 6, 6) - i - 1,
          items = data.filter(
            (a) => a.created >= start(n) && a.created < start(n - 1),
          );
        const value = (rows) => (byWeight ? sum(rows) : rows.length);
        return {
          items,
          key: start(n),
          label: date(start(n), { month: "short" }),
          out: value(items.filter((a) => a.sent)),
          into: value(items.filter((a) => !a.sent)),
        };
      },
    );
    const max = Math.max(0.001, ...buckets.map((b) => b.out + b.into));
    const top = known[0];
    const done = [...sent, ...received];
    html +=
      figures +
      `<div class="reportGrid"><section class="activityChart"><div class="strip"><h2>Pakkeaktivitet</h2>${select(
        "metric",
        "Måleenhet",
        [
          ["weight", "Vekt i kg"],
          ["count", "Antall"],
        ],
      )}</div>
 <small>Registrert per måned · ${buckets.length === 1 ? "denne måneden" : "siste " + buckets.length + " måneder"}</small>
 <div class="bars">${buckets.map(({ items, key, label, out, into }, i) => `<button data-do="month" data-i="${key}" ${items.length ? "" : "disabled"} style="--n:${i}" title="Til meg ${byWeight ? kg(into) : into} · Fra meg ${byWeight ? kg(out) : out}"><b>${byWeight && items.length && !items.some((a) => a.weight != null) ? "–" : fmt.format(out + into)}</b><div style="height:${(150 * (out + into)) / max}px"><span style="height:${(100 * out) / (out + into || 1)}%"></span></div><small>${label}</small></button>`).join("")}</div>
 <div class="legend"><span>Til meg</span><span>Fra meg</span></div></section>
 <section class="mass"><small>Sendt og mottatt</small><strong>${total(done)}</strong><p>${done.length} ${done.length === 1 ? "pakke" : "pakker"} · ${done.filter((a) => a.weight != null).length} med kjent vekt</p>
 ${top ? `<div>Tyngste registrerte pakke<b>${esc(top.name)} · ${kg(top.weight)}</b></div><div>Gjennomsnittsvekt<b>${kg(Number((sum(known) / known.length).toFixed(2)))}</b></div>` : "<p>Legg til vekt ved registrering for å se gjennomsnittet.</p>"}</section>
 <section class="ranking"><h2>Transportører</h2><small>Sortert etter antall pakker</small>${[
   ...groups,
 ]
   .sort((a, b) => b[1].length - a[1].length)
   .map(
     ([k, v]) =>
       `<button data-do="carrier" data-name="${esc(k)}"><b>${esc(k)}</b><span><i style="width:${(100 * v.length) / data.length}%"></i></span><strong>${v.length}</strong><small>${total(v)}</small></button>`,
   )
   .join("")}</section>
 <section class="outcomes"><h2>Leveringsstatus</h2><div class="donut" style="--value:${(delivered / data.length) * 100}%"><div><strong>${Math.round((100 * delivered) / data.length)} %</strong>levert</div></div><div class="facts"><div>Levert<b>${delivered}</b></div><div>Venter på levering<b>${data.length - delivered}</b></div></div></section></div>
 <p class="explain">Inkluderer arkiverte pakker. Vekttallene bygger på kjente vekter. «Sendt og mottatt» utelater pakker på vei til deg. ${data.some((a) => !a.created) ? "Pakker uten registreringsdato er utelatt fra diagrammet." : ""}</p>`;
  }
  return { data, html: '<div class="reports">' + html + "</div>" };
}
