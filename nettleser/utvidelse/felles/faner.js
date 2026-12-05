// Viser «Faner på andre enheter». Brukes av startsiden og popupen.
// Titler og adresser kommer fra andre enheter: alt settes som tekst, aldri som HTML.

export function tidSiden(t) {
  if (!t) return "";
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return "nå nettopp";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min siden`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} t siden`;
  return new Date(t).toLocaleDateString("nb-NO", { day: "numeric", month: "short" });
}

function vert(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

function el(tag, klasse, tekst) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (tekst !== undefined) e.textContent = tekst;
  return e;
}

export function visEnheter(rot, enheter, apne) {
  rot.replaceChildren();
  for (const enhet of enheter) {
    const boks = el("div", "enhet");
    const h = el("h3", null, enhet.navn);
    h.append(el("span", null, tidSiden(enhet.t)));
    boks.append(h);
    const ul = el("ul");
    for (const f of enhet.faner) {
      if (!/^https?:\/\//i.test(f.url)) continue;
      const li = el("li");
      const a = el("a");
      a.href = f.url;
      a.title = f.url;
      a.append(el("span", "tittel", f.tittel || f.url), el("span", "vert", vert(f.url)));
      a.addEventListener("click", (e) => { e.preventDefault(); apne(f.url); });
      li.append(a);
      ul.append(li);
    }
    boks.append(ul);
    rot.append(boks);
  }
}
