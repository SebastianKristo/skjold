// Bakgrunnen i Skjold Bifrost: kobling til Skjold Cloud og synk av bokmerker, historikk og faner.
// Kontrakten står i nettleser/docs/KONTRAKT.md. Ren logikk ligger i lib/kjerne.js.

import {
  SKY_STANDARD, MAKS_HISTORIKK,
  utledNokkel, importerNokkel, tilBase64url, fraBase64url, kodBlokk, dekodBlokk,
  flatBokmerker, flettBokmerker, bokmerkeEndringer, sammeBokmerker, rotMapper,
  flettHistorikk, nyHistorikk, sammeHistorikk, lagFaner, kodInnenforGrense,
} from "./lib/kjerne.js";
import { lagSky, SkyFeil } from "./lib/sky.js";
import { sjekkOppdatering, erLokaltBygg, plattformFor, SJEKK_HVERT_MINUTT } from "./lib/oppdatering.js";
import { byggTjenester } from "./lib/tjenester.js";
import { UTGAVE, NEDLASTING_MAC } from "./lib/utgave.js";
import { NYHETER_NOKKEL, settVedInstallasjon } from "./felles/nyheter.js";

const lager = browser.storage.local;

async function tilstand() {
  return lager.get(null);
}

// Adressen til Skjold Cloud. `skyBase` i storage.local kan overstyre den ved testing.
async function skyBase() {
  const { skyBase } = await lager.get("skyBase");
  if (!skyBase && !SKY_STANDARD) throw new Error("Velg Skjold-domene før du kobler til.");
  return skyBase || SKY_STANDARD;
}

async function enhetsnavn() {
  const { os } = await browser.runtime.getPlatformInfo();
  const navn = { mac: "Mac", win: "Windows", linux: "Linux" }[os] || os;
  return "Skjold Bifrost på " + navn;
}

async function settStatus(endring) {
  const { status } = await lager.get("status");
  await lager.set({ status: { ...(status || {}), ...endring } });
}

// ---------- kobling ----------

let kobling = null; // { kode, hemmelig, utloper, tidtaker } – hemmeligheten lagres aldri på disk

async function startKobling(domene) {
  if ((await lager.get("token")).token) throw new Error("Koble fra før du bytter domene.");
  if (domene !== undefined) {
    const d = String(domene).trim().toLowerCase();
    if (d.length > 248 || !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d)) throw new Error("Skriv hoveddomenet, for eksempel eksempel.no.");
    await lager.set({ skyBase: "https://hjem." + d, tjenesterMinne: null });
  }
  stoppKobling();
  const base = await skyBase();
  const navn = await enhetsnavn();
  const sky = lagSky(base, null);
  const svar = await sky.start(navn);
  kobling = { base, kode: svar.kode, hemmelig: svar.hemmelig, utloper: svar.utloper, navn };
  await lager.set({ kobling: { kode: svar.kode, utloper: svar.utloper, feil: null } });
  await browser.tabs.create({ url: `${base}/nettleser/koble?kode=${encodeURIComponent(svar.kode)}` });
  sporOmToken();
  return { kode: svar.kode };
}

function stoppKobling() {
  if (kobling && kobling.tidtaker) clearTimeout(kobling.tidtaker);
  kobling = null;
}

function sporOmToken() {
  if (!kobling) return;
  kobling.tidtaker = setTimeout(async () => {
    const k = kobling;
    if (!k) return;
    if (Date.now() > k.utloper) {
      stoppKobling();
      await lager.set({ kobling: { feil: "Koden er utløpt. Prøv igjen." } });
      return;
    }
    try {
      const sky = lagSky(k.base, null);
      const r = await sky.token(k.kode, k.hemmelig);
      if (r.status === 200 && r.json && r.json.token) {
        if (kobling !== k) return;
        const blokker = await lagSky(k.base, r.json.token).data(true).catch(() => ({}));
        if (kobling !== k) return;
        stoppKobling();
        await lager.set({
          skyBase: k.base, token: r.json.token,
          epost: r.json.epost,
          enhet: r.json.enhet,
          enhetNavn: k.navn,
          forsteEnhet: Object.keys(blokker).length === 0,
          kobling: null,
          status: { sist: null, feil: null },
        });
        return;
      }
    } catch (e) {
      if (e instanceof SkyFeil && e.status === 410) {
        stoppKobling();
        await lager.set({ kobling: { feil: "Koblingen ble avvist eller er utløpt." } });
        return;
      }
      // Nettfeil: prøv igjen til koden går ut.
    }
    sporOmToken();
  }, 2000);
}

