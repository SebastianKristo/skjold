// Skjold Glimt · Glimt i Skjoldlab. For brukere som kobler seg, er Glimt her og Glimt i Skjoldlab samme Glimt: minnet, samtalene og
// personligheten bor i Skjoldlab, og Skjold Glimt leser og skriver der (én kopi). Kontrakten står i docs/KONTRAKT.md og i
// Skjoldlabs docs/glimt-tjeneste.md.
//
// Adressen: SKJOLDLAB_URL (f.eks. http://192.168.1.20:3000), ellers den samme Skjoldlab som Ollama-adressen peker på
// (…/api/ai/ollama). Nøkkelen: SKJOLDLAB_NOKKEL, ellers nøkkelen til Ollama-inngangen. Admin i Skjoldlab må gi den rettigheten
// «Glimt for brukere». Nøkkelen og lenken (sgl_…) blir på serveren og sendes aldri til nettleseren.
'use strict';

const trim = u => String(u || '').trim().replace(/\/+$/, '');
const TJENESTE = '/api/ai/glimt-tjeneste';

class SkjoldlabFeil extends Error {
  constructor(melding, { status = 502, samtykke, rett, kode = 'skjoldlab' } = {}) { super(melding); this.status = status; this.kode = kode; if (samtykke === false) this.samtykke = false; if (rett === false) this.rett = false }
}
// 401 og 403 fra Skjoldlab betyr at koblingen ikke virker (ikke at brukeren er logget ut av Glimt): de blir 409 her.
const statusFra = s => (s === 401 || s === 403 ? 409 : [400, 404, 409, 429, 503].includes(s) ? s : 502);
const kodeFra = (s, d) => (d && d.samtykke === false ? 'skjoldlab-samtykke' : d && d.rett === false ? 'skjoldlab-rett' : s === 401 || s === 403 ? 'skjoldlab-kobling' : 'skjoldlab');

/** Skjoldlab-adressen ut fra en Ollama-adresse som peker på inngangen (…/api/ai/ollama), eller ''. */
function skjoldlabFraOllama(urler) {
  for (const u of urler || []) { const m = /^(https?:\/\/.+?)\/api\/ai\/ollama$/.exec(trim(u)); if (m) return m[1] }
  return '';
}

function lagSkjoldlab({ base, nokkel, fetch: hent = fetch }) {
  const adresse = () => trim(base());
  const klar = () => !!(adresse() && nokkel());

  async function kall(metode, sti, { lenke, kropp, signal, tidMs = 15000 } = {}) {
    if (!klar()) throw new SkjoldlabFeil('Glimt i Skjoldlab er ikke satt opp. Admin setter adressen og nøkkelen til Skjoldlab (Innstillinger → Ollama).', { status: 503 });
    let r;
    try {
      r = await hent(adresse() + TJENESTE + sti, { method: metode, signal: signal || AbortSignal.timeout(tidMs),
        headers: { authorization: `Bearer ${nokkel()}`, accept: 'application/json', ...(lenke ? { 'x-skjold-glimt-lenke': lenke } : {}), ...(kropp !== undefined ? { 'content-type': 'application/json' } : {}) },
        body: kropp !== undefined ? JSON.stringify(kropp) : undefined });
    } catch (e) {
      if (signal && signal.aborted) throw e;
      throw new SkjoldlabFeil(`Får ikke kontakt med Skjoldlab på ${adresse()}.`, { status: 503 });
    }
    return r;
  }
  async function json(metode, sti, o = {}) {
    const r = await kall(metode, sti, o);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new SkjoldlabFeil(d.error || `Skjoldlab svarte ${r.status}`, { status: statusFra(r.status), samtykke: d.samtykke, rett: d.rett, kode: kodeFra(r.status, d) });
    return d;
  }
  /** Svaret som NDJSON-hendelser (de samme som Glimt bruker selv). */
  async function* strøm(sti, kropp, { lenke, signal }) {
    const r = await kall('POST', sti, { lenke, kropp, signal });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      throw new SkjoldlabFeil(d.error || `Skjoldlab svarte ${r.status}`, { status: statusFra(r.status), samtykke: d.samtykke, kode: kodeFra(r.status, d) });
    }
    const dek = new TextDecoder();
    let buf = '';
    for await (const b of r.body) {
      buf += dek.decode(b, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l) { try { yield JSON.parse(l) } catch (e) { /* halv linje */ } } }
    }
    if (buf.trim()) { try { yield JSON.parse(buf) } catch (e) { /* */ } }
  }
  return { klar, adresse, json, strøm };
}

module.exports = { lagSkjoldlab, skjoldlabFraOllama, SkjoldlabFeil, TJENESTE };
