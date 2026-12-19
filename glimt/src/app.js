// Skjold Glimt · serveren: innlogging, samtaler, strømming fra Ollama, vedlegg, innstillinger og tjeneste-API-et.
// Bare Node 22 (node:http, node:sqlite, fetch). Ingen avhengigheter.
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { åpne } = require('./db');
const { lagOllama, tolkUrler, OllamaFeil } = require('./ollama');
const { pdfTekst } = require('./pdf');
const { lagV1 } = require('./v1');
const { lagSkjoldlab, skjoldlabFraOllama, SkjoldlabFeil } = require('./skjoldlab');

const ØKT = 'glimt_okt';
const ØKT_MS = 30 * 864e5;
const MAKS_JSON = 1 << 20;            // 1 MB for vanlige kall
const MAKS_OPPLASTING = 28 << 20;     // ~20 MB fil som base64
const MAKS_TEKST = 150000;            // tegn per tekstvedlegg (resten kuttes, og modellen får beskjed)
const PUBLIC = path.join(__dirname, '..', 'public');
const MIME = { '.jpg': 'image/jpeg', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon' };
const TEKSTTYPER = /^(text\/|application\/(json|xml|x-yaml|yaml|javascript|x-sh|x-python|sql|toml|x-tex|csv))/;
const TEKSTENDELSER = /\.(txt|md|markdown|csv|tsv|json|jsonl|xml|html?|css|js|mjs|cjs|ts|tsx|jsx|py|rb|go|rs|java|kt|kts|swift|c|h|cc|cpp|hpp|cs|php|sh|bash|zsh|ps1|sql|yaml|yml|toml|ini|cfg|conf|env\.example|log|tex|bib|r|lua|pl|dart|scala|vue|svelte|dockerfile|gradle|properties|srt|vtt)$/i;
const BILDETYPER = /^image\/(png|jpe?g|webp|gif|bmp)$/;

class HttpFeil extends Error { constructor(status, melding, ekstra = {}) { super(melding); this.status = status; Object.assign(this, ekstra) } }

// ── passord (scrypt) ─────────────────────────────────────────────────────────
const lagHash = (pw, salt = crypto.randomBytes(16).toString('hex')) => ({ salt, hash: crypto.scryptSync(String(pw), salt, 64, { N: 16384 }).toString('hex') });
const passordOk = (pw, rå) => {
  if (!rå || !rå.pw_hash || !rå.pw_salt) return false;
  const h = Buffer.from(lagHash(pw, rå.pw_salt).hash, 'hex'), f = Buffer.from(rå.pw_hash, 'hex');
  return h.length === f.length && crypto.timingSafeEqual(h, f);
};
const likt = (a, b) => { a = Buffer.from(String(a || '')); b = Buffer.from(String(b || '')); return a.length === b.length && crypto.timingSafeEqual(a, b) };

function lesCookies(req) {
  const ut = {};
  for (const del of String(req.headers.cookie || '').split(';')) {
    const i = del.indexOf('=');
    if (i > 0) ut[del.slice(0, i).trim()] = decodeURIComponent(del.slice(i + 1).trim());
  }
  return ut;
}

function lesKropp(req, maks) {
  return new Promise((ok, nei) => {
    const biter = []; let n = 0, for_stor = false;
    req.on('data', b => { n += b.length; if (n > maks) { for_stor = true; return } biter.push(b) });
    req.on('end', () => for_stor ? nei(new HttpFeil(413, 'For stor forespørsel.')) : ok(Buffer.concat(biter)));
    req.on('error', nei);
  });
}
async function lesJson(req, maks = MAKS_JSON) {
  const b = await lesKropp(req, maks);
  if (!b.length) return {};
  try { const j = JSON.parse(b.toString('utf8')); return j && typeof j === 'object' ? j : {} } catch (e) { throw new HttpFeil(400, 'Ugyldig JSON.') }
}
const send = (res, status, data, hoder = {}) => {
  if (res.headersSent) return;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...hoder });
  res.end(JSON.stringify(data));
};

