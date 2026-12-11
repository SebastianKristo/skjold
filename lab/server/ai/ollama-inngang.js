// Ollama-inngangen: andre Skjold-tjenester (Skjold Glimt) snakker med husets Ollama gjennom Skjoldlab, som om det var Ollama.
//
// Hvorfor: Skjoldlab eier Ollama, og alle AI-kall går gjennom køen i server/ai/gate.js (én modell om gangen, gruppering per
// modell, ingen tvungen utlasting). En tjeneste som snakket rett med Ollama, gikk utenom køen: den kunne laste inn en annen
// modell midt i en brief eller en kvittering. Nå går kallene i køen med prioriteten «ekstern», under bakgrunn, så Skjoldlabs
// egne kall alltid går foran. Ollama (port 11434) eksponeres fortsatt aldri.
//
// Montert på /api/ai/ollama. Tilgang: «Authorization: Bearer skl_…» (tjenestenøkkel, se server/ai/tjenestenokler.js).
//   GET  /                 → «Ollama is running» (som Ollama)
//   GET  /api/version      → {version, skjoldlab:{inngang:true, versjon}}
//   GET  /api/tags         → bare lokale Ollama-modeller (ingen sky-modeller), filtrert med nøkkelens modelliste
//   POST /api/show {model} → som Ollama (bare tillatte, lokale modeller)
//   POST /api/chat         → som Ollama: NDJSON-strøm (stream:true, standard) eller ett JSON-svar (stream:false)
//        Bare ren chat: verktøy (tools) og tool-meldinger fjernes, ingen data fra Skjoldlab legges til. keep_alive og num_ctx
//        styres av køen. Tenking (message.thinking) sendes videre, unntatt når klienten sendte think:false.
//        Køstatus: mens kallet venter i køen, kommer linjer med tomt innhold og feltet skjoldlab:
//          {"model":…,"message":{"role":"assistant","content":""},"done":false,"skjoldlab":{"ko":"venter","plass":2}}
//        hvert 5. sekund, og {"skjoldlab":{"ko":"i_gang","kald":…}} når kallet starter. Kald modell (må lastes inn): den linja
//        kommer alltid, også uten kø. Vanlige Ollama-klienter ser bare tomme biter.
//        Klienten lukker forbindelsen → kallet tas ut av køen, eller avbrytes hos Ollama.
// Feil har Ollamas form: {error:"…"} med HTTP-status (401 nøkkel, 403 modell, 429 grense, 502/504 Ollama).
import { Hono } from 'hono';
import { settings as fhSettings } from '../finans/db.js';
import { OWNER } from '../db.js';
import { gateChat, GateError, maskSecrets } from './gate.js';
import { tjenesteNokkelFra, slippInn } from './tjenestenokler.js';

export const KO_PING_MS = { ms: 5000 }; // tester setter den lavere
const ollamaBase = () => { try { return String(fhSettings(OWNER).ollamaUrl || '').replace(/\/+$/, ''); } catch { return ''; } };
const F = (u, i) => globalThis.fetch(u, i);
const feil = (c, error, status, extra = {}) => c.json({ error, ...extra }, status, { 'Cache-Control': 'no-store' });

/** Sky-modeller i Ollama (modellnavn med «cloud», eller remote_host) slippes aldri gjennom. */
export const erSky = (m) => !!(m?.remote_host || m?.remote_model || /(?:^|[:-])cloud$/i.test(String(m?.name ?? m?.model ?? m ?? '')));
const sammeModell = (a, b) => a === b || a === `${b}:latest` || `${a}:latest` === b;
const tillatt = (k, navn) => !(k.modeller ?? []).length || k.modeller.some((m) => sammeModell(m, navn));