// ---------- synkfrase ----------

async function settFrase(frase) {
  const s = await tilstand();
  if (!s.token || !s.epost) throw new Error("Koble til Skjold Cloud først");
  if (!frase || frase.length < 8) throw new Error("Synkfrasen må ha minst 8 tegn");
  const raa = await utledNokkel(frase, s.epost);
  const nokkel = await importerNokkel(raa);
  // Finnes det data fra før, må frasen kunne lese den.
  const blokker = await lagSky(await skyBase(), s.token).data();
  const navn = ["bokmerker", "historikk", ...Object.keys(blokker).filter((n) => n.startsWith("faner-"))]
    .find((n) => blokker[n] && blokker[n].data);
  if (navn) {
    try {
      await dekodBlokk(blokker[navn].data, nokkel);
    } catch {
      throw new Error("Feil synkfrase. Bruk den samme som på de andre enhetene.");
    }
  }
  await lager.set({ nokkel: tilBase64url(raa), forsteEnhet: false });
  synk("alt");
}

// ---------- synk ----------

let pagaar = null;
let igjen = null;

// hva: "alt" eller "faner"
function synk(hva = "alt") {
  if (pagaar) {
    igjen = igjen === "alt" || hva === "alt" ? "alt" : "faner";
    return pagaar;
  }
  pagaar = kjorSynk(hva).finally(() => {
    pagaar = null;
    if (igjen) {
      const neste = igjen;
      igjen = null;
      synk(neste);
    }
  });
  return pagaar;
}

async function kjorSynk(hva) {
  const s = await tilstand();
  if (!s.token || !s.nokkel) return;
  await settStatus({ holder: true });
  try {
    const nokkel = await importerNokkel(fraBase64url(s.nokkel));
    const sky = lagSky(await skyBase(), s.token);
    let blokker = await sky.data();
    if (hva === "alt") {
      blokker = await synkBokmerker(sky, nokkel, blokker);
      blokker = await synkHistorikk(sky, nokkel, blokker);
    }
    await synkFaner(sky, nokkel, blokker, s);
    await lesAndreFaner(nokkel, blokker, s.enhet);
    await settStatus({ holder: false, sist: Date.now(), feil: null });
  } catch (e) {
    let feil = e && e.message ? e.message : String(e);
    if (e instanceof SkyFeil && e.status === 401) {
      await lager.remove(["token"]);
      feil = "Enheten er koblet fra Skjold Cloud. Koble til på nytt.";
    } else if (e && e.name === "OperationError") {
      feil = "Kan ikke lese dataene i Skjold Cloud. Er synkfrasen riktig?";
    }
    await settStatus({ holder: false, feil });
  }
}

async function lagreTid(navn, t) {
  const { tider } = await lager.get("tider");
  await lager.set({ tider: { ...(tider || {}), [navn]: t } });
}

