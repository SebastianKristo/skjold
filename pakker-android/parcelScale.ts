// Centimetres in a cabinet projection. Only depth is foreshortened.
// Fit the whole scene, never the carton or the person independently.
export function comparisonLayout(
  cm: readonly number[],
  weight?: number,
  side = false,
) {
  if (cm.length !== 3 || cm.some((v) => !Number.isFinite(v) || v <= 0))
    return null;
  const [length, breadth, h] = cm,
    w = side ? breadth : length,
    d = side ? length : breadth;
  const dx = d * 0.42,
    dy = d * 0.24;
  const carry =
    Math.max(length, breadth) <= 48 && h + dy <= 43 && (weight ?? 0) <= 12;
  const x = carry ? 10 - w / 2 : 39,
    y = (carry ? 78 : 170) - h;
  const right = x + w + dx;
  const top = Math.min(0, y - dy);
  const unit = Math.max(1, (right + 95) / 310, (170 - top) / 180);
  const left = -91 * unit,
    end = Math.max(111 * unit, right + 50 * unit);
  return {
    w,
    h,
    dx,
    dy,
    x,
    y,
    carry,
    unit,
    viewBox: [left, top - 33 * unit, end - left, 170 - top + 46 * unit].join(
      " ",
    ),
  };
}

export function comparisonSvg(
  cm: readonly number[],
  weight?: number,
  dark = false,
  side = false,
) {
  const layout = comparisonLayout(cm, weight, side);
  if (!layout) return "";
  const { w, h, dx, dy, x, y, carry, unit: u, viewBox } = layout;
  const ink = dark ? "#f5f3ee" : "#383738",
    line = dark ? "#96999e" : "#79797b";
  const tape = Math.min(5, w * 0.19),
    label = Math.min(13, w * 0.33, h * 1.24);
  const labelX = w - label - w * 0.08,
    labelY = h * 0.62 - label * 0.34;
  const kg =
    weight && Number.isFinite(weight) && weight > 0
      ? String(weight).replace(".", ",") + " kg"
      : "";
  const arm = carry ? Math.min(10, w * 0.28) : 0;
  const flagX = carry ? 57 : Math.max(38 * u, x + (w + dx) / 2);
  const flagY = carry ? 103 : y - dy - 18 * u;
  const badge = Math.max(55, kg.length * 6.5 + 14);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" fill="none">
 <g stroke="${line}" stroke-width="${u * 0.8}">
 <path d="M${-45 * u} 0V170M${-50 * u} 0H-15M${-50 * u} 170H${carry ? 42 : x + w + dx + 4}"/>
 <path stroke-dasharray="2 3" d="M-15 0H24"/>
 ${Array.from({ length: 16 }, (_, i) => `<path d="M${-45 * u} ${(i + 1) * 10}h${(i % 5 === 4 ? 6 : 3) * u}"/>`).join("")}
 </g>
 <g transform="translate(0 0) scale(${u})"><text x="0" y="-9" font-size="11" text-anchor="middle" font-weight="700" fill="${ink}">170 cm</text></g>
 <ellipse cx="1" cy="170" rx="37" ry="3.7" fill="#090f21" opacity=".15"/>
 <g stroke-linejoin="round" stroke-linecap="round">
 <!-- Shoes, cuffs and work trousers -->
 <path fill="#fff7e8" d="M-17 158h11l3 9q1 3-3 3h-20q-3-4 3-6zM7 158h11l3 4 9 4q2 4-2 4H7z"/>
 <path stroke="#182832" stroke-width="1.4" d="M-25 168h21m12 0h21"/>
 <path fill="#f65e28" d="M-17 159h10l1 4h-15zm25 0h9l6 4H9z"/>
 <path fill="#233548" d="M-17 78h35l3 41-2 41H6l-5-56-3 21-3 35h-14l-2-43z"/>
 <path fill="#314c60" d="M-17 85l13 2-6 69h-8l-2-38zm22 6h12l2 31-2 35h-5z"/>
 <path stroke="#49657a" stroke-width="1.3" d="M-18 110h10l-1 8h-9zm12 45h-12m26 0h10"/>
 <!-- Neck, face and cap -->
 <path fill="#bd603e" d="M-7 18h12l1 14-12 2z"/>
 <path fill="#ffb581" d="M-11 10L7 6l2 7 3 4-3 1q0 9-7 8l-8-4-4-6z"/>
 <path fill="#37212a" d="M-11 9h18l-9 5v4l-4-1-1 5q-7-2-4-13Z"/>
 <circle fill="#ffb581" cx="-4" cy="17" r="2.5"/>
 <circle fill="#34232e" cx="5.6" cy="14.2" r="1"/>
 <path fill="#f45120" d="M-12 11Q-12 0-2 0Q7 0 8 9l-5 2z"/>
 <path fill="#ff8950" d="M-4 9Q-4 1 0 1Q6 2 8 9Z"/>
 <path fill="#a6371b" d="M-5 10L11 8q10 3 0 4H-6z"/>
 <!-- Jacket -->
 <path fill="#ab371f" d="M12 31Q25 32 26 46L29 65l-9 8-10-20Z"/>
 <path fill="#ff692f" d="M-18 36L-7 28l10 3 6-2 10 6 2 46Q6 87-20 82Z"/>
 <path fill="#ffe9ce" d="M-6 29L3 31l6-2-3 18z"/>
 <path fill="#ed481b" d="M-6 29l-8-6q-9 4-4 14l22 6zm13 9 1-11 6 1-1 8z"/>
 <path stroke="#a23118" stroke-width="1.2" d="M6 45v36m-19-5 7-6"/>
 <path fill="#ffe1bf" d="M-19 54l38-2v3l-38 2Z"/>
 <path fill="white" d="M-10 46h8v5h-8z"/>
 <path fill="#ff6329" d="M-16 34q-8-1-10 12l-3 24 11 3 8-27z"/>
 <path stroke="#d44520" stroke-width="1.6" d="M-14 48l-4 17"/>
 ${carry ? `<path stroke="#b73b20" stroke-width="11" d="M24 62L${11 + arm} 78"/>` : `<path stroke="#d74923" stroke-width="11" d="M23 56l3 25"/><path stroke="#ffae78" stroke-width="7" d="M26 86v6m-49-8-1 7"/><path stroke="#fa5924" stroke-width="12" d="M-23 65v17"/>`}
 </g>
 <!-- The front is exactly w by h, including very thin envelopes. -->
 <g transform="translate(${x} ${y})">
 <path fill="#fcd197" d="M0 0l${dx} ${-dy}h${w}L${w} 0Z"/>
 <path fill="#b46b35" d="M${w} 0l${dx} ${-dy}v${h}l${-dx} ${dy}Z"/>
 <rect width="${w}" height="${h}" fill="#e89b50"/>
 <path fill="#ffe5b3" d="M${(w - tape) / 2} 0l${dx} ${-dy}h${tape}l${-dx} ${dy}v${Math.min(h * 0.35, 6)}h${-tape}Z"/>
 <g transform="translate(${labelX} ${labelY}) scale(${label / 12})">
 <rect width="12" height="8" rx=".6" fill="#fff9e9"/>
 <path stroke="#544137" stroke-width=".6" d="M1 2h6M1 3h4M1 4v3m1-3v3m2-3v3m1-3v3m1-3v3m2-3v3m1-3v3m2-3v3"/>
 </g></g>
 ${carry ? `<g stroke-linecap="round"><path d="M-23 68Q-23 77 ${4 - arm} 79" stroke="#fa6126" stroke-width="12"/><path d="M${4 - arm} 79l7-1m${2 * arm + 4} 0h-5" stroke="#ffb581" stroke-width="5.5"/></g>` : ""}
 ${
   kg
     ? `<path stroke="${line}" d="${carry ? `M${x + w * 0.84} 81v10h${flagX - x - w * 0.84}v6` : `M${flagX} ${flagY}V${y - dy * 0.5}`}"/>
 <g transform="translate(${flagX} ${flagY}) scale(${u})"><rect x="${-badge / 2}" y="-10" width="${badge}" height="20" rx="10" fill="${dark ? "#ffb189" : "#ffdfc7"}"/><text text-anchor="middle" y="3.6" font-size="10.6" font-weight="bold" fill="#65250e">${kg}</text></g>`
     : ""
 }
 </svg>`;
}