let tagsBuf = { at: 0, base: '', modeller: null };
/** Lokale modeller fra Ollama /api/tags (buffer 15 s). Kaster GateError når Ollama ikke svarer. */
async function lokaleModeller() {
  const base = ollamaBase();
  if (!base) throw new GateError('nocontact', 'Ollama-adressen er ikke satt i Skjoldlab', { status: 503 });
  if (tagsBuf.modeller && tagsBuf.base === base && Date.now() - tagsBuf.at < 15_000) return tagsBuf.modeller;
  let r;
  try { r = await F(`${base}/api/tags`, { signal: AbortSignal.timeout(6000) }); } catch (e) { throw new GateError('nocontact', `Ollama svarer ikke (${e?.cause?.code || e?.name || 'nettverk'})`, { status: 502 }); }
  if (!r.ok) throw new GateError('http', `Ollama svarte ${r.status}`, { status: 502 });
  const j = await r.json().catch(() => ({}));
  const modeller = (Array.isArray(j.models) ? j.models : []).filter((m) => !erSky(m));
  tagsBuf = { at: Date.now(), base, modeller };
  return modeller;
}
/** Tester: tøm bufferen. */
export const _nullstillInngang = () => { tagsBuf = { at: 0, base: '', modeller: null }; };

/** Finnes modellen lokalt, og får nøkkelen bruke den? → null eller [melding, status] */
async function sjekkModell(k, navn) {
  if (!navn || typeof navn !== 'string') return ['Feltet model mangler', 400];
  if (erSky(navn)) return [`Sky-modeller kan ikke brukes gjennom Skjoldlab («${navn}»)`, 403];
  if (!tillatt(k, navn)) return [`Nøkkelen «${k.navn}» har ikke tilgang til modellen «${navn}»`, 403];
  const lokale = await lokaleModeller();
  if (!lokale.some((m) => sammeModell(m.name ?? m.model, navn))) return [`model '${navn}' not found`, 404];
  return null;
}

const ROLLER = new Set(['system', 'user', 'assistant']);
/** Bare ren chat: rolle, tekst og bilder. Verktøy og tool-meldinger tas bort. */
export function rensMeldinger(liste) {
  return (Array.isArray(liste) ? liste : []).filter((m) => m && ROLLER.has(m.role)).map((m) => ({
    role: m.role, content: typeof m.content === 'string' ? m.content : String(m.content ?? ''),
    ...(Array.isArray(m.images) && m.images.length ? { images: m.images.filter((x) => typeof x === 'string').slice(0, 8) } : {}),
  }));
}
const VALG = new Set(['temperature', 'top_p', 'top_k', 'min_p', 'num_predict', 'num_ctx', 'repeat_penalty', 'repeat_last_n', 'presence_penalty', 'frequency_penalty', 'seed', 'stop', 'mirostat', 'mirostat_eta', 'mirostat_tau', 'tfs_z', 'typical_p']);
const rensValg = (o) => (o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([k]) => VALG.has(k))) : {});
const SLUTTFELT = ['done_reason', 'total_duration', 'load_duration', 'prompt_eval_count', 'prompt_eval_duration', 'eval_count', 'eval_duration'];
const statusFra = (e) => (e?.kind === 'cancelled' ? 499 : e?.kind === 'nocontact' ? 502 : e?.kind === 'load_timeout' || e?.kind === 'idle_timeout' ? 504
  : e?.status === 404 ? 404 : e?.status === 400 ? 400 : e?.kind === 'memory' ? 507 : 502);
const meldingFra = (e) => maskSecrets(e?.ollamaError && e.status === 404 ? e.ollamaError : e?.message ?? String(e));

export const ollamaInngangApi = new Hono();

// Tilgang: bare tjenestenøkler (ikke økt eller app-token – inngangen er for tjenester, ikke for personer).
ollamaInngangApi.use('*', async (c, next) => {
  const k = tjenesteNokkelFra(c);
  if (!k) return feil(c, c.req.header('authorization') ? 'Ugyldig tjenestenøkkel' : 'Tjenestenøkkel mangler (Authorization: Bearer …). Lag en i Skjoldlab: Innstillinger → Glimt og AI → AI → Tjenester.', 401);
  c.set('tjenestenokkel', k);
  await next();
});

