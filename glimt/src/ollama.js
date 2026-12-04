// Skjold Glimt · Ollama-klienten. Én eller flere Ollama-servere (OLLAMA_URL, skilt med komma, eller satt av admin).
// Modellene hentes fra alle serverne (/api/tags). En samtale går til den første serveren som har modellen og svarer;
// svarer den ikke, prøves neste. Strømmingen leser NDJSON fra /api/chat.
//
// Nøkkel (OLLAMA_NOKKEL eller satt av admin): sendes som «Authorization: Bearer …» til alle adressene. Brukes når adressen er
// Ollama-inngangen i Skjoldlab (http://<skjoldlab>:3000/api/ai/ollama), som svarer som Ollama, men legger kallene i Skjoldlabs
// AI-kø (Skjoldlabs egne kall går foran). Mens et kall venter der, sender inngangen linjer med «skjoldlab: {ko: 'venter', plass}»;
// chat() gir dem videre som { ko: { status, plass } }. Nøkkelen logges aldri og står aldri i feilmeldinger.
'use strict';

const trim = u => String(u || '').trim().replace(/\/+$/, '');

class OllamaFeil extends Error {
  constructor(melding, { status = 502, kode = 'ollama', url = '' } = {}) { super(melding); this.status = status; this.kode = kode; this.url = url }
}

