// Illustrative Oslo demo geography. All locations and legs are examples.
const places = [
  ["Lillestrøm", 429, 74],
  ["Lørenskog", 355, 135],
  ["Alnabru", 257, 122],
  ["Oslo", 159, 183],
];
export function city(p, at, icon, zoom = 1) {
  const [name, x, y] = places[at];
  const road = [
    "M429 74Q391 75 385 106T355 135",
    "M355 135C317 155 303 107 257 122",
    "M257 122Q227 129 213 156T159 183",
  ];
  let seed = 88;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let streets = "";
  for (let j = 0; j < 46; j++) {
    const x = rand() * 530 - 30,
      y = rand() * 320 - 20;
    streets +=
      '<g transform="translate(' +
      x +
      " " +
      y +
      ") rotate(" +
      (rand() * 75 - 25) +
      ')"><path d="M-36 -20H42V27H-36Z M-36 -11H42M-36 0H42M-36 12H42M-20 -20V27M-8 -20V27M8 -20V27M22 -20V27"/></g>';
  }
  return `<svg class="city" viewBox="${((480 - 480 / zoom) * x) / 480} ${((280 - 280 / zoom) * y) / 280} ${480 / zoom} ${280 / zoom}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustrert rute ved ${name}">
<rect width="480" height="280" fill="#f1f1ec"/>
<g stroke="#fff" stroke-width="1.4" fill="none">${streets}</g>
<path fill="#c5e4c5" d="M0 0h394l-25 23-33 2-13 25-27-5-20 18-37-16-26 14-20-15-29 21-24-7-33 35-31-13-16 44-34-6-26 26ZM201 280l19-48 22 2 13-45 31-36 39 25 12 29 35-5 61 78M480 149l-35 10-15 62 50-8"/>
<path fill="#d8ead1" d="M0 88l20-22 32 6 30-24 28 20-34 14-16 44-34-6-26 26M279 280l21-40-12-30 12-27 54 60 32-30 51 67M157 0l66 51 33-27 78 7 38-31"/>
<path fill="#98cdfc" d="M0 203l54 14 22-21 7 5-12 11 23 14 18-26-9-10 12-22 9 14-3 12 17-12 7 15 11-8 2 13 14-7 13 5-11 28 16 52H0ZM174 94q6-15 20-14l7 4-12 15-8-5ZM480 44l-37 39 17 18-32 13-14 70-12 23 12 7 9-47 15-47 36-14-15-27 21-10Z"/>
<path fill="#dbedd8" d="M144 224l12-15 11 7-15 8M134 235l11-5 6 12-14 4M112 251l21-1-16 10"/>
<g fill="none" stroke-linecap="round">${["#d8d8cc", "white"].map((c, i) => `<path stroke="${c}" stroke-width="${i ? 3 : 5}" d="M0 181Q65 177 125 150T185 170T204 280M0 238Q55 188 104 171C154 141 70 111 180 122S245 89 271 0M102 0Q93 76 132 92T150 176M473 0Q420 45 430 75T476 142M339 0Q380 73 336 115T350 280M160 183Q228 186 268 117T388 70L480 60M9 141Q40 176 89 144T169 171M310 280Q222 212 242 168T177 130Q125 107 119 178M208 0Q240 87 192 133L171 188M79 33Q78 128 30 205"/>`).join("")}
<path stroke="white" stroke-width="8" d="${road.join("")}"/>
<path stroke="#165dff" stroke-width="4.5" d="${road.slice(0, at).join("")}"/>
<path stroke="#165dff" stroke-dasharray="5 7" stroke-width="3.5" d="${road.slice(at).join("")}"/></g>
<g fill="#52647b" font-size="12" font-weight="700" text-anchor="middle" stroke="#ffffffcc" stroke-width="3" paint-order="stroke">
<text x="71" y="163">Bærum</text><text x="138" y="86">Holmenkollen</text><text x="289" y="66">Grorud</text><text x="335" y="215">Lørenskog</text><text x="209" y="249">Nordstrand</text><text x="390" y="49">Lillestrøm</text><text x="151" y="161" font-size="21" font-weight="800" fill="#263958">Oslo</text></g>
${places.map(([n, a, b], i) => (i === at ? "" : `<circle cx="${a}" cy="${b}" r="${i === 3 ? 8 : 5}" fill="white" stroke="#155aff" stroke-width="3"/>`)).join("")}
<g transform="translate(${x} ${y})"><circle r="36" fill="#145aff" opacity=".14" class="pulse"/><circle r="23" fill="#155aff" stroke="white" stroke-width="3"/><g transform="translate(-12 -12)" color="white">${icon(at === p.stage ? p.icon : "package")}</g></g></svg>`;
}
