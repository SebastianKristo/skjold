import Anthropic from '@anthropic-ai/sdk';
import { forAi } from './lenker.js';

// USD per million tokens (inn, ut) for budsjettestimat. Ukjente modeller regnes som Opus.
const CLAUDE_PRICE = { opus: [4, 20], sonnet: [2, 10], haiku: [0.1, 0.5], fable: [10, 50] };
const USD_NOK = 10.5;
const SYSTEM = 'Du er Skjold Notat AI, en hjelpsom assistent i notatappen Skjold Notat. Svar kort og på norsk. Lenker til andre sider skrives [[Sidenavn]].';
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';

const on = v => v === 'true';
const price = model => CLAUDE_PRICE[Object.keys(CLAUDE_PRICE).find(k => model.includes(k)) || 'opus'];
const month = () => new Date().toISOString().slice(0, 7);
class AIError extends Error { constructor(msg, code = 502) { super(msg); this.code = code; } }

// Leverandører som kjører lokalt (ingenting sendes ut av nettverket).
const LOCAL = ['ollama', 'openai'];
// Skytjenester med egen API-nøkkel (kan settes opp i «Sett opp KI»).
const CLOUD = ['gemini', 'claude'];

// Velger nyeste Gemini Flash fra listen: høyest versjon, så vanlig Flash foran Lite,
// stabil foran forhåndsvisning, og kortest navn. Tom streng hvis ingen finnes.
export function bestGeminiFlash(list = []) {
  const score = n => {
    const m = /^gemini-(\d+(?:\.\d+)?)-flash/.exec(n);
    if (!m) return null;
    return [+m[1], /lite/.test(n) ? 0 : 1, /preview|exp/.test(n) ? 0 : 1, -n.length];
  };
  const cmp = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
  let best = '', bs = null;
  for (const n of list) { const sc = score(n); if (sc && (!bs || cmp(sc, bs) > 0)) { best = n; bs = sc; } }
  if (!best && list.includes('gemini-flash-latest')) return 'gemini-flash-latest';
  return best;
}

// Adressen til en OpenAI-kompatibel server (mlx_lm.server, LM Studio, oMLX …). /v1 legges til hvis den mangler.
export function openaiBase(url = '') {
  const u = String(url).trim().replace(/\/+$/, '');
  if (!u) return '';
  return /\/v\d+$/.test(u) ? u : u + '/v1';
}

// Leser SSE-linjer («data: …») fra en strøm.
async function* sseData(body) {
  const dec = new TextDecoder(); let buf = '';
  const lines = function* (final) {
    let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line.startsWith('data:')) yield line.slice(5).trim(); }
    if (final && buf.trim().startsWith('data:')) { yield buf.trim().slice(5).trim(); buf = ''; }
  };
  for await (const chunk of body) { buf += dec.decode(chunk, { stream: true }); yield* lines(false); }
  buf += dec.decode(); yield* lines(true);
}