/** Kort tittel fra første melding, brukt til modellen har laget en bedre. */
function midlertidigTittel(tekst) {
  const t = String(tekst || '').replace(/\s+/g, ' ').trim();
  if (!t) return 'Ny samtale';
  const ord = t.split(' ').slice(0, 7).join(' ');
  return (ord.length > 60 ? ord.slice(0, 57) + '…' : ord) + (t.length > ord.length && ord.length <= 60 ? ' …' : '');
}
/** Rydder modellens tittelforslag: én linje, uten anførselstegn, «Tittel:» og punktum. */
function ryddTittel(t) {
  let s = String(t || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/[*_#`]/g, '').trim().split('\n').map(x => x.trim()).filter(Boolean)[0] || '';
  s = s.replace(/^(tittel|title)\s*:\s*/i, '').replace(/^["'«»“”]+|["'«»“”]+$/g, '').replace(/[.!:;,]+$/, '').trim();
  if (s.length > 60) s = s.slice(0, 57).replace(/\s+\S*$/, '') + '…';
  return s;
}

function lagApp({ dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data'), env = process.env, fetch: hent = fetch, log = m => console.log('[Glimt] ' + m),
  versjon = '', cloud = null, appvelger = null, tjenestetoken = null, hendelse = () => {} } = {}) {
  let skjoldLogin = null;   // settes etterpå med koble(), siden den trenger startØkt herfra
  let utlogging = null;     // felles utlogging fra Skjold Cloud (skjold-cloud-status.js), settes med koble()
  const meldHendelse = (type, data) => { try { hendelse(type, data) } catch (e) { /* varsler skal aldri stoppe en forespørsel */ } };
  const store = åpne(dataDir);
  const innst = {
    ollamaUrler: () => { const v = store.innstillinger.hent('ollamaUrler', null); return v && v.length ? v : tolkUrler(env.OLLAMA_URL || '') },
    standardModell: () => store.innstillinger.hent('standardModell', '') || String(env.OLLAMA_MODELL || env.OLLAMA_MODEL || '').trim(),
    tittelModell: () => store.innstillinger.hent('tittelModell', '') || String(env.GLIMT_TITTELMODELL || '').trim(),
    keepAlive: () => store.innstillinger.hent('keepAlive', '') || String(env.OLLAMA_KEEP_ALIVE || '').trim(),
    // Nøkkelen til Ollama-adressen (Skjoldlab-inngangen). Blir på serveren: sendes aldri til nettleseren.
    ollamaNokkel: () => store.innstillinger.hent('ollamaNokkel', '') || String(env.OLLAMA_NOKKEL || '').trim(),
  };
  const ollama = lagOllama({ urler: innst.ollamaUrler, nokkel: innst.ollamaNokkel, fetch: hent });
  // Glimt i Skjoldlab (src/skjoldlab.js): samme Skjoldlab som Ollama-inngangen, med den samme nøkkelen, om ikke annet er satt.
  const skjoldlab = lagSkjoldlab({ fetch: hent,
    base: () => String(env.SKJOLDLAB_URL || '').trim() || skjoldlabFraOllama(ollama.adresser()),
    nokkel: () => String(env.SKJOLDLAB_NOKKEL || '').trim() || innst.ollamaNokkel() });
  const aktive = new Map();          // samtale-id → { ac, bruker }
  const feilForsøk = new Map();      // ip → { n, at } (innlogging)

  // ── økter ──────────────────────────────────────────────────────────────────
  const erTunnel = req => !!(req.headers['cf-connecting-ip'] || req.headers['cf-ray']);
  const erHttps = req => String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https' || !!(req.socket && req.socket.encrypted) || erTunnel(req);
  function startØkt(res, brukerId, via, sikker, skjoldSid = '') {
    const tok = store.okter.lag(brukerId, via, ØKT_MS, skjoldSid);
    res.setHeader('Set-Cookie', `${ØKT}=${tok}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${ØKT_MS / 1000}${sikker ? '; Secure' : ''}`);
  }
  function hvem(req) {
    const tok = lesCookies(req)[ØKT];
    const ø = store.okter.finn(tok);
    if (!ø) return null;
    const b = store.brukere.hent(ø.brukerId);
    return b ? { ...b, via: ø.via, tok } : null;
  }
  const ip = req => String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '');
  // Grensen per adresse holder ikke alene: på hjemmenettet kan cf-connecting-ip settes av hvem som helst, og en ny
  // adresse per forsøk ville gitt fri gjetting. Derfor også en samlet grense for alle adresser (50 feil på ti minutter).
  let alleFeil = { n: 0, at: 0 };
  function sjekkForsøk(req) {
    const x = feilForsøk.get(ip(req));
    if (x && x.n >= 10 && Date.now() - x.at < 10 * 60e3) throw new HttpFeil(429, 'For mange forsøk. Vent ti minutter og prøv igjen.');
    if (alleFeil.n >= 50 && Date.now() - alleFeil.at < 10 * 60e3) throw new HttpFeil(429, 'For mange feil forsøk akkurat nå. Vent ti minutter og prøv igjen.');
  }
  function feiletForsøk(req) {
    const k = ip(req), x = feilForsøk.get(k);
    const ny = x && Date.now() - x.at < 10 * 60e3 ? { n: x.n + 1, at: x.at } : { n: 1, at: Date.now() };
    feilForsøk.set(k, ny);
    alleFeil = Date.now() - alleFeil.at < 10 * 60e3 ? { n: alleFeil.n + 1, at: alleFeil.at } : { n: 1, at: Date.now() };
    if (ny.n === 10) meldHendelse('innlogging-sperret', { ip: k, tunnel: erTunnel(req) });
  }

  const offentligBruker = b => b && ({ id: b.id, brukernavn: b.brukernavn, navn: b.navn, rolle: b.rolle, epost: b.epost, bilde: b.bilde,
    skjold: b.skjold, harPassord: b.harPassord, instruksjoner: b.instruksjoner, valg: b.valg, via: b.via });

  // ── modell og innstillinger for en samtale ─────────────────────────────────
  async function velgModell(bruker, ønsket) {
    if (ønsket) return ønsket;
    const kandidater = [bruker.valg && bruker.valg.modell, innst.standardModell()].filter(Boolean);
    if (!ollama.adresser().length) throw new OllamaFeil('Ingen Ollama-adresse er satt. Admin kan legge den inn under Innstillinger → Ollama (eller med OLLAMA_URL).', { status: 503, kode: 'ikke-satt-opp' });
    const m = await ollama.modeller().catch(() => ({ modeller: [], servere: [] }));
    for (const k of kandidater) if (!m.modeller.length || m.modeller.some(x => x.navn === k)) return k;
    const første = m.modeller.find(x => !x.innbygging);
    if (første) return første.navn;
    if (kandidater[0]) return kandidater[0];
    const nede = (m.servere || []).find(x => !x.ok);
    if (nede && !(m.servere || []).some(x => x.ok)) throw new OllamaFeil(nede.feil, { status: 503, kode: 'ingen-kontakt', url: nede.url });
    throw new HttpFeil(400, 'Fant ingen modeller på Ollama. Hent en med «ollama pull llama3.2» og prøv igjen.');
  }
  const tall = (v, min, maks) => { const n = Number(v); return v === '' || v === null || v === undefined || !Number.isFinite(n) ? undefined : Math.min(maks, Math.max(min, n)) };
  function ollamaValg(s, b) {
    const sv = s.valg || {}, bv = b.valg || {};
    const o = {};
    const temp = tall(sv.temperatur ?? bv.temperatur, 0, 2); if (temp !== undefined) o.temperature = temp;
    const ctx = tall(sv.kontekst ?? bv.kontekst, 256, 1048576); if (ctx !== undefined) o.num_ctx = Math.round(ctx);
    return o;
  }
  function systemPrompt(s, b) {
    const p = s.personlighetId ? store.personligheter.hent(b.id, s.personlighetId) : null;
    return [b.instruksjoner, p && p.prompt, s.system].map(x => String(x || '').trim()).filter(Boolean).join('\n\n');
  }
  /** Meldingene i Ollama-format. Bilder tas bare med når modellen kan se. */
  function tilOllama(b, liste, system, syn) {
    const ut = system ? [{ role: 'system', content: system }] : [];
    for (const m of liste) {
      if (m.rolle === 'assistent' && !m.innhold) continue;
      let innhold = m.innhold;
      const bilder = [];
      for (const v of m.vedlegg || []) {
        const rad = store.vedlegg.hent(b.id, v.id);
        if (!rad) continue;
        if (rad.type === 'tekst') innhold += `\n\n[Vedlegg: ${rad.navn}]\n\`\`\`\n${rad.tekst || ''}\n\`\`\``;
        else if (rad.type === 'bilde' && syn && rad.data) bilder.push(Buffer.from(rad.data).toString('base64'));
      }
      ut.push({ role: m.rolle === 'assistent' ? 'assistant' : 'user', content: innhold, ...(bilder.length ? { images: bilder } : {}) });
    }
    return ut;
  }

  async function lagTittel(b, s, liste, modell) {
    const første = liste.find(m => m.rolle === 'bruker'), svar = liste.find(m => m.rolle === 'assistent' && m.innhold);
    if (!første) return '';
    const tm = innst.tittelModell() || modell;
    const evner = await ollama.evner(tm).catch(() => []);
    const r = await ollama.fullfør({
      modell: tm, tenk: evner.includes('thinking') ? false : undefined, valg: { temperature: 0.2, num_predict: 40 },
      signal: AbortSignal.timeout(45000),
      meldinger: [
        { role: 'system', content: 'Du lager korte titler på samtaler. Svar bare med tittelen: høyst seks ord, på samme språk som brukeren, uten anførselstegn og uten punktum.' },
        { role: 'user', content: `Lag en tittel på denne samtalen.\n\nBruker: ${første.innhold.slice(0, 1500)}${svar ? `\n\nAssistent: ${svar.innhold.slice(0, 800)}` : ''}` },
      ],
    });
    return ryddTittel(r.innhold || r.tenking);
  }

  // ── svar: strømmer fra Ollama til nettleseren (NDJSON) og lagrer underveis ─
  async function svar(req, res, b, id, kropp) {
    let s = store.samtaler.hent(b.id, id);
    if (!s) throw new HttpFeil(404, 'Fant ikke samtalen.');
    if (aktive.has(id)) throw new HttpFeil(409, 'Det skrives allerede et svar i denne samtalen.');
    const handling = kropp.handling || 'ny';
    const modell = await velgModell(b, String(kropp.modell || s.modell || '').trim());
    if (modell !== s.modell) s = store.samtaler.endre(b.id, id, { modell });
    let evner = await ollama.evner(modell).catch(() => ['completion']);
    const syn = evner.includes('vision');

    const vedleggFra = ider => (Array.isArray(ider) ? ider : []).slice(0, 10).map(v => {
      const i = store.vedlegg.info(b.id, typeof v === 'string' ? v : v && v.id);
      if (!i) throw new HttpFeil(400, 'Fant ikke vedlegget. Last det opp på nytt.');
      return i;
    });

    let brukerMelding = null;
    if (handling === 'ny') {
      const tekst = String(kropp.innhold || '').trim(), vedlegg = vedleggFra(kropp.vedlegg);
      if (!tekst && !vedlegg.length) throw new HttpFeil(400, 'Skriv en melding først.');
      if (!syn && vedlegg.some(v => v.type === 'bilde')) throw new HttpFeil(400, `Modellen «${modell}» kan ikke lese bilder. Velg en modell med syn (f.eks. llava, gemma3 eller qwen2.5vl).`);
      brukerMelding = store.meldinger.lag(id, { rolle: 'bruker', innhold: tekst, vedlegg });
      if (!s.tittel) s = store.samtaler.endre(b.id, id, { tittel: midlertidigTittel(tekst || vedlegg[0].navn), valg: { ...s.valg, autotittel: true } });
    } else if (handling === 'rediger') {
      const m = store.meldinger.hent(id, String(kropp.meldingId || ''));
      if (!m || m.rolle !== 'bruker') throw new HttpFeil(400, 'Bare dine egne meldinger kan redigeres.');
      const tekst = String(kropp.innhold ?? m.innhold).trim();
      const vedlegg = kropp.vedlegg ? vedleggFra(kropp.vedlegg) : m.vedlegg;
      if (!tekst && !vedlegg.length) throw new HttpFeil(400, 'Meldingen kan ikke være tom.');
      store.meldinger.kuttEtter(id, m.id);
      brukerMelding = store.meldinger.endre(id, m.id, { innhold: tekst, vedlegg });
    } else if (handling === 'pa-nytt') {
      const liste = store.samtaler.meldinger(b.id, id);
      const mål = kropp.meldingId ? liste.find(m => m.id === kropp.meldingId) : [...liste].reverse().find(m => m.rolle === 'assistent');
      if (mål && mål.rolle === 'assistent') store.meldinger.kuttFra(id, mål.id);
      const etter = store.samtaler.meldinger(b.id, id);
      if (!etter.length || etter[etter.length - 1].rolle !== 'bruker') throw new HttpFeil(400, 'Det er ingen melding å svare på.');
    } else throw new HttpFeil(400, 'Ukjent handling.');

    const historikk = store.samtaler.meldinger(b.id, id);
    const assistent = store.meldinger.lag(id, { rolle: 'assistent', modell });
    const meldinger = tilOllama(b, historikk, systemPrompt(s, b), syn);
    const valg = ollamaValg(s, b);
    const ønskerTenk = (s.valg.tenk ?? b.valg.tenk) !== false;
    let tenk = evner.includes('thinking') ? ønskerTenk : undefined;

    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    res.flushHeaders && res.flushHeaders();
    const skriv = o => { if (!res.writableEnded && !res.destroyed) res.write(JSON.stringify(o) + '\n') };
    if (brukerMelding) skriv({ t: 'bruker', melding: brukerMelding });
    skriv({ t: 'start', melding: assistent, evner });

    const ac = new AbortController();
    aktive.set(id, { ac, bruker: b.id });
    res.on('close', () => { if (!res.writableEnded) ac.abort() });
    let innhold = '', tenking = '', info = {}, sistLagret = Date.now(), feil = null, stoppet = false;
    const lagre = (ekstra = {}) => store.meldinger.endre(id, assistent.id, { innhold, tenking, info, ...ekstra });
    try {
      for (let forsøk = 0; forsøk < 2; forsøk++) {
        try {
          for await (const d of ollama.chat({ modell, meldinger, tenk, valg, signal: ac.signal, keepAlive: innst.keepAlive() || undefined })) {
            if (d.ferdig) { info = d.info; continue }
            if (d.ko) { skriv({ t: 'ko', status: d.ko.status, plass: d.ko.plass, kald: !!d.ko.kald }); continue }   // kø i Skjoldlab, eller modellen lastes inn
            if (d.tenking) { tenking += d.tenking; skriv({ t: 'tenk', d: d.tenking }) }
            if (d.innhold) { innhold += d.innhold; skriv({ t: 'tekst', d: d.innhold }) }
            if (Date.now() - sistLagret > 2000) { lagre(); sistLagret = Date.now() }
          }
          break;
        } catch (e) {
          // Modellen kunne likevel ikke tenke: prøv én gang til uten.
          if (e instanceof OllamaFeil && e.kode === 'tenking' && tenk !== undefined && !innhold && !tenking && forsøk === 0) { tenk = undefined; continue }
          throw e;
        }
      }
    } catch (e) {
      if (e.name === 'AbortError' || ac.signal.aborted) stoppet = true;
      else { feil = e; log('Svar feilet: ' + e.message) }
    } finally {
      aktive.delete(id);
    }
    if (stoppet) info = { ...info, stoppet: true };
    const ferdig = lagre(feil ? { feil: feil.message } : {});
    store.samtaler.endre(b.id, id, { rør: true });
    if (feil) skriv({ t: 'feil', feil: feil.message, kode: feil.kode || '', melding: ferdig });
    else skriv({ t: 'ferdig', melding: ferdig });

    // Tittel fra modellen etter første svar (bare når brukeren ikke har gitt samtalen et navn selv).
    s = store.samtaler.hent(b.id, id);
    if (s && s.valg.autotittel && !feil && !stoppet && innhold && !res.destroyed) {
      try {
        const t = await lagTittel(b, s, store.samtaler.meldinger(b.id, id), modell);
        if (t) { store.samtaler.endre(b.id, id, { tittel: t, valg: { ...s.valg, autotittel: false } }); skriv({ t: 'tittel', tittel: t }) }
      } catch (e) { log('Tittel feilet: ' + e.message) }
    }
    if (!res.writableEnded) res.end();
  }

  // ── vedlegg ────────────────────────────────────────────────────────────────
  async function lastOpp(b, kropp) {
    const navn = String(kropp.navn || 'fil').replace(/[\\/\x00-\x1f]/g, '_').slice(0, 200);
    let mime = String(kropp.mime || '').toLowerCase().slice(0, 100);
    const data = Buffer.from(String(kropp.data || ''), 'base64');
    if (!data.length) throw new HttpFeil(400, 'Fila er tom.');
    if (data.length > 20 << 20) throw new HttpFeil(413, 'Fila er større enn 20 MB.');
    if (BILDETYPER.test(mime)) return store.vedlegg.lag(b.id, { type: 'bilde', navn, mime, storrelse: data.length, data });
    let tekst = null;
    if (mime === 'application/pdf' || /\.pdf$/i.test(navn)) {
      tekst = pdfTekst(data);
      if (!tekst) throw new HttpFeil(422, `Fant ingen lesbar tekst i «${navn}». Skannede PDF-er (bare bilder) kan ikke leses; ta et skjermbilde og send det til en modell med syn i stedet.`);
      mime = 'application/pdf';
    } else if (TEKSTTYPER.test(mime) || TEKSTENDELSER.test(navn) || !mime) {
      tekst = data.toString('utf8');
      if (tekst.includes('\u0000') || (tekst.match(/�/g) || []).length > tekst.length * 0.02) throw new HttpFeil(415, `«${navn}» ser ikke ut som en tekstfil.`);
    } else throw new HttpFeil(415, `Filtypen til «${navn}» støttes ikke. Bruk bilder, tekstfiler eller PDF.`);
    const full = tekst.length;
    if (tekst.length > MAKS_TEKST) tekst = tekst.slice(0, MAKS_TEKST) + `\n\n[… kuttet: fila har ${full} tegn, bare de første ${MAKS_TEKST} er med]`;
    const v = store.vedlegg.lag(b.id, { type: 'tekst', navn, mime: mime || 'text/plain', storrelse: data.length, tekst });
    return { ...v, tegn: full };
  }

  // ── Glimt i Skjoldlab ──────────────────────────────────────────────────────
  // Når brukeren er koblet og har det på, er samtalene, minnet og personligheten i Skjoldlab. Samtalene derfra har id «sl-…»
  // her, og de lokale samtalene fra før blir der de er.
  const SL = 'sl-';
  const slKobling = b => { const k = store.skjoldlab.hent(b.id); return k && k.aktiv && skjoldlab.klar() ? k : null };
  const måHaKobling = b => { const k = slKobling(b); if (!k) throw new HttpFeil(409, 'Koble til Glimt i Skjoldlab først (Innstillinger → Glimt i Skjoldlab).', { kode: 'skjoldlab-av' }); return k };
  const slSamtale = s => ({ id: SL + s.id, tittel: s.tittel || '', modell: s.modell || '', system: '', personlighetId: null, festet: !!s.festet, valg: {},
    opprettet: s.opprettet, endret: s.endret, kilde: s.kilde || 'Skjoldlab', skjoldlab: true });
  const slMelding = m => m && ({ id: m.id, rolle: m.rolle, innhold: m.innhold || '', tenking: m.tenking || '', modell: m.modell || '', vedlegg: [], info: m.info || {}, feil: m.feil || '', opprettet: m.opprettet });

  async function skjoldlabStatus(b) {
    const k = store.skjoldlab.hent(b.id);
    const ut = { tilgjengelig: skjoldlab.klar(), skjoldKonto: !!b.skjold, koblet: !!k, aktiv: !!(k && k.aktiv), via: k ? k.via : null, navn: k ? k.navn : null };
    if (k && skjoldlab.klar()) {
      try { const r = await skjoldlab.json('GET', '/meg', { lenke: k.lenke, tidMs: 6000 }); Object.assign(ut, { glimt: r.glimt, figurer: r.figurer, toner: r.toner, navn: r.bruker.navn }); if (r.bruker.navn !== k.navn) store.skjoldlab.endre(b.id, { navn: r.bruker.navn }) }
      catch (e) { ut.feil = e.message; if (e.samtykke === false) ut.samtykke = false }
    }
    return ut;
  }

  async function slSvar(req, res, b, k, id, kropp) {
    const handling = kropp.handling || 'ny';
    let ut;
    if (handling === 'ny') {
      let innhold = String(kropp.innhold || '').trim();
      for (const v of (Array.isArray(kropp.vedlegg) ? kropp.vedlegg : []).slice(0, 10)) {
        const rad = store.vedlegg.hent(b.id, typeof v === 'string' ? v : v && v.id);
        if (!rad) throw new HttpFeil(400, 'Fant ikke vedlegget. Last det opp på nytt.');
        if (rad.type === 'bilde') throw new HttpFeil(400, 'Bilder kan ikke sendes til Glimt i Skjoldlab ennå. Send teksten, eller bruk en samtale her i Skjold Glimt.');
        innhold += `\n\n[Vedlegg: ${rad.navn}]\n\`\`\`\n${rad.tekst || ''}\n\`\`\``;
      }
      if (!innhold) throw new HttpFeil(400, 'Skriv en melding først.');
      ut = { innhold };
    } else if (handling === 'pa-nytt') ut = { handling: 'pa-nytt' };
    else throw new HttpFeil(400, 'Å redigere en melding virker ikke i samtaler i Skjoldlab ennå. Skriv en ny melding i stedet.');
    const ac = new AbortController();
    const it = skjoldlab.strøm(`/samtaler/${encodeURIComponent(id)}/svar`, ut, { lenke: k.lenke, signal: ac.signal })[Symbol.asyncIterator]();
    const første = await it.next();   // feil før svaret starter blir en vanlig HTTP-feil
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    res.flushHeaders && res.flushHeaders();
    res.on('close', () => { if (!res.writableEnded) ac.abort() });
    const skriv = o => { if (!res.writableEnded && !res.destroyed) res.write(JSON.stringify(o.melding ? { ...o, melding: slMelding(o.melding) } : o) + '\n') };
    try {
      if (!første.done) skriv(første.value);
      for (let n = await it.next(); !n.done; n = await it.next()) skriv(n.value);
    } catch (e) { if (!ac.signal.aborted) { log('Svar fra Skjoldlab feilet: ' + e.message); skriv({ t: 'feil', feil: 'Svaret fra Skjoldlab ble brutt.', kode: 'skjoldlab' }) } }
    if (!res.writableEnded) res.end();
  }

  // ── statiske filer ─────────────────────────────────────────────────────────
  const SIKKERHET = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" };
  function statisk(req, res, p) {
    let rel = decodeURIComponent(p);
    if (rel === '/' || !path.extname(rel)) rel = '/index.html';   // appens egne adresser (/s/<id>) går til index.html
    const fil = path.join(PUBLIC, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
    if (!fil.startsWith(PUBLIC + path.sep)) return send(res, 404, { feil: 'Fant ikke' });
    fs.stat(fil, (e, st) => {
      if (e || !st.isFile()) return send(res, 404, { feil: 'Fant ikke' });
      const ext = path.extname(fil).toLowerCase();
      const lenge = /^\/(fonts|vendor|pwa)\//.test(rel);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': st.size,
        'Cache-Control': lenge ? 'public, max-age=604800' : 'no-cache', ...SIKKERHET });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(fil).pipe(res);
    });
  }

  // ── tjeneste-API-et (Skjold Notat og andre) ────────────────────────────────
  const v1 = lagV1({ ollama, velgModell: m => velgModell({ valg: {} }, m), log, ip,
    async godkjenn(req) {
      const h = String(req.headers.authorization || '');
      const m = /^Bearer\s+(\S+)\s*$/i.exec(h);
      if (!m) return null;
      const tok = m[1];
      const envNøkkel = String(env.GLIMT_TJENESTENOKKEL || '').trim();
      if (envNøkkel && envNøkkel.length >= 16 && likt(tok, envNøkkel)) return { navn: 'miljøvariabel' };
      const k = store.tjenestenokler.sjekk(tok);
      if (k) return { navn: k.navn, id: k.id };
      if (tjenestetoken && tok.split('.').length === 3) {
        const r = await tjenestetoken.sjekk(tok, { scope: ['glimt.chat'] });
        if (r.ok) return { navn: 'Skjold-tjeneste ' + (r.kind || r.fra) };
      }
      return null;
    } });

  // ── rutene ─────────────────────────────────────────────────────────────────
  const M = (re, ...metoder) => ({ re, metoder });
  async function api(req, res, url) {
    const p = url.pathname, m = req.method;
    if (p === '/api/health' || p === '/api/helse') return send(res, 200, { ok: true, app: 'glimt', version: versjon });

    // Endringer må komme fra appen selv: JSON og samme opprinnelse (vern mot CSRF).
    if (m !== 'GET' && m !== 'HEAD') {
      const ct = String(req.headers['content-type'] || '');
      if (!/^application\/json\b/i.test(ct)) throw new HttpFeil(415, 'Forventet JSON.');
      const origin = req.headers.origin;
      if (origin) { let h = ''; try { h = new URL(origin).host } catch (e) { /* ugyldig */ } if (h !== req.headers.host) throw new HttpFeil(403, 'Feil opprinnelse.') }
    }

    if (p === '/api/oppstart' && m === 'GET') {
      const b = hvem(req);
      return send(res, 200, { oppsett: store.brukere.antall() === 0, skjold: !!(skjoldLogin && skjoldLogin.klar()), versjon, bruker: offentligBruker(b) });
    }
    if (p === '/api/oppsett' && m === 'POST') {
      const k = await lesJson(req);
      if (store.brukere.antall() > 0) throw new HttpFeil(409, 'Oppsettet er allerede gjort.');
      // Over Skjold-adressen gjøres oppsettet med Skjold, så ingen utenfra kan ta serveren først.
      if (erTunnel(req)) throw new HttpFeil(403, 'Over Skjold-adressen gjøres oppsettet med «Logg inn med Skjold».');
      const brukernavn = sjekkBrukernavn(k.brukernavn), pw = sjekkPassord(k.passord);
      const h = lagHash(pw);
      const b = store.brukere.lag({ brukernavn, navn: String(k.navn || brukernavn).slice(0, 80), hash: h.hash, salt: h.salt, rolle: 'admin' });
      if (k.ollamaUrl) store.innstillinger.sett('ollamaUrler', tolkUrler(k.ollamaUrl));
      startØkt(res, b.id, 'passord', erHttps(req));
      log('Oppsett ferdig: administrator ' + brukernavn);
      return send(res, 200, { bruker: offentligBruker(store.brukere.hent(b.id)) });
    }
    if (p === '/api/logg-inn' && m === 'POST') {
      sjekkForsøk(req);
      const k = await lesJson(req);
      const rå = store.brukere.medNavn(String(k.brukernavn || '').trim());
      if (!rå || !passordOk(k.passord, rå)) { feiletForsøk(req); throw new HttpFeil(401, 'Feil brukernavn eller passord.') }
      feilForsøk.delete(ip(req));
      startØkt(res, rå.id, 'passord', erHttps(req));
      return send(res, 200, { bruker: offentligBruker(store.brukere.hent(rå.id)) });
    }
    if (p === '/api/logg-ut' && m === 'POST') {
      const tok = lesCookies(req)[ØKT];
      if (tok) store.okter.slett(tok);
      res.setHeader('Set-Cookie', `${ØKT}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
      return send(res, 200, { ok: true });
    }

    const b = hvem(req);
    if (!b) throw new HttpFeil(401, 'Logg inn først.');
    const admin = () => { if (b.rolle !== 'admin') throw new HttpFeil(403, 'Bare for administratorer.') };
    let x;

    // meg
    if (p === '/api/meg' && m === 'GET') return send(res, 200, { bruker: offentligBruker(b) });
    if (p === '/api/meg' && m === 'PATCH') {
      const k = await lesJson(req);
      const f = {};
      if (k.navn !== undefined) f.navn = String(k.navn).trim().slice(0, 80) || b.brukernavn;
      if (k.instruksjoner !== undefined) f.instruksjoner = String(k.instruksjoner).slice(0, 8000);
      if (k.valg !== undefined) f.valg = rensValg({ ...b.valg, ...k.valg }, true);
      return send(res, 200, { bruker: offentligBruker({ ...store.brukere.endre(b.id, f), via: b.via }) });
    }
    if (p === '/api/meg/passord' && m === 'POST') {
      const k = await lesJson(req);
      const rå = store.brukere.rå(b.id);
      if (rå.pw_hash && !passordOk(k.gammelt, rå)) throw new HttpFeil(400, 'Det gamle passordet er feil.');
      const h = lagHash(sjekkPassord(k.nytt));
      store.brukere.endre(b.id, { hash: h.hash, salt: h.salt });
      return send(res, 200, { ok: true });
    }

    // modeller
    if (p === '/api/modeller' && m === 'GET') {
      const r = await ollama.modeller({ tving: url.searchParams.get('tving') === '1' });
      return send(res, 200, { ...r, standard: innst.standardModell(), konfigurert: ollama.adresser().length > 0 });
    }
    if ((x = /^\/api\/modeller\/(.+)\/evner$/.exec(p)) && m === 'GET') {
      return send(res, 200, { evner: await ollama.evner(decodeURIComponent(x[1])).catch(() => ['completion']) });
    }

    // Glimt i Skjoldlab: kobling, av/på og personligheten
    if (p === '/api/skjoldlab' && m === 'GET') return send(res, 200, await skjoldlabStatus(b));
    if (p === '/api/skjoldlab/koble' && m === 'POST') {
      const k = await lesJson(req);
      if (!skjoldlab.klar()) throw new HttpFeil(503, 'Glimt i Skjoldlab er ikke satt opp. Admin setter adressen og nøkkelen til Skjoldlab under Innstillinger → Ollama.');
      const kode = String(k.kode || '').trim();
      const sub = kode ? '' : (store.brukere.rå(b.id).skjold_sub || '');
      if (!kode && !sub) throw new HttpFeil(400, 'Logg inn med Skjold, eller skriv inn en kode fra Skjoldlab (Konto og sikkerhet → Skjold Glimt).');
      const r = await skjoldlab.json('POST', '/koble', { kropp: kode ? { kode, glimtBruker: b.brukernavn } : { sub, glimtBruker: b.brukernavn } });
      store.skjoldlab.lagre(b.id, { lenke: r.lenke, via: r.via, navn: r.bruker && r.bruker.navn });
      log(`${b.brukernavn} koblet til Glimt i Skjoldlab (${r.via})`);
      return send(res, 200, await skjoldlabStatus(b));
    }
    if (p === '/api/skjoldlab' && m === 'PATCH') {
      const k = await lesJson(req);
      const kob = store.skjoldlab.hent(b.id);
      if (!kob) throw new HttpFeil(409, 'Ikke koblet til Glimt i Skjoldlab.');
      if (k.aktiv !== undefined) store.skjoldlab.endre(b.id, { aktiv: !!k.aktiv });
      if (k.figur !== undefined || k.tone !== undefined) await skjoldlab.json('PATCH', '/meg', { lenke: kob.lenke, kropp: { ...(k.figur !== undefined ? { figur: k.figur } : {}), ...(k.tone !== undefined ? { tone: k.tone } : {}) } });
      return send(res, 200, await skjoldlabStatus(b));
    }
    if (p === '/api/skjoldlab' && m === 'DELETE') {
      const kob = store.skjoldlab.hent(b.id);
      if (kob && skjoldlab.klar()) await skjoldlab.json('DELETE', '/koble', { lenke: kob.lenke, tidMs: 6000 }).catch(() => {});
      store.skjoldlab.slett(b.id);
      return send(res, 200, await skjoldlabStatus(b));
    }
    // Minnet i Skjoldlab
    if (p === '/api/minne' && m === 'GET') return send(res, 200, await skjoldlab.json('GET', '/minne', { lenke: måHaKobling(b).lenke }));
    if (p === '/api/minne' && m === 'POST') { const k = måHaKobling(b); return send(res, 201, await skjoldlab.json('POST', '/minne', { lenke: k.lenke, kropp: { tekst: String((await lesJson(req)).tekst || '') } })) }
    if ((x = /^\/api\/minne\/([\w-]+)$/.exec(p)) && (m === 'PATCH' || m === 'DELETE')) {
      const k = måHaKobling(b);
      const kropp = m === 'PATCH' ? { tekst: String((await lesJson(req)).tekst || '') } : undefined;
      return send(res, 200, await skjoldlab.json(m, '/minne/' + encodeURIComponent(x[1]), { lenke: k.lenke, kropp }));
    }
    // Samtaler i Skjoldlab (id «sl-…»)
    if ((x = /^\/api\/samtaler\/sl-([\w-]+)(\/svar|\/stopp)?$/.exec(p))) {
      const k = måHaKobling(b), id = x[1], sti = '/samtaler/' + encodeURIComponent(id);
      if (x[2] === '/svar' && m === 'POST') return slSvar(req, res, b, k, id, await lesJson(req));
      if (x[2] === '/stopp' && m === 'POST') { await skjoldlab.json('POST', sti + '/stopp', { lenke: k.lenke, kropp: {} }); return send(res, 200, { ok: true, stoppet: true }) }
      if (!x[2] && m === 'GET') { const r = await skjoldlab.json('GET', sti, { lenke: k.lenke }); return send(res, 200, { samtale: slSamtale(r.samtale), meldinger: r.meldinger.map(slMelding), skriver: false }) }
      if (!x[2] && m === 'PATCH') {
        const kropp = await lesJson(req), f = {};
        if (kropp.tittel !== undefined) f.tittel = String(kropp.tittel).trim().slice(0, 200);
        if (kropp.festet !== undefined) f.festet = !!kropp.festet;
        if (!Object.keys(f).length) return send(res, 200, { samtale: slSamtale((await skjoldlab.json('GET', sti, { lenke: k.lenke })).samtale) });   // modell og valg styres av Skjoldlab
        return send(res, 200, { samtale: slSamtale(await skjoldlab.json('PATCH', sti, { lenke: k.lenke, kropp: f })) });
      }
      if (!x[2] && m === 'DELETE') { await skjoldlab.json('DELETE', sti, { lenke: k.lenke }); return send(res, 200, { ok: true }) }
    }

    // samtaler (de lokale, og samtalene i Skjoldlab når brukeren er koblet)
    if (p === '/api/samtaler' && m === 'GET') {
      const søk = url.searchParams.get('q') || '';
      const lokale = store.samtaler.liste(b.id, søk);
      const k = slKobling(b);
      if (!k) return send(res, 200, { samtaler: lokale });
      try {
        const q = søk.trim().toLowerCase();
        const fjern = (await skjoldlab.json('GET', '/samtaler', { lenke: k.lenke })).samtaler.map(slSamtale).filter(s => !q || s.tittel.toLowerCase().includes(q));
        return send(res, 200, { samtaler: [...lokale, ...fjern].sort((a, c) => (c.festet - a.festet) || (c.endret - a.endret)) });
      } catch (e) { return send(res, 200, { samtaler: lokale, skjoldlab: { feil: e.message } }) }
    }
    if (p === '/api/samtaler' && m === 'POST' && slKobling(b)) {
      await lesJson(req);
      return send(res, 201, { samtale: slSamtale(await skjoldlab.json('POST', '/samtaler', { lenke: slKobling(b).lenke, kropp: {} })) });
    }
    if (p === '/api/samtaler' && m === 'POST') {
      const k = await lesJson(req);
      const pid = k.personlighetId && store.personligheter.hent(b.id, k.personlighetId) ? k.personlighetId : null;
      return send(res, 201, { samtale: store.samtaler.lag(b.id, { modell: String(k.modell || '').slice(0, 200), system: String(k.system || '').slice(0, 8000), personlighetId: pid, valg: rensValg(k.valg || {}) }) });
    }
    if ((x = /^\/api\/samtaler\/([\w-]+)$/.exec(p))) {
      const id = x[1];
      if (m === 'GET') {
        const s = store.samtaler.hent(b.id, id);
        if (!s) throw new HttpFeil(404, 'Fant ikke samtalen.');
        return send(res, 200, { samtale: s, meldinger: store.samtaler.meldinger(b.id, id), skriver: aktive.has(id) });
      }
      if (m === 'PATCH') {
        const k = await lesJson(req);
        const s = store.samtaler.hent(b.id, id);
        if (!s) throw new HttpFeil(404, 'Fant ikke samtalen.');
        const f = {};
        if (k.tittel !== undefined) { f.tittel = String(k.tittel).trim().slice(0, 200) || 'Ny samtale'; f.valg = { ...s.valg, autotittel: false } }
        if (k.festet !== undefined) f.festet = !!k.festet;
        if (k.modell !== undefined) f.modell = String(k.modell).slice(0, 200);
        if (k.system !== undefined) f.system = String(k.system).slice(0, 8000);
        if (k.personlighetId !== undefined) f.personlighetId = k.personlighetId && store.personligheter.hent(b.id, k.personlighetId) ? k.personlighetId : null;
        if (k.valg !== undefined) f.valg = { ...(f.valg || s.valg), ...rensValg(k.valg) };
        return send(res, 200, { samtale: store.samtaler.endre(b.id, id, f) });
      }
      if (m === 'DELETE') {
        const a = aktive.get(id); if (a && a.bruker === b.id) a.ac.abort();
        if (!store.samtaler.slett(b.id, id)) throw new HttpFeil(404, 'Fant ikke samtalen.');
        return send(res, 200, { ok: true });
      }
    }
    if ((x = /^\/api\/samtaler\/([\w-]+)\/svar$/.exec(p)) && m === 'POST') return svar(req, res, b, x[1], await lesJson(req));
    if ((x = /^\/api\/samtaler\/([\w-]+)\/stopp$/.exec(p)) && m === 'POST') {
      const a = aktive.get(x[1]);
      if (a && a.bruker === b.id) a.ac.abort();
      return send(res, 200, { ok: true, stoppet: !!(a && a.bruker === b.id) });
    }

    // vedlegg
    if (p === '/api/vedlegg' && m === 'POST') return send(res, 201, { vedlegg: await lastOpp(b, await lesJson(req, MAKS_OPPLASTING)) });
    if ((x = /^\/api\/vedlegg\/([\w-]+)$/.exec(p)) && m === 'GET') {
      const v = store.vedlegg.hent(b.id, x[1]);
      if (!v) throw new HttpFeil(404, 'Fant ikke vedlegget.');
      if (v.type === 'bilde') {
        res.writeHead(200, { 'Content-Type': v.mime, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" });
        return res.end(Buffer.from(v.data));
      }
      return send(res, 200, { id: v.id, navn: v.navn, type: v.type, tekst: v.tekst });
    }

    // personligheter
    if (p === '/api/personligheter' && m === 'GET') return send(res, 200, { personligheter: store.personligheter.alle(b.id) });
    if (p === '/api/personligheter' && m === 'POST') {
      const k = await lesJson(req);
      const navn = String(k.navn || '').trim().slice(0, 60);
      if (!navn) throw new HttpFeil(400, 'Gi personligheten et navn.');
      return send(res, 201, { personlighet: store.personligheter.lag(b.id, { navn, prompt: String(k.prompt || '').slice(0, 8000) }) });
    }
    if ((x = /^\/api\/personligheter\/([\w-]+)$/.exec(p))) {
      if (m === 'PATCH') {
        const k = await lesJson(req);
        const r = store.personligheter.endre(b.id, x[1], { navn: k.navn !== undefined ? String(k.navn).trim().slice(0, 60) || undefined : undefined, prompt: k.prompt !== undefined ? String(k.prompt).slice(0, 8000) : undefined });
        if (!r) throw new HttpFeil(404, 'Fant ikke personligheten.');
        return send(res, 200, { personlighet: r });
      }
      if (m === 'DELETE') { if (!store.personligheter.slett(b.id, x[1])) throw new HttpFeil(404, 'Fant ikke personligheten.'); return send(res, 200, { ok: true }) }
    }

    // appvelgeren
    if (p === '/api/apps' && m === 'GET') return send(res, 200, appvelger ? await appvelger.liste() : { cloud_url: null, apps: [] });

    // ── administrasjon ─────────────────────────────────────────────────────
    if (p === '/api/admin/innstillinger' && m === 'GET') {
      admin();
      return send(res, 200, innstillingerUt());
    }
    if (p === '/api/admin/innstillinger' && m === 'PUT') {
      admin();
      const k = await lesJson(req);
      if (k.ollamaUrler !== undefined) {
        const l = tolkUrler(k.ollamaUrler);
        if (String(Array.isArray(k.ollamaUrler) ? k.ollamaUrler.join(',') : k.ollamaUrler || '').trim() && !l.length) throw new HttpFeil(400, 'Ugyldig adresse. Bruk f.eks. http://192.168.1.20:11434');
        store.innstillinger.sett('ollamaUrler', l.length ? l : null);
      }
      for (const n of ['standardModell', 'tittelModell', 'keepAlive']) if (k[n] !== undefined) store.innstillinger.sett(n, String(k[n] || '').trim().slice(0, 200) || null);
      // Nøkkelen: en ny verdi bytter den, '' eller null fjerner den. Den sendes aldri tilbake.
      if (k.ollamaNokkel !== undefined) {
        const nk = String(k.ollamaNokkel || '').trim();
        if (nk && (nk.length < 8 || nk.length > 500 || /\s/.test(nk))) throw new HttpFeil(400, 'Ugyldig nøkkel. Lim inn hele tjenestenøkkelen fra Skjoldlab (skl_…).');
        store.innstillinger.sett('ollamaNokkel', nk || null);
      }
      ollama.tøm();
      return send(res, 200, innstillingerUt());
    }
    if (p === '/api/admin/status' && m === 'GET') { admin(); return send(res, 200, await ollama.status()) }
    if (p === '/api/admin/brukere' && m === 'GET') { admin(); return send(res, 200, { brukere: store.brukere.alle().map(offentligBruker) }) }
    if (p === '/api/admin/brukere' && m === 'POST') {
      admin();
      const k = await lesJson(req);
      const brukernavn = sjekkBrukernavn(k.brukernavn);
      if (store.brukere.medNavn(brukernavn)) throw new HttpFeil(409, 'Brukernavnet er tatt.');
      const h = lagHash(sjekkPassord(k.passord));
      const ny = store.brukere.lag({ brukernavn, navn: String(k.navn || brukernavn).slice(0, 80), hash: h.hash, salt: h.salt, rolle: k.rolle === 'admin' ? 'admin' : 'bruker' });
      return send(res, 201, { bruker: offentligBruker(ny) });
    }
    if ((x = /^\/api\/admin\/brukere\/([\w-]+)$/.exec(p))) {
      admin();
      const mål = store.brukere.hent(x[1]);
      if (!mål) throw new HttpFeil(404, 'Fant ikke brukeren.');
      if (m === 'PATCH') {
        const k = await lesJson(req);
        const f = {};
        if (k.rolle !== undefined) {
          const r = k.rolle === 'admin' ? 'admin' : 'bruker';
          if (r !== 'admin' && mål.rolle === 'admin' && store.brukere.admins() <= 1) throw new HttpFeil(409, 'Det må finnes minst én administrator.');
          f.rolle = r;
        }
        if (k.navn !== undefined) f.navn = String(k.navn).trim().slice(0, 80) || mål.brukernavn;
        if (k.passord) { const h = lagHash(sjekkPassord(k.passord)); f.hash = h.hash; f.salt = h.salt; store.okter.slettFor(mål.id) }
        return send(res, 200, { bruker: offentligBruker(store.brukere.endre(mål.id, f)) });
      }
      if (m === 'DELETE') {
        if (mål.id === b.id) throw new HttpFeil(409, 'Du kan ikke slette deg selv.');
        if (mål.rolle === 'admin' && store.brukere.admins() <= 1) throw new HttpFeil(409, 'Det må finnes minst én administrator.');
        store.brukere.slett(mål.id);
        return send(res, 200, { ok: true });
      }
    }
    if (p === '/api/admin/nokler' && m === 'GET') { admin(); return send(res, 200, { nokler: store.tjenestenokler.alle(), fraMiljo: !!String(env.GLIMT_TJENESTENOKKEL || '').trim() }) }
    if (p === '/api/admin/nokler' && m === 'POST') {
      admin();
      const k = await lesJson(req);
      const navn = String(k.navn || '').trim().slice(0, 60);
      if (!navn) throw new HttpFeil(400, 'Gi nøkkelen et navn, f.eks. «Skjold Notat».');
      return send(res, 201, store.tjenestenokler.lag(navn));
    }
    if ((x = /^\/api\/admin\/nokler\/([\w-]+)$/.exec(p)) && m === 'DELETE') { admin(); if (!store.tjenestenokler.slett(x[1])) throw new HttpFeil(404, 'Fant ikke nøkkelen.'); return send(res, 200, { ok: true }) }

    // Skjold Cloud (bare admin)
    if (p === '/api/cloud' || p.startsWith('/api/cloud/')) {
      admin();
      if (!cloud) throw new HttpFeil(503, 'Skjold Cloud er ikke tilgjengelig i denne installasjonen.');
      if (p === '/api/cloud' && m === 'GET') return send(res, 200, cloud.status());
      if (p === '/api/cloud/nokkel' && m === 'PUT') { const r = await cloud.setKey((await lesJson(req)).nokkel); if (r.error) throw new HttpFeil(r.status || 400, r.error); return send(res, 200, r.status) }
      if (p === '/api/cloud/koble-til' && m === 'POST') return send(res, 200, await cloud.connect());
      if (p === '/api/cloud/kode' && m === 'POST') return send(res, 200, await cloud.startCode());
      if (p === '/api/cloud/kode/sjekk' && m === 'POST') return send(res, 200, await cloud.pollCode());
      if (p === '/api/cloud/kode' && m === 'DELETE') return send(res, 200, cloud.cancelCode());
      if (p === '/api/cloud' && m === 'DELETE') {
        const rå = store.brukere.rå(b.id);
        if (!rå.pw_hash) throw new HttpFeil(409, 'Sett et passord først (Innstillinger → Konto). Ellers kommer du ikke inn igjen etter at Skjold Cloud er koblet fra.');
        return send(res, 200, await cloud.disconnect());
      }
    }
    throw new HttpFeil(404, 'Ukjent adresse.');
  }

  function innstillingerUt() {
    return {
      ollamaUrler: store.innstillinger.hent('ollamaUrler', null) || [], ollamaUrlerMiljo: tolkUrler(env.OLLAMA_URL || ''), ollamaUrlerIBruk: ollama.adresser(),
      standardModell: store.innstillinger.hent('standardModell', '') || '', standardModellMiljo: String(env.OLLAMA_MODELL || env.OLLAMA_MODEL || ''),
      tittelModell: store.innstillinger.hent('tittelModell', '') || '', keepAlive: store.innstillinger.hent('keepAlive', '') || '',
      // Bare om nøkkelen er satt, aldri selve nøkkelen.
      ollamaNokkelSatt: !!store.innstillinger.hent('ollamaNokkel', ''), ollamaNokkelMiljo: !!String(env.OLLAMA_NOKKEL || '').trim(),
      viaSkjoldlab: ollama.adresser().some(u => /\/api\/ai\/ollama$/.test(u)),
      // Glimt i Skjoldlab: adressen (ikke nøkkelen) og om den kommer fra SKJOLDLAB_URL.
      skjoldlab: { klar: skjoldlab.klar(), adresse: skjoldlab.adresse() || null, fraMiljo: !!String(env.SKJOLDLAB_URL || '').trim() },
      cloud: !!cloud, versjon,
    };
  }
  function sjekkBrukernavn(v) {
    const n = String(v || '').trim();
    if (!/^[\p{L}\p{N}._-]{2,40}$/u.test(n)) throw new HttpFeil(400, 'Brukernavnet må være 2–40 tegn: bokstaver, tall, punktum, bindestrek eller understrek.');
    return n;
  }
  function sjekkPassord(v) {
    const p = String(v || '');
    if (p.length < 8) throw new HttpFeil(400, 'Passordet må ha minst 8 tegn.');
    if (p.length > 200) throw new HttpFeil(400, 'Passordet er for langt.');
    return p;
  }
  function rensValg(v, bruker = false) {
    const ut = {};
    if (v.temperatur !== undefined) ut.temperatur = v.temperatur === null || v.temperatur === '' ? null : tall(v.temperatur, 0, 2) ?? null;
    if (v.kontekst !== undefined) ut.kontekst = v.kontekst === null || v.kontekst === '' ? null : tall(v.kontekst, 256, 1048576) ?? null;
    if (v.tenk !== undefined) ut.tenk = v.tenk === null ? null : !!v.tenk;
    if (v.autotittel !== undefined) ut.autotittel = !!v.autotittel;
    if (bruker && v.modell !== undefined) ut.modell = String(v.modell || '').slice(0, 200);
    if (bruker && v.sendMedEnter !== undefined) ut.sendMedEnter = !!v.sendMedEnter;
    return ut;
  }

  // ── forespørslene ──────────────────────────────────────────────────────────
  async function håndter(req, res) {
    let url;
    try { url = new URL(req.url, 'http://x') } catch (e) { return send(res, 400, { feil: 'Ugyldig adresse' }) }
    const p = url.pathname;
    try {
      if (utlogging && p.startsWith('/api/auth/skjold/') && await utlogging.handle(req, res, url)) return;
      if (skjoldLogin && p.startsWith('/api/auth/skjold/') && await skjoldLogin.håndter(req, res, url)) return;
      if (p.startsWith('/v1/') || p.startsWith('/api/v1/')) { if (await v1.håndter(req, res, url)) return }
      if (p.startsWith('/api/')) return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { feil: 'Ikke tillatt' });
      return statisk(req, res, p);
    } catch (e) {
      const status = e.status || (e instanceof OllamaFeil ? e.status : 500);
      if (status >= 500 && !(e instanceof OllamaFeil) && !(e instanceof SkjoldlabFeil)) log('Feil på ' + req.method + ' ' + p + ': ' + (e.stack || e.message));
      if (res.headersSent) { try { res.end() } catch (x) { /* lukket */ } return }
      send(res, status, { feil: status >= 500 && !(e instanceof OllamaFeil) && !(e instanceof HttpFeil) && !(e instanceof SkjoldlabFeil) ? 'Noe gikk galt på serveren.' : e.message, ...(e.kode ? { kode: e.kode } : {}), ...(e.samtykke === false ? { samtykke: false } : {}) });
    }
  }

  const rydd = setInterval(() => {
    try { store.okter.rydd(); store.vedlegg.rydd() } catch (e) { log('Opprydding: ' + e.message) }
    // Gamle feilforsøk: ellers vokser lista for hver nye adresse.
    for (const [k, x] of feilForsøk) if (Date.now() - x.at > 10 * 60e3) feilForsøk.delete(k);
  }, 3600e3);
  rydd.unref();

  return {
    store, ollama, skjoldlab, håndter, startØkt, erTunnel,
    koble(x) { if (x.skjoldLogin) skjoldLogin = x.skjoldLogin; if (x.utlogging) utlogging = x.utlogging },
    server: () => http.createServer(håndter),
    stopp() { clearInterval(rydd); for (const a of aktive.values()) a.ac.abort(); store.lukk() },
  };
}

module.exports = { lagApp, midlertidigTittel, ryddTittel, HttpFeil };
