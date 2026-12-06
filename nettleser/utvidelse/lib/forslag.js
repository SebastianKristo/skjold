// Forslagene under søkefeltet på ny fane, som hos Google: tidligere søk og besøkte sider (klokke), så Googles forslag (lupe).
// Ren logikk uten nettleser-API, så den kan testes.

export const GOOGLE_FORSLAG = "https://www.google.com/complete/search?client=chrome&hl=nb&ie=utf-8&oe=utf-8&q=";
export const MAKS_HUSKET = 50;

// Svar fra Google (client=chrome): ["spørsmål", [forslag…], [beskrivelser…], [], {"google:suggesttype": […],
// "google:suggestdetail": [{t: tittel, a: beskrivelse, i: bilde}, …]}]. Kjente ting (som NRK) er «ENTITY» med bilde.
export function tolkGoogle(svar) {
  if (!Array.isArray(svar) || !Array.isArray(svar[1])) return [];
  const ekstra = (svar[4] && typeof svar[4] === "object") ? svar[4] : {};
  const typer = Array.isArray(ekstra["google:suggesttype"]) ? ekstra["google:suggesttype"] : [];
  const detaljer = Array.isArray(ekstra["google:suggestdetail"]) ? ekstra["google:suggestdetail"] : [];
  const ut = [];
  svar[1].forEach((s, i) => {
    if (typeof s !== "string" || !s.trim()) return;
    if (typer[i] && typer[i] !== "QUERY" && typer[i] !== "ENTITY") return;   // ikke adresser o.l.
    const d = detaljer[i] && typeof detaljer[i] === "object" ? detaljer[i] : {};
    const f = { tekst: s.trim() };
    if (typer[i] === "ENTITY") {
      f.tittel = typeof d.t === "string" && d.t.trim() ? d.t.trim() : f.tekst;
      if (typeof d.a === "string" && d.a.trim()) f.beskrivelse = d.a.trim();
      if (typeof d.i === "string" && /^https:\/\//.test(d.i)) f.bilde = d.i;
    }
    ut.push(f);
  });
  return ut;
}

const lik = (a, b) => a.toLocaleLowerCase("nb") === b.toLocaleLowerCase("nb");
const passer = (tekst, q) => tekst.toLocaleLowerCase("nb").includes(q.toLocaleLowerCase("nb"));

// q: det som står i feltet. tidligere: egne søk, nyeste først. sider: [{url, title}] fra historikken.
// Tomt felt: bare de siste søkene. Ellers: opptil 3 tidligere søk, 2 sider og resten fra Google (maks 10 i alt).
// Kjente ting fra Google (type «ting») har tittel, beskrivelse og bilde.
export function slaSammen({ q = "", tidligere = [], sider = [], google = [], maks = 10 }) {
  const ut = [];
  const har = (t) => ut.some((x) => x.type !== "side" && lik(x.tekst, t));
  q = q.trim();
  if (!q) {
    for (const t of tidligere.slice(0, maks)) ut.push({ type: "tidligere", tekst: t });
    return ut;
  }
  for (const t of tidligere) {
    if (ut.length >= 3) break;
    if (passer(t, q) && !lik(t, q) && !har(t)) ut.push({ type: "tidligere", tekst: t });
  }
  let n = 0;
  for (const s of sider) {
    if (n >= 2) break;
    if (!s || !/^https?:/.test(s.url || "")) continue;
    if (ut.some((x) => x.url === s.url)) continue;
    ut.push({ type: "side", tekst: s.title || s.url, url: s.url });
    n++;
  }
  for (const g of google) {
    if (ut.length >= maks) break;
    const t = typeof g === "string" ? g : g.tekst;
    if (har(t)) continue;
    if (g && g.tittel) ut.push({ type: "ting", tekst: t, tittel: g.tittel, beskrivelse: g.beskrivelse, bilde: g.bilde });
    else ut.push({ type: "forslag", tekst: t });
  }
  return ut.slice(0, maks);
}

// Legger et søk først i listen over tidligere søk, uten dubletter.
export function husk(liste, q, maks = MAKS_HUSKET) {
  q = (q || "").trim();
  if (!q) return liste || [];
  return [q, ...(liste || []).filter((t) => !lik(t, q))].slice(0, maks);
}

export function glem(liste, q) {
  return (liste || []).filter((t) => !lik(t, q));
}