// Bokmerker: tre veier med forrige synk som base. Ved 409: hent, flett og prøv én gang til.
async function synkBokmerker(sky, nokkel, blokker) {
  for (let forsok = 0; forsok < 2; forsok++) {
    const blk = blokker.bokmerker;
    const fraSky = blk && blk.data ? (await dekodBlokk(blk.data, nokkel)).poster || [] : null;
    // Er blokken borte i Cloud, starter vi på nytt (union), så ingenting slettes lokalt.
    const { bokmerkeBase } = await lager.get("bokmerkeBase");
    const base = fraSky ? bokmerkeBase || [] : [];
    const lokal = flatBokmerker(await browser.bookmarks.getTree());
    const flettet = flettBokmerker(lokal, fraSky || [], base);
    await brukBokmerker(bokmerkeEndringer(lokal, flettet));

    let t = blk && blk.t;
    if (!fraSky || !sammeBokmerker(flettet, fraSky)) {
      const data = await kodBlokk({ v: 1, poster: flettet }, nokkel);
      const r = await sky.lagre("bokmerker", data, blk && blk.t);
      if (r.konflikt) {
        blokker = await sky.data();
        continue;
      }
      t = r.t;
    }
    await lager.set({ bokmerkeBase: flettet });
    await lagreTid("bokmerker", t);
    return blokker;
  }
  return blokker; // fortsatt konflikt: neste runde tar det
}

let ignorerBokmerker = 0;

async function brukBokmerker({ leggTil, fjern, nyTittel }) {
  if (!leggTil.length && !fjern.length && !nyTittel.length) return;
  ignorerBokmerker++;
  try {
    const roter = rotMapper(await browser.bookmarks.getTree());
    const foreldre = new Set();
    for (const p of fjern) {
      try {
        await browser.bookmarks.remove(p.id);
        if (p.forelder) foreldre.add(p.forelder);
      } catch { /* allerede borte */ }
    }
    // Tomme mapper etter sletting fjernes (aldri rotmappene).
    for (const id of foreldre) {
      if (roter.ider.has(id)) continue;
      try {
        const barn = await browser.bookmarks.getChildren(id);
        if (!barn.length) await browser.bookmarks.remove(id);
      } catch { /* ok */ }
    }
    for (const { id, tittel } of nyTittel) {
      try { await browser.bookmarks.update(id, { title: tittel }); } catch { /* ok */ }
    }
    const mapper = new Map();
    for (const p of leggTil) {
      const parentId = await sikreMappe(p.sti, mapper, roter.navn);
      await browser.bookmarks.create({ parentId, title: p.tittel, url: p.url });
    }
  } finally {
    // Hendelsene kommer litt etter; vent før vi lytter igjen.
    setTimeout(() => { ignorerBokmerker--; }, 1500);
  }
}

async function sikreMappe(sti, mapper, roter) {
  const nokkel = sti.join("/");
  if (mapper.has(nokkel)) return mapper.get(nokkel);
  let forelder = roter[sti[0]] || roter.Andre;
  for (const navn of sti.slice(1)) {
    const barn = await browser.bookmarks.getChildren(forelder);
    const funnet = barn.find((b) => !b.url && b.title === navn);
    forelder = funnet ? funnet.id : (await browser.bookmarks.create({ parentId: forelder, title: navn })).id;
  }
  mapper.set(nokkel, forelder);
  return forelder;
}

// Historikk: union etter url, høyst 3000, nyeste først.
async function synkHistorikk(sky, nokkel, blokker) {
  for (let forsok = 0; forsok < 2; forsok++) {
    const blk = blokker.historikk;
    const fraSky = blk && blk.data ? (await dekodBlokk(blk.data, nokkel)).poster || [] : null;
    const lokal = (await browser.history.search({ text: "", startTime: 0, maxResults: MAKS_HISTORIKK }))
      .map((h) => ({ url: h.url, tittel: h.title || "", t: Math.round(h.lastVisitTime || 0) }));
    const flettet = flettHistorikk(lokal, fraSky || []);
    for (const p of nyHistorikk(lokal, flettet)) {
      try {
        await browser.history.addUrl({ url: p.url, title: p.tittel, visitTime: p.t });
      } catch { /* ugyldig adresse */ }
    }
    let t = blk && blk.t;
    if (!fraSky || !sammeHistorikk(flettet, fraSky)) {
      const { data } = await kodInnenforGrense((n) => ({ v: 1, poster: flettet.slice(0, n) }), flettet.length, nokkel);
      const r = await sky.lagre("historikk", data, blk && blk.t);
      if (r.konflikt) {
        blokker = await sky.data();
        continue;
      }
      t = r.t;
    }
    await lagreTid("historikk", t);
    return blokker;
  }
  return blokker;
}