ollamaInngangApi.get('/', (c) => c.text('Ollama is running'));
ollamaInngangApi.on('HEAD', '/', (c) => c.body(null, 200));

ollamaInngangApi.get('/api/version', async (c) => {
  const base = ollamaBase();
  let version = '';
  if (base) { try { const r = await F(`${base}/api/version`, { signal: AbortSignal.timeout(4000) }); if (r.ok) version = (await r.json().catch(() => ({}))).version ?? ''; else return feil(c, `Ollama svarte ${r.status}`, 502); } catch { return feil(c, 'Ollama svarer ikke', 502); } }
  else return feil(c, 'Ollama-adressen er ikke satt i Skjoldlab', 503);
  let versjon = null;
  try { versjon = (await import('../system/flags-crashes.js')).ownVersion51(); } catch { /* */ }
  return c.json({ version, skjoldlab: { inngang: true, versjon, ko: true } }, 200, { 'Cache-Control': 'no-store' });
});

ollamaInngangApi.get('/api/tags', async (c) => {
  const k = c.get('tjenestenokkel');
  try {
    const modeller = (await lokaleModeller()).filter((m) => tillatt(k, m.name ?? m.model));
    return c.json({ models: modeller }, 200, { 'Cache-Control': 'no-store' });
  } catch (e) { return feil(c, meldingFra(e), statusFra(e)); }
});

ollamaInngangApi.post('/api/show', async (c) => {
  const k = c.get('tjenestenokkel');
  const b = await c.req.json().catch(() => ({}));
  const navn = b?.model ?? b?.name;
  try {
    const nei = await sjekkModell(k, navn);
    if (nei) return feil(c, nei[0], nei[1]);
    const r = await F(`${ollamaBase()}/api/show`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: navn }), signal: AbortSignal.timeout(8000) });
    const t = await r.text();
    return c.body(t, r.ok ? 200 : r.status === 404 ? 404 : 502, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  } catch (e) { return feil(c, meldingFra(e), statusFra(e)); }
});