/** Gjør om en liste eller en kommaseparert tekst til gyldige adresser (http/https). Uten skjema legges http:// på. */
function tolkUrler(v) {
  const liste = Array.isArray(v) ? v : String(v || '').split(/[,\s]+/);
  const ut = [];
  for (let u of liste) {
    u = trim(u);
    if (!u) continue;
    if (/^[a-z][\w+.-]*:\/\//i.test(u) && !/^https?:\/\//i.test(u)) continue;
    if (!/^https?:\/\//i.test(u)) u = 'http://' + u;
    try { const x = new URL(u); if (!/^https?:$/.test(x.protocol) || x.username || x.password) continue; u = trim(x.origin + x.pathname) } catch (e) { continue }
    if (!ut.includes(u)) ut.push(u);
  }
  return ut;
}

/** Norsk feiltekst for en nettverksfeil fra fetch. */
function nettFeil(url, e) {
  const årsak = (e && e.cause && (e.cause.code || e.cause.message)) || (e && e.name === 'TimeoutError' ? 'tidsavbrudd' : e && e.message) || '';
  const hvorfor = /ECONNREFUSED/.test(årsak) ? 'ingen svarer på porten' : /ENOTFOUND|EAI_AGAIN/.test(årsak) ? 'fant ikke adressen'
    : /tidsavbrudd|ETIMEDOUT|Timeout/i.test(årsak) ? 'svarte ikke i tide' : /EHOSTUNREACH|ENETUNREACH/.test(årsak) ? 'nås ikke på nettet' : årsak;
  const tekst = /\/api\/ai\/ollama\/?$/.test(String(url))
    ? `Får ikke kontakt med Skjoldlab på ${url}${hvorfor ? ` (${hvorfor})` : ''}. Sjekk at adressen er den du åpner Skjoldlab på (ikke Ollama-maskinen), at Skjoldlab er oppdatert og at porten er åpen for nettet (BIND_ADDR=0.0.0.0 med Docker Compose).`
    : `Får ikke kontakt med Ollama på ${url}${hvorfor ? ` (${hvorfor})` : ''}. Sjekk at Ollama kjører og at OLLAMA_HOST=0.0.0.0 er satt på serveren.`;
  return new OllamaFeil(tekst,
    { status: 503, kode: 'ingen-kontakt', url });
}

/** Deler en strøm i «tenking» og svar når modellen skriver <think>…</think> i selve teksten (eldre resonneringsmodeller). */
function lagTenkeDeler() {
  let modus = 'start', buf = '';
  return function del(bit, slutt = false) {
    const ut = { innhold: '', tenking: '' };
    buf += bit || '';
    for (;;) {
      if (modus === 'start') {
        const t = buf.replace(/^\s+/, '');
        if (t.startsWith('<think>')) { buf = t.slice(7); modus = 'tenker'; continue }
        if (!slutt && '<think>'.startsWith(t)) return ut;   // kan bli en <think> når mer kommer
        modus = 'svar'; continue;
      }
      if (modus === 'tenker') {
        const i = buf.indexOf('</think>');
        if (i >= 0) { ut.tenking += buf.slice(0, i); buf = buf.slice(i + 8); modus = 'etter'; continue }
        // Hold igjen en mulig halv </think> på slutten.
        let hold = 0;
        for (let k = Math.min(7, buf.length); k > 0; k--) if ('</think>'.startsWith(buf.slice(-k))) { hold = k; break }
        if (slutt) hold = 0;
        ut.tenking += buf.slice(0, buf.length - hold); buf = buf.slice(buf.length - hold);
        return ut;
      }
      if (modus === 'etter') {
        // Hopp over linjeskiftene mellom </think> og svaret, også når de kommer i egne biter.
        buf = buf.replace(/^\s+/, '');
        if (!buf) return ut;
        modus = 'svar';
      }
      ut.innhold += buf; buf = '';
      return ut;
    }
  };
}

/** Gjetter evnene når Ollama er for gammel til å si dem selv (/api/show uten capabilities). */
function gjettEvner(navn, detaljer = {}) {
  const fam = [].concat(detaljer.families || [], detaljer.family || []).join(' ').toLowerCase();
  const n = String(navn).toLowerCase();
  const evner = ['completion'];
  if (/clip|mllama|vision/.test(fam) || /llava|vision|moondream|bakllava|minicpm-v|gemma3|qwen2\.5vl|qwen-vl|granite3\.2-vision/.test(n)) evner.push('vision');
  if (/deepseek-r1|qwen3|gpt-oss|magistral|think|phi4-reasoning|cogito/.test(n)) evner.push('thinking');
  if (/embed/.test(n) || /bert/.test(fam)) return ['embedding'];
  return evner;
}

function lagOllama({ urler, nokkel = '', fetch: hent = fetch, cacheMs = 15000, tidsavbruddMs = 6000 } = {}) {
  const adresser = () => tolkUrler(typeof urler === 'function' ? urler() : urler);
  const lesNokkel = () => String((typeof nokkel === 'function' ? nokkel() : nokkel) || '').trim();
  /** Headere til Ollama: JSON-type ved kropp, og nøkkelen når den er satt. */
  const hoder = (kropp) => { const k = lesNokkel(); return { ...(kropp ? { 'content-type': 'application/json' } : {}), ...(k ? { authorization: `Bearer ${k}` } : {}) } };
  let tagsBuffer = { at: 0, nøkkel: '', svar: null };
  const evneBuffer = new Map();   // url|modell → { at, evner }

  async function hentJson(url, sti, { metode = 'GET', kropp, ms = tidsavbruddMs } = {}) {
    let r;
    try {
      r = await hent(url + sti, { method: metode, headers: hoder(!!kropp), body: kropp ? JSON.stringify(kropp) : undefined, signal: AbortSignal.timeout(ms) });
    } catch (e) { throw nettFeil(url, e) }
    const tekst = await r.text();
    let j = {};
    try { j = tekst ? JSON.parse(tekst) : {} } catch (e) { j = { error: tekst.slice(0, 200) } }
    if (!r.ok) throw svarFeil(url, r.status, j.error || tekst);
    return j;
  }

  function svarFeil(url, status, tekst, modell = '') {
    const t = String(tekst || '').slice(0, 300);
    if (status === 401) return new OllamaFeil(lesNokkel() ? `${url} avviste nøkkelen til Ollama. Lag en ny tjenestenøkkel i Skjoldlab (Innstillinger → Glimt og AI → AI → Tjenester) og lim den inn under Innstillinger → Ollama.`
      : `${url} krever en nøkkel. Gjelder det Skjoldlab, lag en tjenestenøkkel der og lim den inn under Innstillinger → Ollama (eller OLLAMA_NOKKEL).`, { status: 502, kode: 'nokkel', url });
    if (status === 403 && modell) return new OllamaFeil(`Skjoldlab gir ikke tilgang til modellen «${modell}»${t ? ': ' + t : ''}`, { status: 403, kode: 'ikke-tillatt', url });
    if (status === 429) return new OllamaFeil(`Skjoldlab har for mange forespørsler fra Glimt akkurat nå. Prøv igjen om litt.`, { status: 429, kode: 'grense', url });
    if (status === 404 && modell) return new OllamaFeil(`Modellen «${modell}» finnes ikke på Ollama (${url}). Hent den med «ollama pull ${modell}».`, { status: 404, kode: 'ukjent-modell', url });
    if (/does not support thinking/i.test(t)) return new OllamaFeil(`Modellen «${modell}» kan ikke vise tenkingen. Slå av «Tenk» for denne samtalen.`, { status: 400, kode: 'tenking', url });
    if (/does not support (images|vision)|image input/i.test(t)) return new OllamaFeil(`Modellen «${modell}» kan ikke lese bilder. Velg en modell med syn (f.eks. llava eller gemma3).`, { status: 400, kode: 'syn', url });
    if (/out of memory|not enough memory|requires more system memory/i.test(t)) return new OllamaFeil(`Ollama har ikke nok minne til «${modell}». Velg en mindre modell eller lavere kontekstlengde.`, { status: 507, kode: 'minne', url });
    return new OllamaFeil(`Ollama på ${url} svarte ${status}${t ? ': ' + t : ''}`, { status: status >= 500 ? 502 : status, url });
  }

  /** Modellene på alle serverne. { modeller: [...], servere: [{ url, ok, feil, antall, ms }] } */
  async function modeller({ tving = false } = {}) {
    const liste = adresser(), nøkkel = liste.join(',');
    if (!tving && tagsBuffer.svar && tagsBuffer.nøkkel === nøkkel && Date.now() - tagsBuffer.at < cacheMs) return tagsBuffer.svar;
    const servere = await Promise.all(liste.map(async url => {
      const t0 = Date.now();
      try {
        const j = await hentJson(url, '/api/tags');
        return { url, ok: true, ms: Date.now() - t0, modeller: Array.isArray(j.models) ? j.models : [] };
      } catch (e) { return { url, ok: false, ms: Date.now() - t0, feil: e.message, modeller: [] } }
    }));
    const sett = new Map();
    for (const s of servere) for (const m of s.modeller) {
      const navn = m.name || m.model;
      if (!navn || sett.has(navn)) continue;
      const d = m.details || {};
      sett.set(navn, { navn, storrelse: Number(m.size) || 0, familie: d.family || '', parametre: d.parameter_size || '', kvantisering: d.quantization_level || '',
        endret: m.modified_at || '', server: s.url, innbygging: /embed/i.test(navn) || /bert/i.test(d.family || '') });
    }
    const svar = {
      modeller: [...sett.values()].sort((a, b) => a.navn.localeCompare(b.navn)),
      servere: servere.map(s => ({ url: s.url, ok: s.ok, ms: s.ms, antall: s.modeller.length, ...(s.feil ? { feil: s.feil } : {}) })),
    };
    tagsBuffer = { at: Date.now(), nøkkel, svar };
    return svar;
  }

  /** Status for innstillingene: versjon og svartid per server. */
  async function status() {
    const liste = adresser();
    const servere = await Promise.all(liste.map(async url => {
      const t0 = Date.now();
      try {
        const v = await hentJson(url, '/api/version', { ms: 4000 });
        const t = await hentJson(url, '/api/tags', { ms: 6000 });
        // Inngangen i Skjoldlab sier fra om seg selv (skjoldlab.inngang). Da går kallene i Skjoldlabs kø.
        const via = v.skjoldlab && v.skjoldlab.inngang ? 'skjoldlab' : 'ollama';
        return { url, ok: true, versjon: v.version || '', ms: Date.now() - t0, antall: (t.models || []).length, via, ...(via === 'skjoldlab' && v.skjoldlab.versjon ? { skjoldlabVersjon: v.skjoldlab.versjon } : {}) };
      } catch (e) { return { url, ok: false, ms: Date.now() - t0, feil: e.message, via: /\/api\/ai\/ollama$/.test(url) ? 'skjoldlab' : 'ollama' } }
    }));
    return { konfigurert: liste.length > 0, nokkel: !!lesNokkel(), servere };
  }

  /** Hva modellen kan: completion, vision, thinking, tools, embedding. */
  async function evner(modell, server) {
    const url = server || (await finnServer(modell)).url;
    const k = url + '|' + modell, x = evneBuffer.get(k);
    if (x && Date.now() - x.at < 10 * 60e3) return x.evner;
    let ev;
    try {
      const j = await hentJson(url, '/api/show', { metode: 'POST', kropp: { model: modell } });
      ev = Array.isArray(j.capabilities) && j.capabilities.length ? j.capabilities : gjettEvner(modell, j.details);
    } catch (e) { ev = gjettEvner(modell) }
    evneBuffer.set(k, { at: Date.now(), evner: ev });
    return ev;
  }

  /** Serverne som har modellen, i rekkefølge. Ukjent modell: alle (Ollama gir da en tydelig 404). */
  async function finnServer(modell) {
    const liste = adresser();
    if (!liste.length) throw new OllamaFeil('Ingen Ollama-adresse er satt. Admin kan legge den inn under Innstillinger → Ollama (eller med OLLAMA_URL).', { status: 503, kode: 'ikke-satt-opp' });
    const m = await modeller();
    const har = m.modeller.find(x => x.navn === modell);
    const ok = m.servere.filter(s => s.ok).map(s => s.url);
    const rekke = har ? [har.server, ...ok.filter(u => u !== har.server)] : ok.length ? ok : liste;
    return { url: rekke[0], rekke };
  }

  /** true når Ollama på url svarer på /api/ps og modellen ikke er lastet inn. Ukjent (feil, tidsavbrudd, 404) → false. */
  async function erKald(url, modell) {
    try {
      const r = await hent(url + '/api/ps', { headers: hoder(false), signal: AbortSignal.timeout(1500) });
      if (!r.ok) return false;
      const j = await r.json();
      if (!Array.isArray(j.models)) return false;
      const navn = n => String(n || '').replace(/:latest$/, '');
      return !j.models.some(m => navn(m.name || m.model) === navn(modell));
    } catch (e) { return false }
  }

  /**
   * Strømmer et svar fra /api/chat. Gir { innhold, tenking } for hver bit og til slutt { ferdig: true, info }.
   * Via Skjoldlab kommer også { ko: { status: 'venter'|'i_gang', plass, kald } } mens kallet står i kø eller modellen lastes inn
   * (innhold og tenking er tomme). Rett mot Ollama kommer { ko: { status: 'i_gang', kald: true } } når modellen ikke er lastet inn.
   * melding: [{ role, content, images? }]. tenk: true/false/undefined (undefined = la være). valg: Ollama-options.
   */
  async function* chat({ modell, meldinger, tenk, valg = {}, signal, keepAlive }) {
    const { rekke } = await finnServer(modell);
    // Rett mot Ollama: er modellen ikke lastet inn, si fra før svaret starter («Laster inn modellen …»).
    // Skjoldlab-inngangen har ikke /api/ps (404), men sender den samme beskjeden selv.
    if (await erKald(rekke[0], modell)) yield { ko: { status: 'i_gang', plass: 0, kald: true }, innhold: '', tenking: '' };
    let r = null, url = '', sisteFeil = null;
    for (const u of rekke) {
      url = u;
      const kropp = { model: modell, messages: meldinger, stream: true, ...(tenk !== undefined ? { think: !!tenk } : {}),
        ...(Object.keys(valg).length ? { options: valg } : {}), ...(keepAlive ? { keep_alive: keepAlive } : {}) };
      try {
        r = await hent(u + '/api/chat', { method: 'POST', headers: hoder(true), body: JSON.stringify(kropp), signal });
      } catch (e) {
        if (signal && signal.aborted) throw Object.assign(new Error('Stoppet'), { name: 'AbortError' });
        sisteFeil = nettFeil(u, e); r = null; continue;
      }
      if (!r.ok) {
        const t = await r.text().catch(() => '');
        let j = {}; try { j = JSON.parse(t) } catch (e) { j = { error: t } }
        throw svarFeil(u, r.status, j.error, modell);
      }
      break;
    }
    if (!r) throw sisteFeil || new OllamaFeil('Fikk ikke svar fra Ollama.', { status: 503 });

    const del = lagTenkeDeler();
    const dek = new TextDecoder();
    let buf = '', info = {};
    const linje = l => {
      if (!l.trim()) return null;
      let j; try { j = JSON.parse(l) } catch (e) { return null }
      if (j.error) throw svarFeil(url, 500, j.error, modell);
      // Køstatus fra Skjoldlab-inngangen (tom bit med skjoldlab.ko).
      if (j.skjoldlab && j.skjoldlab.ko) return { ko: { status: String(j.skjoldlab.ko), plass: Number(j.skjoldlab.plass) || 0, kald: !!j.skjoldlab.kald }, innhold: '', tenking: '' };
      const m = j.message || {};
      const d = del(m.content || '');
      const ut = { innhold: d.innhold, tenking: (m.thinking || '') + d.tenking };
      if (j.done) {
        const rest = del('', true);
        ut.innhold += rest.innhold; ut.tenking += rest.tenking;
        info = { server: url, grunn: j.done_reason || '', tokensInn: j.prompt_eval_count || 0, tokensUt: j.eval_count || 0,
          ms: Math.round((j.total_duration || 0) / 1e6), tokPerS: j.eval_duration ? +(j.eval_count / (j.eval_duration / 1e9)).toFixed(1) : 0 };
      }
      return ut;
    };
    try {
      for await (const bit of r.body) {
        buf += dek.decode(bit, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const l = buf.slice(0, i); buf = buf.slice(i + 1);
          const ut = linje(l);
          if (ut && (ut.innhold || ut.tenking || ut.ko)) yield ut;
        }
      }
      const ut = linje(buf);
      if (ut && (ut.innhold || ut.tenking || ut.ko)) yield ut;
    } catch (e) {
      if (signal && signal.aborted) throw Object.assign(new Error('Stoppet'), { name: 'AbortError' });
      if (e instanceof OllamaFeil) throw e;
      throw new OllamaFeil(`Forbindelsen til Ollama på ${url} ble brutt (${e.message}).`, { status: 502, url });
    }
    yield { ferdig: true, info: { ...info, server: url } };
  }

  /** Hele svaret på én gang (titler). */
  async function fullfør({ modell, meldinger, valg = {}, signal, tenk }) {
    let innhold = '', tenking = '', info = {};
    for await (const d of chat({ modell, meldinger, valg, signal, tenk })) {
      if (d.ferdig) info = d.info; else { innhold += d.innhold; tenking += d.tenking }
    }
    return { innhold, tenking, info };
  }

  return { adresser, harNokkel: () => !!lesNokkel(), modeller, status, evner, chat, fullfør, tøm: () => { tagsBuffer = { at: 0, nøkkel: '', svar: null }; evneBuffer.clear() } };
}

module.exports = { lagOllama, tolkUrler, lagTenkeDeler, gjettEvner, OllamaFeil };
