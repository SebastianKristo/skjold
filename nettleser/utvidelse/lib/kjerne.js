// Ren logikk for synken i Skjold Bifrost: nøkkel, koding av blokker og fletting.
// Ingen nettleser-API her, bare WebCrypto og CompressionStream. Da kan Node teste filen (test/).
// Følger nettleser/docs/KONTRAKT.md. Endres kontrakten, endres denne filen og testene.

export const SKY_STANDARD = "https://hjem.skjold-lab.com";
export const RUNDER = 310000;
export const MAKS_DATA = 400000;
export const MAKS_HISTORIKK = 3000;

// De faste rotmappene for bokmerker, med stabile navn som alle utgavene bruker.
// Firefox har id-er som «toolbar_____». Chromium har «1» (bokmerkelinjen), «2» (andre) og «3» (mobil).
export const ROTER = {
  "toolbar_____": "Verktøylinje",
  "menu________": "Meny",
  "unfiled_____": "Andre",
  "mobile______": "Andre",
  "1": "Verktøylinje",
  "2": "Andre",
  "3": "Andre",
};
// Motsatt vei: hvilken rot et navn hører til når vi legger til bokmerker (Firefox).
export const ROT_FOR_NAVN = {
  "Verktøylinje": "toolbar_____",
  "Meny": "menu________",
  "Andre": "unfiled_____",
};

// Rotmappene som finnes i treet fra getTree(): { navn: id } og alle rot-id-ene.
// Chromium har ingen «Meny». Da havner de bokmerkene i «Andre».
export function rotMapper(tre) {
  const rot = Array.isArray(tre) ? tre[0] : tre;
  const navn = {}, ider = new Set();
  for (const r of (rot && rot.children) || []) {
    ider.add(r.id);
    const n = ROTER[r.id];
    if (n && !(n in navn) && r.id !== "mobile______" && r.id !== "3") navn[n] = r.id;
  }
  if (!navn.Meny && navn.Andre) navn.Meny = navn.Andre;
  return { navn, ider };
}

const tekst = new TextEncoder();
const fraTekst = new TextDecoder();

// ---------- base64url ----------

export function tilBase64url(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fraBase64url(str) {
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const s = atob(b64);
  const ut = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) ut[i] = s.charCodeAt(i);
  return ut;
}

// ---------- nøkkel ----------

// Saltet: "skjold-nettleser|" + e-post i små bokstaver. Synkfrasen brukes som den er.
export function salt(epost) {
  return "skjold-nettleser|" + String(epost).toLowerCase();
}

// PBKDF2-SHA256, 310 000 runder, 256 bit. Gir rå nøkkelbytes (det eneste som lagres).
export async function utledNokkel(synkfrase, epost, runder = RUNDER) {
  const grunn = await crypto.subtle.importKey("raw", tekst.encode(synkfrase), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: tekst.encode(salt(epost)), iterations: runder },
    grunn,
    256,
  );
  return new Uint8Array(bits);
}

export function importerNokkel(raa) {
  return crypto.subtle.importKey("raw", raa, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

// ---------- gzip ----------

async function strom(bytes, transform) {
  const s = new Blob([bytes]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(s).arrayBuffer());
}
export const gzip = (bytes) => strom(bytes, new CompressionStream("gzip"));
export const gunzip = (bytes) => strom(bytes, new DecompressionStream("gzip"));

// ---------- blokker ----------

// JSON → gzip → AES-GCM (12 byte tilfeldig IV) → base64url(iv ‖ chiffertekst).
export async function kodBlokk(obj, nokkel) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const pakket = await gzip(tekst.encode(JSON.stringify(obj)));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, nokkel, pakket));
  const alt = new Uint8Array(12 + ct.length);
  alt.set(iv, 0);
  alt.set(ct, 12);
  return tilBase64url(alt);
}

// Kaster feil hvis nøkkelen er feil (AES-GCM sjekker selv).
export async function dekodBlokk(data, nokkel) {
  const alt = fraBase64url(data);
  if (alt.length < 13) throw new Error("Blokken er for kort");
  const klar = await crypto.subtle.decrypt({ name: "AES-GCM", iv: alt.subarray(0, 12) }, nokkel, alt.subarray(12));
  return JSON.parse(fraTekst.decode(await gunzip(new Uint8Array(klar))));
}

// ---------- bokmerker ----------

export const bokmerkeNokkel = (p) => p.sti.join("/") + "\n" + p.url;

// Gjør treet fra browser.bookmarks.getTree() om til en flat liste med sti.
// Skillelinjer og «place:»-spørringer synkes ikke. `id` og `forelder` er med lokalt, men sendes ikke.
export function flatBokmerker(tre) {
  const ut = [];
  const rot = Array.isArray(tre) ? tre[0] : tre;
  const gaa = (node, sti) => {
    for (const barn of node.children || []) {
      if (barn.type === "separator") continue;
      if (barn.url) {
        if (barn.url.startsWith("place:")) continue;
        ut.push({ sti, tittel: barn.title || "", url: barn.url, lagt: barn.dateAdded || 0, id: barn.id, forelder: barn.parentId });
      } else if (barn.children) {
        gaa(barn, [...sti, barn.title || ""]);
      }
    }
  };
  for (const r of (rot && rot.children) || []) {
    const navn = ROTER[r.id];
    if (navn) gaa(r, [navn]);
  }
  return ut;
}