export function createAI({ db, settings }) {
  const ollamaUrl = () => (settings.ollama_url || '').trim().replace(/\/+$/, '');
  const openaiUrl = () => openaiBase(settings.openai_url);
  const openaiHeaders = () => ({ 'Content-Type': 'application/json', ...(settings.openai_key ? { Authorization: 'Bearer ' + settings.openai_key } : {}) });
  // Nøkkelen sendes i en header, ikke i adressen, så den havner aldri i logger eller feilmeldinger.
  const geminiHeaders = () => ({ 'Content-Type': 'application/json', 'x-goog-api-key': settings.gemini_key });
  const claude = () => new Anthropic({ apiKey: settings.claude_key });
  let geminiCache = [];

  const usage = async () => +((await db.query('SELECT coalesce(sum(cost_nok),0) n FROM ai_usage WHERE month=$1 AND provider=$2', [month(), 'claude'])).rows[0].n);
  const ready = p => on(settings[p + '_enabled']) && !!({ ollama: ollamaUrl, openai: openaiUrl }[p]?.() ?? true);

  const listOllama = async () => {
    if (!on(settings.ollama_enabled) || !ollamaUrl()) return [];
    let r;
    try { r = await fetch(ollamaUrl() + '/api/tags', { signal: AbortSignal.timeout(4000) }); }
    catch { throw new AIError(`Ollama: får ikke kontakt med ${ollamaUrl()}`); }
    if (!r.ok) throw new AIError('Ollama: svarte ' + r.status);
    return ((await r.json()).models || []).map(m => m.name).filter(n => !/embed/.test(n));
  };
  const listOpenai = async () => {
    if (!on(settings.openai_enabled) || !openaiUrl()) return [];
    let r;
    try { r = await fetch(openaiUrl() + '/models', { headers: openaiHeaders(), signal: AbortSignal.timeout(5000) }); }
    catch { throw new AIError(`Lokal KI: får ikke kontakt med ${openaiUrl()}`); }
    if (r.status === 401 || r.status === 403) throw new AIError('Lokal KI: serveren krever en gyldig API-nøkkel');
    if (!r.ok) throw new AIError('Lokal KI: svarte ' + r.status);
    const j = await r.json().catch(() => ({}));
    return (j.data || j.models || []).map(m => m.id || m.name).filter(n => n && !/embed/i.test(n));
  };
  const listGemini = async () => {
    if (!on(settings.gemini_enabled) || !settings.gemini_key) return [];
    const r = await fetch(`${GEMINI}/models?pageSize=200`, { headers: geminiHeaders(), signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new AIError('Gemini: ' + ((await r.json().catch(() => ({}))).error?.message || r.status));
    geminiCache = ((await r.json()).models || [])
      .filter(m => m.supportedGenerationMethods?.includes('generateContent') && /^models\/gemini/.test(m.name) && !/embedding|tts|image|live|aqa|audio/.test(m.name))
      .map(m => m.name.slice(7));
    return geminiCache;
  };
  const listClaude = async () => {
    if (!on(settings.claude_enabled) || !settings.claude_key) return [];
    const ids = [];
    try { for await (const m of claude().models.list()) ids.push(m.id); }
    catch (e) { throw new AIError(e instanceof Anthropic.AuthenticationError ? 'Claude: ugyldig API-nøkkel' : `Claude: ${e.message}`); }
    return ids;
  };
  const lists = { ollama: listOllama, openai: listOpenai, gemini: listGemini, claude: listClaude };

  // Alle modeller som "leverandør:modell". suggested er forslaget per leverandør (Gemini: nyeste Flash).
  async function models() {
    const out = [], errors = {}, suggested = {};
    for (const [p, f] of Object.entries(lists)) {
      try {
        const l = await f(); out.push(...l.map(m => `${p}:${m}`));
        if (p === 'gemini' && l.length) suggested.gemini = bestGeminiFlash(l) || l[0];
        if (p === 'claude' && l.length) suggested.claude = bestClaude(l);
      } catch (e) { errors[p] = e.message; }
    }
    return { models: out, errors, suggested };
  }

  // Claude: modellen i innstillingene hvis den finnes, ellers den første i listen (nyeste først).
  const bestClaude = l => l.includes(settings.claude_model) ? settings.claude_model : l[0] || '';

  // «Sett opp KI»: opts.key tester en nøkkel før den lagres (tom = den lagrede nøkkelen), også når leverandøren er av.
  // Nøkkelen brukes bare i dette kallet og lagres ikke her.
  async function test(provider, opts = {}) {
    if ('key' in opts) {
      if (!CLOUD.includes(provider)) throw new AIError('Ukjent leverandør', 400);
      const key = String(opts.key ?? '').trim() || settings[provider + '_key'];
      if (!key) throw new AIError('Lim inn en API-nøkkel først', 400);
      return createAI({ db, settings: { ...settings, [provider + '_enabled']: 'true', [provider + '_key']: key } }).test(provider);
    }
    const list = lists[provider];
    if (!list) throw new AIError('Ukjent leverandør', 400);
    if (!on(settings[provider + '_enabled'])) throw new AIError('Leverandøren er slått av');
    const m = await list();
    if (!m.length) throw new AIError('Ingen modeller funnet');
    const suggested = provider === 'gemini' ? bestGeminiFlash(m) : provider === 'claude' ? bestClaude(m) : '';
    return { ok: true, models: m.length, list: m, ...(suggested ? { suggested } : {}) };
  }

  // --- strømming per leverandør; hver bit tekst gis ut med yield ---
  async function* ollamaStream(model, system, prompt) {
    if (!ollamaUrl()) throw new AIError('Ollama er ikke satt opp', 503);
    const r = await fetch(ollamaUrl() + '/api/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, system, prompt, stream: true }) });
    if (!r.ok) throw new AIError('Ollama: ' + (await r.text()));
    const dec = new TextDecoder(); let buf = '';
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true });
      let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line.trim()) try { yield JSON.parse(line).response || ''; } catch {} }
    }
    if (buf.trim()) try { yield JSON.parse(buf).response || ''; } catch {}
  }

  // OpenAI-kompatibel: POST /v1/chat/completions med stream (SSE). Tåler servere som svarer med vanlig JSON.
  async function* openaiStream(model, system, prompt) {
    if (!openaiUrl()) throw new AIError('Lokal KI er ikke satt opp', 503);
    let r;
    try {
      r = await fetch(openaiUrl() + '/chat/completions', { method: 'POST', headers: openaiHeaders(),
        body: JSON.stringify({ model, stream: true, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] }) });
    } catch { throw new AIError(`Lokal KI: får ikke kontakt med ${openaiUrl()}`); }
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new AIError('Lokal KI: ' + (j.error?.message || j.error || r.status), r.status === 401 ? 401 : 502); }
    if (/application\/json/.test(r.headers.get('content-type') || '')) { yield (await r.json()).choices?.[0]?.message?.content || ''; return; }
    for await (const d of sseData(r.body)) {
      if (d === '[DONE]') return;
      try { yield JSON.parse(d).choices?.[0]?.delta?.content || ''; } catch {}
    }
  }

  async function* geminiStream(model, system, prompt) {
    if (!settings.gemini_key) throw new AIError('Gemini: API-nøkkel mangler', 503);
    const r = await fetch(`${GEMINI}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
      method: 'POST', headers: geminiHeaders(),
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }] }) });
    if (r.status === 429) throw new AIError('Gemini: grensen for gratis nivå er nådd (per minutt eller døgn)', 429);
    if (!r.ok) throw new AIError('Gemini: ' + ((await r.json().catch(() => ({}))).error?.message || r.status));
    let blocked = '';
    for await (const d of sseData(r.body)) {
      let j; try { j = JSON.parse(d); } catch { continue; }
      const c = j.candidates?.[0];
      // Tankedeler (thought) vises ikke, bare selve svaret.
      yield (c?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
      if (j.promptFeedback?.blockReason || c?.finishReason === 'SAFETY') blocked = '\n\n(Gemini stoppet svaret av sikkerhetshensyn.)';
    }
    if (blocked) yield blocked;
  }

  async function* claudeStream(model, system, prompt) {
    const budget = +settings.claude_budget;
    if (budget > 0 && (await usage()) >= budget) throw new AIError(`Claude: månedsbudsjettet på ${budget} kr er brukt opp`, 402);
    const stream = claude().beta.messages.stream({
      model, max_tokens: 16000, system,
      messages: [{ role: 'user', content: prompt }],
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default'
    });
    try {
      for await (const ev of stream) if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') yield ev.delta.text;
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new AIError('Claude: ugyldig API-nøkkel', 401);
      if (e instanceof Anthropic.RateLimitError) throw new AIError('Claude: for mange forespørsler, prøv igjen snart', 429);
      if (e instanceof Anthropic.APIError) throw new AIError(`Claude: ${e.message}`, e.status || 502);
      throw e;
    }
    const msg = await stream.finalMessage();
    const [pin, pout] = price(model), u = msg.usage || {};
    const cost = ((u.input_tokens || 0) * pin + (u.output_tokens || 0) * pout) / 1e6 * USD_NOK;
    await db.query('INSERT INTO ai_usage(month, provider, cost_nok) VALUES ($1,$2,$3)', [month(), 'claude', cost]);
    if (msg.stop_reason === 'refusal') yield '\n\n(Claude avslo forespørselen.)';
  }

  const streams = { ollama: ollamaStream, openai: openaiStream, gemini: geminiStream, claude: claudeStream };

  // Lokal leverandør for private sider og reserve: valgt reserve hvis den er lokal og klar, ellers den første som er klar.
  const localProvider = () => LOCAL.includes(settings.fallback) && ready(settings.fallback) ? settings.fallback : LOCAL.find(ready) || 'ollama';
  const NAMES = { ollama: 'Ollama', openai: 'lokal KI', gemini: 'Gemini', claude: 'Claude' };

  // Finner modell for en leverandør når ingen er valgt: standardmodellen hvis den hører til leverandøren,
  // så leverandørens egen modell, og ellers den første som finnes (Gemini: nyeste Flash).
  async function pickModel(provider, name) {
    const def = (settings.default_model || '').startsWith(provider + ':') ? settings.default_model.slice(provider.length + 1) : '';
    if (LOCAL.includes(provider)) {
      const avail = await lists[provider]().catch(() => []);
      if (name && (!avail.length || avail.includes(name))) return name;
      const own = settings[provider + '_model'] || '';
      return [def, own].find(m => m && avail.includes(m)) || avail[0] || name || def || own || (provider === 'ollama' ? 'llama3.1:8b' : '');
    }
    if (name) return name;
    if (def) return def;
    if (settings[provider + '_model']) return settings[provider + '_model'];
    if (provider === 'gemini') {
      const l = geminiCache.length ? geminiCache : await listGemini().catch(() => []);
      return bestGeminiFlash(l) || 'gemini-2.5-flash';
    }
    return '';
  }

  // Velger leverandør og modell, med reserve til lokal KI hvis en skytjeneste feiler.
  // pages er arbeidsområdet til brukeren: lenker som [[#id]] i teksten blir [[Tittel]] før den sendes til KI.
  async function run({ model, prompt, context = {} }, write, { pages = {} } = {}) {
    prompt = forAi(String(prompt ?? ''), pages);
    let [provider, ...rest] = (model || settings.default_model || '').split(':'); let name = rest.join(':');
    if (!streams[provider]) { provider = localProvider(); name = ''; }
    const notes = [];
    if (!LOCAL.includes(provider) && context.private && on(settings.private_local)) { provider = localProvider(); name = ''; notes.push(`Privat side – bruker ${NAMES[provider]}.`); }
    if (!on(settings[provider + '_enabled'])) {
      const was = provider; provider = localProvider();
      if (provider === was || !ready(provider)) throw new AIError(`${NAMES[was]} er slått av i innstillingene`, 503);
      name = ''; notes.push(`${NAMES[was]} er slått av – bruker ${NAMES[provider]}.`);
    }
    name = await pickModel(provider, name);
    if (!name) throw new AIError(`Ingen modell funnet for ${NAMES[provider]}`, 503);
    const system = SYSTEM + (context.text ? `\n\nSiden brukeren har åpen:\n"""\n${forAi(String(context.text), pages).slice(0, 30000)}\n"""` : '');

    const go = async (p, m) => { let any = false; for await (const t of streams[p](m, system, prompt)) { if (t) { any = true; write(t); } } return any; };
    if (notes.length) write(notes.join(' ') + '\n\n');
    try { await go(provider, name); return { provider, model: name }; }
    catch (e) {
      const fb = settings.fallback;
      if (LOCAL.includes(provider) || !LOCAL.includes(fb) || !ready(fb)) throw e;
      write(`(${e.message.replace(/\.$/, '')}. Bruker ${NAMES[fb]} i stedet.)\n\n`);
      const m = await pickModel(fb, '');
      await go(fb, m); return { provider: fb, model: m, fallback: true };
    }
  }

  return { models, test, run, usage, AIError };
}
