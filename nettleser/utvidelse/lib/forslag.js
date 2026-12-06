// Forslagene under søkefeltet på ny fane, som hos Google: tidligere søk og besøkte sider (klokke), så Googles forslag (lupe).
// Ren logikk uten nettleser-API, så den kan testes.

export const GOOGLE_FORSLAG = "https://www.google.com/complete/search?client=firefox&hl=nb&ie=utf-8&oe=utf-8&q=";
export const MAKS_HUSKET = 50;

// Svar fra Google: ["spørsmål", ["forslag 1", "forslag 2", …], …]
export function tolkGoogle(svar) {
  if (!Array.isArray(svar) || !Array.isArray(svar[1])) return [];
  return svar[1].filter((s) => typeof s === "string" && s.trim()).map((s) => s.trim());
}

const lik = (a, b) => a.toLocaleLowerCase("nb") === b.toLocaleLowerCase("nb");
const passer = (tekst, q) => tekst.toLocaleLowerCase("nb").includes(q.toLocaleLowerCase("nb"));

// q: det som står i feltet. tidligere: egne søk, nyeste først. sider: [{url, title}] fra historikken.
// Tomt felt: bare de siste søkene. Ellers: opptil 3 tidligere søk, 2 sider og resten fra Google.
export function slaSammen({ q = "", tidligere = [], sider = [], google = [], maks = 8 }) {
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
    if (!har(g)) ut.push({ type: "forslag", tekst: g });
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