const rens = (p) => ({ sti: p.sti, tittel: p.tittel, url: p.url, lagt: p.lagt || 0 });

// Tre veier: lokalt, Cloud (sky) og forrige synk (base).
// Lagt til på én side → med. Slettet på én side (fantes i base) → ute.
// Tittel: finnes posten begge steder, vinner siden som har endret tittelen siden forrige synk.
export function flettBokmerker(lokal, sky, base) {
  const L = new Map(), S = new Map(), B = new Map();
  for (const p of lokal || []) if (!L.has(bokmerkeNokkel(p))) L.set(bokmerkeNokkel(p), p);
  for (const p of sky || []) if (!S.has(bokmerkeNokkel(p))) S.set(bokmerkeNokkel(p), p);
  for (const p of base || []) B.set(bokmerkeNokkel(p), p);

  const ut = [];
  for (const [k, l] of L) {
    const s = S.get(k);
    if (s) {
      const b = B.get(k);
      const lokalEndret = !b || l.tittel !== b.tittel;
      ut.push(rens(lokalEndret ? l : s));
    } else if (!B.has(k)) {
      ut.push(rens(l)); // lagt til her
    } // ellers slettet i Cloud
  }
  for (const [k, s] of S) {
    if (L.has(k)) continue;
    if (!B.has(k)) ut.push(rens(s)); // lagt til et annet sted
    // ellers slettet her
  }
  return ut;
}

// Hva som må gjøres lokalt for at lokalt skal bli lik `flettet`.
export function bokmerkeEndringer(lokal, flettet) {
  const L = new Map(), F = new Map();
  for (const p of lokal) {
    const k = bokmerkeNokkel(p);
    if (!L.has(k)) L.set(k, []);
    L.get(k).push(p);
  }
  for (const p of flettet) F.set(bokmerkeNokkel(p), p);
  const leggTil = [], fjern = [], nyTittel = [];
  for (const [k, p] of F) {
    const her = L.get(k);
    if (!her) leggTil.push(p);
    else if (her[0].tittel !== p.tittel) nyTittel.push({ id: her[0].id, tittel: p.tittel });
  }
  for (const [k, liste] of L) if (!F.has(k)) for (const p of liste) fjern.push(p);
  return { leggTil, fjern, nyTittel };
}

// Samme nøkler og titler? Da trenger vi ikke laste opp på nytt.
export function sammeBokmerker(a, b) {
  if ((a || []).length !== (b || []).length) return false;
  const m = new Map((a || []).map((p) => [bokmerkeNokkel(p), p.tittel]));
  for (const p of b || []) if (m.get(bokmerkeNokkel(p)) !== p.tittel) return false;
  return true;
}

// ---------- historikk ----------

export const erWeb = (url) => /^https?:\/\//i.test(url || "");

// Union etter url (nyeste t vinner), høyst `maks`, nyeste først.
export function flettHistorikk(lokal, sky, maks = MAKS_HISTORIKK) {
  const m = new Map();
  for (const p of [...(lokal || []), ...(sky || [])]) {
    if (!erWeb(p.url)) continue;
    const har = m.get(p.url);
    if (!har || (p.t || 0) > har.t) m.set(p.url, { url: p.url, tittel: p.tittel || (har && har.tittel) || "", t: p.t || 0 });
  }
  return [...m.values()].sort((a, b) => b.t - a.t).slice(0, maks);
}

// Poster fra Cloud som er nyere enn det vi har lokalt (de legges inn i historikken her).
export function nyHistorikk(lokal, flettet) {
  const m = new Map((lokal || []).map((p) => [p.url, p.t || 0]));
  return flettet.filter((p) => !m.has(p.url) || p.t > m.get(p.url));
}

export function sammeHistorikk(a, b) {
  if ((a || []).length !== (b || []).length) return false;
  for (let i = 0; i < a.length; i++) if (a[i].url !== b[i].url || a[i].t !== b[i].t) return false;
  return true;
}

// ---------- faner ----------

// Bare http(s), aldri private vinduer.
export function lagFaner(faner, navn, t) {
  return {
    v: 1,
    navn,
    t,
    faner: (faner || [])
      .filter((f) => !f.incognito && erWeb(f.url))
      .map((f) => ({ tittel: f.title || f.url, url: f.url })),
  };
}

// ---------- størrelse ----------

// Koder `lag(n)` og halverer n til blokken er under grensen (for historikk).
export async function kodInnenforGrense(lag, n, nokkel, grense = MAKS_DATA) {
  for (;;) {
    const data = await kodBlokk(lag(n), nokkel);
    if (data.length <= grense) return { data, n };
    if (n <= 1) throw new Error("Blokken er for stor");
    n = Math.floor(n / 2);
  }
}