// Faner: bare denne enheten skriver sin egen blokk.
async function synkFaner(sky, nokkel, blokker, s) {
  if (!s.enhet) return;
  const navn = "faner-" + s.enhet;
  const innhold = lagFaner(await browser.tabs.query({}), s.enhetNavn || (await enhetsnavn()), Date.now());
  const signatur = JSON.stringify(innhold.faner);
  const { fanerSist } = await lager.get("fanerSist");
  if (signatur === fanerSist && blokker[navn]) return;
  const data = await kodBlokk(innhold, nokkel);
  let forrige = blokker[navn] ? blokker[navn].t : undefined;
  let r = await sky.lagre(navn, data, forrige);
  if (r.konflikt) r = await sky.lagre(navn, data, r.t);
  if (r.konflikt) return;
  await lager.set({ fanerSist: signatur });
  await lagreTid(navn, r.t);
}

async function lesAndreFaner(nokkel, blokker, egen) {
  const andre = [];
  for (const [navn, blk] of Object.entries(blokker)) {
    if (!navn.startsWith("faner-") || navn === "faner-" + egen || !blk.data) continue;
    try {
      const f = await dekodBlokk(blk.data, nokkel);
      andre.push({ enhet: navn.slice(6), navn: f.navn || "Annen enhet", t: f.t || blk.t, faner: f.faner || [] });
    } catch { /* hopp over det vi ikke kan lese */ }
  }
  andre.sort((a, b) => b.t - a.t);
  await lager.set({ andreFaner: andre });
}

// ---------- koble fra ----------

async function kobleFra() {
  stoppKobling();
  const s = await tilstand();
  if (s.token) {
    try { await lagSky(await skyBase(), s.token).kobleFra(); } catch { /* fjern lokalt uansett */ }
  }
  await lager.remove([
    "token", "epost", "enhet", "enhetNavn", "nokkel", "forsteEnhet", "tider", "tjenesterMinne",
    "bokmerkeBase", "fanerSist", "andreFaner", "status", "kobling",
  ]);
}

// ---------- når synken kjører ----------

const tidtakere = {};
function planlegg(hva, ms) {
  const navn = hva === "alt" ? "alt" : "faner";
  clearTimeout(tidtakere[navn]);
  tidtakere[navn] = setTimeout(() => synk(navn), ms);
}

const bokmerkeEndret = () => { if (!ignorerBokmerker) planlegg("alt", 10000); };
browser.bookmarks.onCreated.addListener(bokmerkeEndret);
browser.bookmarks.onRemoved.addListener(bokmerkeEndret);
browser.bookmarks.onChanged.addListener(bokmerkeEndret);
browser.bookmarks.onMoved.addListener(bokmerkeEndret);

const faneEndret = (fane) => { if (!fane || !fane.incognito) planlegg("faner", 15000); };
browser.tabs.onCreated.addListener(faneEndret);
browser.tabs.onRemoved.addListener(() => planlegg("faner", 15000));
browser.tabs.onUpdated.addListener((id, endring, fane) => {
  if (endring.url || endring.title) faneEndret(fane);
});

browser.alarms.create("synk", { periodInMinutes: 5 });
browser.alarms.onAlarm.addListener((a) => { if (a.name === "synk") synk("alt"); });

// ---------- ny versjon ----------

