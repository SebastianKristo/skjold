// Skjold Glimt · tjeneste-API-et for de andre Skjold-tjenestene (f.eks. Skjold Notat). Se glimt/docs/KONTRAKT.md.
//
//   POST /api/v1/chat               Ollama-formatet (/api/chat): { model?, messages, stream?, think?, options? }
//   GET  /api/v1/modeller           modellene (også /api/v1/models)
//   POST /v1/chat/completions       OpenAI-kompatibelt (strømming med SSE)
//   GET  /v1/models                 OpenAI-kompatibel modelliste
//
// Alt krever «Authorization: Bearer <nøkkel>»: en tjenestenøkkel (glk_…, lages under Innstillinger → Tjenestenøkler),
// GLIMT_TJENESTENOKKEL, eller et Skjold-tjenestetoken med scopet glimt.chat. Samtalene lagres ikke.
'use strict';
const crypto = require('crypto');

const MAKS = 8 << 20;
const ROLLER = new Set(['system', 'user', 'assistant', 'tool']);

function lesJson(req) {
  return new Promise((ok, nei) => {
    const b = []; let n = 0, stor = false;
    req.on('data', d => { n += d.length; if (n > MAKS) stor = true; else b.push(d) });
    req.on('end', () => {
      if (stor) return nei(Object.assign(new Error('For stor forespørsel.'), { status: 413 }));
      try { const j = JSON.parse(Buffer.concat(b).toString('utf8') || '{}'); ok(j && typeof j === 'object' ? j : {}) } catch (e) { nei(Object.assign(new Error('Ugyldig JSON.'), { status: 400 })) }
    });
    req.on('error', nei);
  });
}

/** OpenAI-innhold (tekst eller liste med deler) → { tekst, bilder } for Ollama. */
function fraOpenAi(innhold) {
  if (typeof innhold === 'string') return { tekst: innhold, bilder: [] };
  let tekst = ''; const bilder = [];
  for (const d of Array.isArray(innhold) ? innhold : []) {
    if (d && d.type === 'text') tekst += (tekst ? '\n' : '') + String(d.text || '');
    else if (d && d.type === 'image_url') {
      const u = String((d.image_url && d.image_url.url) || d.image_url || '');
      const m = /^data:image\/[\w.+-]+;base64,(.+)$/.exec(u);
      if (m) bilder.push(m[1]);
    }
  }
  return { tekst, bilder };
}

// Valgene som slippes videre til Ollama, med grenser. Andre (num_gpu, num_thread, use_mmap …) styrer maskinen til
// eieren og kan ikke settes utenfra. num_ctx har samme tak som i appen.
const VALG = { temperature: [0, 2], top_p: [0, 1], top_k: [1, 1000], min_p: [0, 1], num_predict: [-2, 131072], num_ctx: [256, 1048576],
  seed: [-2147483648, 2147483647], repeat_penalty: [0, 5], presence_penalty: [-2, 2], frequency_penalty: [-2, 2], repeat_last_n: [-1, 32768] };
function rensValg(o) {
  const ut = {};
  for (const [k, [min, maks]] of Object.entries(VALG)) {
    const n = Number(o && o[k]);
    if (o && o[k] !== undefined && o[k] !== null && o[k] !== '' && Number.isFinite(n)) ut[k] = Math.min(maks, Math.max(min, n));
  }
  if (ut.num_ctx !== undefined) ut.num_ctx = Math.round(ut.num_ctx);
  if (o && o.stop !== undefined) ut.stop = [].concat(o.stop).slice(0, 8).map(x => String(x).slice(0, 200));
  return ut;
}

const FEIL_GRENSE = 20, FEIL_VINDU = 10 * 60e3, SAMTIDIG = 4;