ollamaInngangApi.post('/api/chat', async (c) => {
  const k = c.get('tjenestenokkel');
  const b = await c.req.json().catch(() => null);
  if (!b || typeof b !== 'object') return feil(c, 'Ugyldig JSON', 400);
  const model = b.model;
  const messages = rensMeldinger(b.messages);
  if (!messages.length) return feil(c, 'Feltet messages mangler', 400);
  try { const nei = await sjekkModell(k, model); if (nei) return feil(c, nei[0], nei[1]); } catch (e) { return feil(c, meldingFra(e), statusFra(e)); }
  const slipp = slippInn(k);
  if (!slipp.ok) return c.json({ error: slipp.grunn }, 429, { 'Retry-After': String(slipp.ventS), 'Cache-Control': 'no-store' });

  const think = b.think;
  const visTenking = think !== false;
  const body = { messages, ...(Object.keys(rensValg(b.options)).length ? { options: rensValg(b.options) } : {}), ...(think !== undefined ? { think } : {}),
    ...(b.format && (typeof b.format === 'string' || typeof b.format === 'object') ? { format: b.format } : {}) };
  const ac = new AbortController();
  const avbryt = () => { if (!ac.signal.aborted) ac.abort(new Error('Klienten lukket forbindelsen')); };
  c.req.raw.signal?.addEventListener?.('abort', avbryt, { once: true });
  const bilder = messages.some((m) => m.images?.length);
  const linje = (j) => {
    const msg = j.message ?? {};
    const ut = { model, created_at: j.created_at ?? new Date().toISOString(), message: { role: 'assistant', content: msg.content ?? '', ...(visTenking && msg.thinking ? { thinking: msg.thinking } : {}) }, done: !!j.done };
    if (j.done) for (const f of SLUTTFELT) if (j[f] !== undefined) ut[f] = j[f];
    return ut;
  };
  const felles = { model, body, priority: 'ekstern', backend: 'ollama', short: false, allowThink: !!think, image: bilder, signal: ac.signal, label: `Ekstern · ${k.navn}` };

  if (b.stream === false) {
    try {
      const r = await gateChat(felles);
      const fin = r.final ?? {};
      const ut = linje({ ...fin, message: { content: r.content, thinking: r.thinking }, done: true });
      return c.json(ut, 200, { 'Cache-Control': 'no-store', 'X-Skjoldlab-Inngang': '1' });
    } catch (e) { return feil(c, meldingFra(e), statusFra(e)); }
    finally { slipp.ferdig(); c.req.raw.signal?.removeEventListener?.('abort', avbryt); }
  }

  // Strømming. Svaret (status og headere) sendes først når noe skal skrives, så en feil før det blir en vanlig HTTP-feil.
  const enc = new TextEncoder();
  let ctrl = null, lukket = false, ventet = false, ping = null;
  const ko = [];
  const skriv = (o) => { if (lukket) return; const s = enc.encode(`${JSON.stringify(o)}\n`); if (ctrl) { try { ctrl.enqueue(s); } catch { /* lukket */ } } else ko.push(s); startet(); };
  let startet = () => {};
  const forste = new Promise((res) => { startet = () => res('data'); });
  const koLinje = (status, extra = {}) => ({ model, created_at: new Date().toISOString(), message: { role: 'assistant', content: '' }, done: false, skjoldlab: { ko: status, ...extra } });
  const stoppPing = () => { if (ping) { clearInterval(ping); ping = null; } };
  const jobb = gateChat({ ...felles,
    onQueue: ({ position }) => {
      ventet = true;
      skriv(koLinje('venter', { plass: position }));
      stoppPing();
      ping = setInterval(() => skriv(koLinje('venter', { plass: position })), KO_PING_MS.ms);
      ping.unref?.();
    },
    // Kald modell: si fra også når kallet ikke ventet, så klienten kan vise «Laster inn modellen …» i stedet for å se ut som den henger.
    onStart: ({ cold }) => { stoppPing(); if (ventet || cold) skriv(koLinje('i_gang', { kald: !!cold })); },
    onChunk: async (j) => {
      if (j.error) return;
      const ut = linje(j);
      if (!ut.done && !ut.message.content && !ut.message.thinking) return;
      skriv(ut);
    },
  }).then(() => null, (e) => e).finally(() => { stoppPing(); slipp.ferdig(); c.req.raw.signal?.removeEventListener?.('abort', avbryt); });

  const hva = await Promise.race([forste, jobb.then((e) => ({ e }))]);
  if (hva !== 'data') {
    const e = hva.e;
    if (e) { if (e.kind !== 'cancelled') console.warn(`[ai-inngang] «${k.navn}» ${model}: ${meldingFra(e)}`); return feil(c, meldingFra(e), statusFra(e)); }
  }
  const strom = new ReadableStream({
    start(cc) {
      ctrl = cc;
      for (const s of ko.splice(0)) cc.enqueue(s);
      jobb.then((e) => {
        if (e && e.kind !== 'cancelled') { console.warn(`[ai-inngang] «${k.navn}» ${model}: ${meldingFra(e)}`); try { cc.enqueue(enc.encode(`${JSON.stringify({ error: meldingFra(e) })}\n`)); } catch { /* */ } }
        lukket = true;
        try { cc.close(); } catch { /* */ }
      });
    },
    cancel() { lukket = true; avbryt(); },
  });
  return new Response(strom, { status: 200, headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Skjoldlab-Inngang': '1', 'X-Accel-Buffering': 'no' } });
});

ollamaInngangApi.all('*', (c) => (/\/api\/ai\/ollama\/$/.test(c.req.path) && ['GET', 'HEAD'].includes(c.req.method) ? c.text('Ollama is running') : feil(c, `Finnes ikke i Skjoldlab-inngangen: ${c.req.method} ${c.req.path}. Bare /api/chat, /api/tags, /api/show og /api/version.`, 404)));
