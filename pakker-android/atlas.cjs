const { feature, mesh } = require("topojson-client");
const us = require("us-atlas/states-10m.json"),
  world = require("world-atlas/countries-50m.json");
const xy = ([x, y]) => [Math.round((x + 130) * 76), Math.round((55 - y) * 100)];
function path(line, closed = false) {
  let points = [],
    last;
  for (const p of line) {
    const next = xy(p);
    if (!last || Math.hypot(next[0] - last[0], next[1] - last[1]) > 8) {
      points.push(next.join(" "));
      last = next;
    }
  }
  return points.length < (closed ? 3 : 2)
    ? ""
    : "M" + points.join("L") + (closed ? "Z" : "");
}
function land(t, obj, keep) {
  return feature(t, obj)
    .features.filter(keep)
    .flatMap((f) =>
      f.geometry.type === "Polygon"
        ? [f.geometry.coordinates]
        : f.geometry.coordinates,
    )
    .filter((poly) =>
      poly[0].some(([x, y]) => x > -134 && x < -60 && y > 14 && y < 57),
    )
    .map((poly) => poly.map((r) => path(r, true)).join(""))
    .join("");
}
const neighbors = land(world, world.objects.countries, (f) => f.id !== "840");
const nation = land(us, us.objects.nation, () => true);
const borders = mesh(us, us.objects.states, (a, b) => a !== b)
  .coordinates.map((l) => path(l))
  .join("");
require("fs").writeFileSync(
  "assets/atlas.json",
  JSON.stringify({ neighbors, nation, borders }),
);
// Northern Europe for the offline demo route, in the same projection.
const european = feature(world, world.objects.countries)
  .features.flatMap((f) =>
    f.geometry.type === "Polygon"
      ? [f.geometry.coordinates]
      : f.geometry.coordinates,
  )
  .filter((poly) =>
    poly[0].some(([x, y]) => x > -12 && x < 32 && y > 43 && y < 74),
  )
  .map((poly) => poly.map((r) => path(r, true)).join(""))
  .join("");
require("fs").writeFileSync(
  "assets/europe.json",
  JSON.stringify({ land: european }),
);