function lagV1({ ollama, velgModell, godkjenn, log = () => {}, ip = req => String(req.socket && req.socket.remoteAddress || '') }) {
  // Feil nøkler: høyst 20 per adresse på ti minutter. Gyldige nøkler: høyst fire forespørsler samtidig per nøkkel.
  const feil = new Map(), aktive = new Map();
  const json = (res, status, data) => { if (res.headersSent) return; res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)) };
  const oaFeil = (res, status, melding, type = 'invalid_request_error') => json(res, status, { error: { message: melding, type, code: status } });

  function sjekkMeldinger(liste) {
    if (!Array.isArray(liste) || !liste.length) throw Object.assign(new Error('messages må være en liste med minst én melding.'), { status: 400 });
    if (liste.length > 500) throw Object.assign(new Error('For mange meldinger (høyst 500).'), { status: 400 });
    return liste.map(m => {
      if (!m || !ROLLER.has(m.role)) throw Object.assign(new Error('Hver melding trenger role: system, user eller assistant.'), { status: 400 });
      return m;
    });
  }
  function valgFra(k) {
    const o = { ...(k.options && typeof k.options === 'object' ? k.options : {}) };
    if (typeof k.temperature === 'number') o.temperature = k.temperature;
    if (typeof k.top_p === 'number') o.top_p = k.top_p;
    const maks = k.max_completion_tokens ?? k.max_tokens;
    if (typeof maks === 'number') o.num_predict = maks;
    if (typeof k.seed === 'number') o.seed = k.seed;
    if (k.stop) o.stop = [].concat(k.stop);
    return rensValg(o);
  }

  async function modeller() {
    const r = await ollama.modeller();
    return r.modeller.filter(m => !m.innbygging);
  }

  // Ollama-formatet: svaret ser ut som /api/chat fra Ollama, så klienter som snakker med Ollama kan bruke Glimt direkte.
  async function chat(req, res, kilde) {
    const k = await lesJson(req);
    const meldinger = sjekkMeldinger(k.messages).map(m => ({ role: m.role, content: String(m.content ?? ''), ...(Array.isArray(m.images) && m.images.length ? { images: m.images.map(String) } : {}) }));
    const modell = await velgModell(String(k.model || '').trim());
    const ac = new AbortController();
    res.on('close', () => { if (!res.writableEnded) ac.abort() });
    const strøm = k.stream !== false && k.stream !== undefined ? true : false;
    const tenk = k.think === undefined ? undefined : !!k.think;
    const valg = valgFra(k);
    log(`API: ${kilde.navn} → ${modell}`);
    const t0 = Date.now();
    if (strøm) {
      let startet = false;
      try {
        for await (const d of ollama.chat({ modell, meldinger, tenk, valg, signal: ac.signal })) {
          if (!startet) { res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' }); startet = true }
          if (d.ko) continue;   // køstatus fra Skjoldlab: ikke en del av svaret
          if (d.ferdig) res.write(JSON.stringify({ model: modell, created_at: new Date().toISOString(), message: { role: 'assistant', content: '' }, done: true, done_reason: d.info.grunn || 'stop',
            prompt_eval_count: d.info.tokensInn, eval_count: d.info.tokensUt, total_duration: (Date.now() - t0) * 1e6 }) + '\n');
          else res.write(JSON.stringify({ model: modell, created_at: new Date().toISOString(), message: { role: 'assistant', content: d.innhold, ...(d.tenking ? { thinking: d.tenking } : {}) }, done: false }) + '\n');
        }
      } catch (e) {
        if (ac.signal.aborted) return res.end();
        if (!startet) throw e;
        res.write(JSON.stringify({ error: e.message }) + '\n');
      }
      return res.end();
    }
    let innhold = '', tenking = '', info = {};
    for await (const d of ollama.chat({ modell, meldinger, tenk, valg, signal: ac.signal })) {
      if (d.ferdig) info = d.info; else { innhold += d.innhold; tenking += d.tenking }
    }
    return json(res, 200, { model: modell, created_at: new Date().toISOString(), message: { role: 'assistant', content: innhold, ...(tenking ? { thinking: tenking } : {}) },
      done: true, done_reason: info.grunn || 'stop', prompt_eval_count: info.tokensInn || 0, eval_count: info.tokensUt || 0, total_duration: (Date.now() - t0) * 1e6 });
  }

  // OpenAI-formatet (/v1/chat/completions).
  async function fullføringer(req, res, kilde) {
    const k = await lesJson(req);
    const meldinger = sjekkMeldinger(k.messages).map(m => {
      const { tekst, bilder } = fraOpenAi(m.content);
      return { role: m.role === 'tool' ? 'tool' : m.role, content: tekst, ...(bilder.length ? { images: bilder } : {}) };
    });
    const modell = await velgModell(String(k.model || '').trim());
    const ac = new AbortController();
    res.on('close', () => { if (!res.writableEnded) ac.abort() });
    const id = 'chatcmpl-' + crypto.randomBytes(12).toString('hex'), laget = Math.floor(Date.now() / 1000);
    const valg = valgFra(k);
    const tenk = k.reasoning_effort === 'none' ? false : undefined;
    log(`API (OpenAI): ${kilde.navn} → ${modell}`);
    if (k.stream) {
      let startet = false;
      const bit = (delta, ferdig = null, ekstra = {}) => res.write('data: ' + JSON.stringify({ id, object: 'chat.completion.chunk', created: laget, model: modell,
        choices: [{ index: 0, delta, finish_reason: ferdig }], ...ekstra }) + '\n\n');
      try {
        for await (const d of ollama.chat({ modell, meldinger, valg, tenk, signal: ac.signal })) {
          if (!startet) {
            res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
            bit({ role: 'assistant', content: '' }); startet = true;
          }
          if (d.ferdig) {
            bit({}, d.info.grunn === 'length' ? 'length' : 'stop', k.stream_options && k.stream_options.include_usage
              ? { usage: { prompt_tokens: d.info.tokensInn, completion_tokens: d.info.tokensUt, total_tokens: d.info.tokensInn + d.info.tokensUt } } : {});
          } else {
            if (d.tenking) bit({ reasoning_content: d.tenking });
            if (d.innhold) bit({ content: d.innhold });
          }
        }
        res.write('data: [DONE]\n\n');
      } catch (e) {
        if (ac.signal.aborted) return res.end();
        if (!startet) throw e;
        res.write('data: ' + JSON.stringify({ error: { message: e.message, type: 'server_error' } }) + '\n\n');
      }
      return res.end();
    }
    let innhold = '', tenking = '', info = {};
    for await (const d of ollama.chat({ modell, meldinger, valg, tenk, signal: ac.signal })) {
      if (d.ferdig) info = d.info; else { innhold += d.innhold; tenking += d.tenking }
    }
    return json(res, 200, { id, object: 'chat.completion', created: laget, model: modell,
      choices: [{ index: 0, message: { role: 'assistant', content: innhold, ...(tenking ? { reasoning_content: tenking } : {}) }, finish_reason: info.grunn === 'length' ? 'length' : 'stop' }],
      usage: { prompt_tokens: info.tokensInn || 0, completion_tokens: info.tokensUt || 0, total_tokens: (info.tokensInn || 0) + (info.tokensUt || 0) } });
  }

  return {
    async håndter(req, res, url) {
      const p = url.pathname, m = req.method;
      const kjent = ['/api/v1/chat', '/api/v1/modeller', '/api/v1/models', '/v1/chat/completions', '/v1/models'];
      if (!kjent.includes(p)) return false;
      const openai = p.startsWith('/v1/');
      const adr = ip(req), f = feil.get(adr);
      if (f && f.n >= FEIL_GRENSE && Date.now() - f.at < FEIL_VINDU) {
        return (openai ? oaFeil(res, 429, 'For mange feil nøkler. Vent ti minutter.', 'rate_limit_error') : json(res, 429, { error: 'For mange feil nøkler. Vent ti minutter.' })), true;
      }
      const kilde = await godkjenn(req);
      if (!kilde) {
        feil.set(adr, f && Date.now() - f.at < FEIL_VINDU ? { n: f.n + 1, at: f.at } : { n: 1, at: Date.now() });
        if (feil.size > 5000) for (const [a, x] of feil) if (Date.now() - x.at >= FEIL_VINDU) feil.delete(a);
        res.setHeader('WWW-Authenticate', 'Bearer realm="Skjold Glimt"');
        return openai ? oaFeil(res, 401, 'Mangler eller ugyldig tjenestenøkkel (Authorization: Bearer glk_…).', 'authentication_error')
          : json(res, 401, { error: 'Mangler eller ugyldig tjenestenøkkel (Authorization: Bearer glk_…).' }), true;
      }
      const nøkkel = kilde.id || kilde.navn, n = aktive.get(nøkkel) || 0;
      if (n >= SAMTIDIG) return (openai ? oaFeil(res, 429, 'For mange samtidige forespørsler med denne nøkkelen.', 'rate_limit_error') : json(res, 429, { error: 'For mange samtidige forespørsler med denne nøkkelen.' })), true;
      aktive.set(nøkkel, n + 1);
      try {
        if ((p === '/api/v1/modeller' || p === '/api/v1/models') && m === 'GET') {
          const l = await modeller();
          return json(res, 200, { models: l.map(x => ({ name: x.navn, model: x.navn, size: x.storrelse, details: { family: x.familie, parameter_size: x.parametre, quantization_level: x.kvantisering } })) }), true;
        }
        if (p === '/v1/models' && m === 'GET') {
          const l = await modeller();
          return json(res, 200, { object: 'list', data: l.map(x => ({ id: x.navn, object: 'model', created: x.endret ? Math.floor(Date.parse(x.endret) / 1000) || 0 : 0, owned_by: 'skjold-glimt' })) }), true;
        }
        if (p === '/api/v1/chat' && m === 'POST') return await chat(req, res, kilde), true;
        if (p === '/v1/chat/completions' && m === 'POST') return await fullføringer(req, res, kilde), true;
        return (openai ? oaFeil(res, 405, 'Metoden er ikke tillatt.') : json(res, 405, { error: 'Metoden er ikke tillatt.' })), true;
      } catch (e) {
        const status = e.status || 500;
        if (status >= 500 && !e.kode) log('API-feil: ' + e.message);
        if (res.headersSent) { try { res.end() } catch (x) { /* lukket */ } return true }
        return (openai ? oaFeil(res, status, e.message, status >= 500 ? 'server_error' : 'invalid_request_error') : json(res, status, { error: e.message })), true;
      } finally {
        const igjen = (aktive.get(nøkkel) || 1) - 1;
        if (igjen > 0) aktive.set(nøkkel, igjen); else aktive.delete(nøkkel);
      }
    },
  };
}

module.exports = { lagV1, fraOpenAi, rensValg };