// Utvidelsen har samme versjon som appen (lag.sh setter den). Den viser bare at en ny versjon finnes.
// «Oppdater nå» åpner oppdater/oppdater.html. Da starter skjold.cfg selve oppdateringen.
async function sjekkNyVersjon(tvungen = false) {
  const naa = browser.runtime.getManifest().version;
  if (erLokaltBygg(naa) && !tvungen) {
    await lager.set({ oppdatering: { naa, ny: null, lokal: true } });
    return;
  }
  const { os } = await browser.runtime.getPlatformInfo();
  const svar = await sjekkOppdatering({ hent: (u, o) => fetch(u, o), naa, plattform: plattformFor(os) });
  await lager.set({ oppdatering: svar });
  return svar;
}

// I Chromium-utgaven finnes ingen skjold.cfg. Der lastes den nye .dmg-en ned, og brukeren drar den til Programmer.
function apneOppdatering() {
  if (UTGAVE === "chromium") return browser.tabs.create({ url: NEDLASTING_MAC });
  return browser.tabs.create({ url: browser.runtime.getURL("oppdater/oppdater.html") });
}

browser.alarms.create("oppdatering", { periodInMinutes: SJEKK_HVERT_MINUTT });
browser.alarms.onAlarm.addListener((a) => { if (a.name === "oppdatering") sjekkNyVersjon(); });

// Skjold-tjenestene til ny fane. Huskes i 5 minutter; uten kobling gis standardlisten med Cloud og Konto.
async function tjenester() {
  const s = await lager.get(["token", "tjenesterMinne"]);
  const m = s.tjenesterMinne;
  if (m && Date.now() - m.t < 5 * 60000) return m.svar;
  const base = await skyBase().catch(() => "");
  if (!base) return { koblet: false, apper: [] };
  let svar = { koblet: !!s.token, apper: byggTjenester(base, []) };
  if (s.token) {
    try {
      const r = await lagSky(base, s.token).tjenester();
      svar = { koblet: true, apper: byggTjenester(r.cloud_url || base, r.servers || []) };
      await lager.set({ tjenesterMinne: { t: Date.now(), svar } });
    } catch { /* viser standardlisten */ }
  }
  return svar;
}

// Meldinger fra popup og startside.
browser.runtime.onMessage.addListener((m) => {
  switch (m && m.type) {
    case "koble": return startKobling(m.domene);
    case "avbryt-kobling": stoppKobling(); return lager.set({ kobling: null });
    case "frase": return settFrase(m.frase).then(() => ({ ok: true }));
    case "synk": return synk("alt").then(() => tilstand()).then((s) => s.status);
    case "koble-fra": return kobleFra().then(() => ({ ok: true }));
    case "sjekk-oppdatering": return sjekkNyVersjon(true);
    case "oppdater": return apneOppdatering().then(() => ({ ok: true }));
    case "tjenester": return tjenester();
    case "meg": return lager.get(["epost"]).then((x) => ({ epost: x.epost || null }));
    default: return undefined;
  }
});

// Ved oppstart: rydd bort gammel kobling og synk.
lager.set({ kobling: null }).then(() => synk("alt"));
sjekkNyVersjon().catch(() => { /* prøver igjen om et døgn */ });

// «Hva er nytt» på startsiden (felles/nyheter.js): ny installasjon = alt sett, oppdatering = det nye vises én gang.
browser.runtime.onInstalled?.addListener(async ({ reason }) => {
  try {
    const lagret = (await lager.get(NYHETER_NOKKEL))[NYHETER_NOKKEL];
    const sett = settVedInstallasjon(reason, lagret);
    if (sett) await lager.set({ [NYHETER_NOKKEL]: sett });
  } catch { /* prøver igjen ved neste oppdatering */ }
});

// Hurtigtast for alle faner (fanerutenettet).
browser.commands?.onCommand.addListener((navn, fane) => {
  // Chromium: sidepanelet åpnes fra hurtigtasten (Firefox bruker _execute_sidebar_action).
  if (navn === "sidepanel" && browser.sidePanel && fane) browser.sidePanel.open({ windowId: fane.windowId });
  if (navn === "faneoversikt") browser.tabs.create({ url: browser.runtime.getURL("faner/oversikt.html") });
});
