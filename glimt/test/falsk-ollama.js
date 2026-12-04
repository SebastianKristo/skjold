// En falsk Ollama for testene og skjermbildene: /api/version, /api/tags, /api/show og /api/chat (strømming som NDJSON).
//   node test/falsk-ollama.js [port]      (standard 11434)
// Svarene er faste, så testene vet hva som kommer. Alle forespørsler huskes i «forespørsler».
// Med skjoldlab: true oppfører den seg som Ollama-inngangen i Skjoldlab: alt under /api/ai/ollama, nøkkel påkrevd (nokkel),
// skjoldlab-feltet i /api/version og ko køstatus-linjer («venter») før svaret i /api/chat.
'use strict';
const http = require('http');

const MODELLER = [
  { name: 'llama3.2:3b', size: 2019393189, details: { family: 'llama', parameter_size: '3.2B', quantization_level: 'Q4_K_M' }, capabilities: ['completion', 'tools'] },
  { name: 'qwen3:8b', size: 5225387923, details: { family: 'qwen3', parameter_size: '8.2B', quantization_level: 'Q4_K_M' }, capabilities: ['completion', 'tools', 'thinking'] },
  { name: 'deepseek-r1:7b', size: 4683075271, details: { family: 'qwen2', parameter_size: '7.6B', quantization_level: 'Q4_K_M' }, capabilities: ['completion'] },
  { name: 'gemma3:12b', size: 8149190253, details: { family: 'gemma3', parameter_size: '12.2B', quantization_level: 'Q4_K_M' }, capabilities: ['completion', 'vision'] },
  { name: 'nomic-embed-text:latest', size: 274302450, details: { family: 'nomic-bert', parameter_size: '137M', quantization_level: 'F16' }, capabilities: ['embedding'] },
];

const KODESVAR = `Her er en enkel funksjon som regner ut Fibonacci-tall med memoisering:

\`\`\`python
from functools import lru_cache

@lru_cache(maxsize=None)
def fib(n: int) -> int:
    """Gir det n-te Fibonacci-tallet."""
    if n < 2:
        return n
    return fib(n - 1) + fib(n - 2)

print([fib(i) for i in range(10)])  # [0, 1, 1, 2, 3, 5, 8, 13, 21, 34]
\`\`\`

Tallene vokser omtrent som $\\varphi^n / \\sqrt{5}$, der $\\varphi = \\frac{1 + \\sqrt{5}}{2}$:

$$F_n = \\frac{\\varphi^n - \\psi^n}{\\sqrt{5}}$$

| Metode | Tid | Minne |
|---|---|---|
| Rekursiv | $O(2^n)$ | $O(n)$ |
| **Memoisert** | $O(n)$ | $O(n)$ |
| Iterativ | $O(n)$ | $O(1)$ |

> Tips: for veldig store \`n\` er den iterative varianten best.`;

function svarFor(kropp) {
  const sist = [...(kropp.messages || [])].reverse().find(m => m.role === 'user') || { content: '' };
  const system = (kropp.messages || []).find(m => m.role === 'system');
  if (system && /titler/.test(system.content)) return { innhold: /fib|kode|python/i.test(sist.content) ? 'Fibonacci i Python' : '«Hilsen og prat.»' };
  const t = String(sist.content || '');
  if (/feil-500/.test(t)) return { feil: 'model runner has unexpectedly stopped' };
  if (/sakte/.test(t)) return { innhold: Array.from({ length: 200 }, (_, i) => `ord${i} `).join(''), sakte: true };
  if (sist.images && sist.images.length) return { innhold: `Jeg ser ${sist.images.length} bilde${sist.images.length > 1 ? 'r' : ''}. Det ser ut som et skjold i gull.` };
  if (/kode|fib/i.test(t)) return { innhold: KODESVAR, tenking: 'Brukeren vil ha kode. Jeg viser en kort Python-funksjon, en formel og en tabell.' };
  if (/vedlegg/i.test(t) || /\[Vedlegg:/.test(t)) return { innhold: 'Vedlegget handler om: ' + (/\[Vedlegg: ([^\]]+)\]/.exec(t) || [, 'ukjent'])[1] };
  return { innhold: 'Du skrev: ' + t.slice(0, 200) + (system ? ' (med instruksjoner)' : '') };
}

function start({ port = 0, delayMs = 4, logg = false, skjoldlab = false, nokkel = '', ko = 0 } = {}) {
  const forespørsler = [];
  const lastet = new Set();   // modeller i minnet (/api/ps), som hos Ollama etter første kall
  const server = http.createServer((req, res) => {
    let b = '';
    req.on('data', d => { b += d });
    req.on('end', async () => {
      let kropp = {};
      try { kropp = b ? JSON.parse(b) : {} } catch (e) { /* tomt */ }
      forespørsler.push({ sti: req.url, metode: req.method, kropp, nokkel: req.headers.authorization || '' });
      if (logg) console.log(req.method, req.url);
      const ut = (s, o) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) };
      let url = req.url;
      if (skjoldlab) {
        if (!url.startsWith('/api/ai/ollama/')) return ut(404, { error: 'ukjent' });
        url = url.slice('/api/ai/ollama'.length);
        if (req.headers.authorization !== `Bearer ${nokkel}`) return ut(401, { error: 'Ugyldig tjenestenøkkel' });
      }
      if (url === '/api/version') return ut(200, { version: '0.13.1', ...(skjoldlab ? { skjoldlab: { inngang: true, versjon: '5.3.0', ko: true } } : {}) });
      if (url === '/api/tags') return ut(200, { models: MODELLER.map(({ capabilities, ...m }) => ({ ...m, model: m.name, modified_at: '2026-11-20T10:00:00Z' })) });
      if (url === '/api/ps' && !skjoldlab) return ut(200, { models: [...lastet].map(n => ({ name: n, model: n, size_vram: 1 })) });
      if (url === '/api/show') {
        const m = MODELLER.find(x => x.name === kropp.model);
        return m ? ut(200, { details: m.details, capabilities: m.capabilities }) : ut(404, { error: `model '${kropp.model}' not found` });
      }
      if (url === '/api/chat') {
        const m = MODELLER.find(x => x.name === kropp.model);
        if (!m) return ut(404, { error: `model '${kropp.model}' not found` });
        if (kropp.think && !m.capabilities.includes('thinking')) return ut(400, { error: `"${kropp.model}" does not support thinking` });
        lastet.add(m.name);
        const s = svarFor(kropp);
        if (s.feil) return ut(500, { error: s.feil });
        let innhold = s.innhold, tenking = '';
        if (m.name.startsWith('deepseek') && s.tenking) innhold = `<think>\n${s.tenking}\n</think>\n\n${innhold}`;
        else if (kropp.think && s.tenking) tenking = s.tenking;
        const t0 = Date.now();
        if (kropp.stream === false) return ut(200, { model: m.name, message: { role: 'assistant', content: innhold, ...(tenking ? { thinking: tenking } : {}) }, done: true, done_reason: 'stop', eval_count: 42, prompt_eval_count: 12, eval_duration: 1e9, total_duration: 2e9 });
        res.writeHead(200, { 'content-type': 'application/x-ndjson' });
        let lukket = false;
        res.on('close', () => { lukket = true });
        const bit = o => res.write(JSON.stringify({ model: m.name, created_at: new Date().toISOString(), ...o }) + '\n');
        const vent = ms => new Promise(r => setTimeout(r, ms));
        // Skjoldlab bruker modellen: kallet venter i køen der.
        for (let i = 0; i < ko && !lukket; i++) { bit({ message: { role: 'assistant', content: '' }, done: false, skjoldlab: { ko: 'venter', plass: ko - i + 1 } }); await vent(delayMs) }
        if (ko) bit({ message: { role: 'assistant', content: '' }, done: false, skjoldlab: { ko: 'i_gang', kald: false } });
        for (let i = 0; i < tenking.length && !lukket; i += 12) { bit({ message: { role: 'assistant', content: '', thinking: tenking.slice(i, i + 12) }, done: false }); await vent(delayMs) }
        // Del opp i små biter, også midt i <think>-merkene, så tolkingen blir testet.
        for (let i = 0; i < innhold.length && !lukket; i += 7) { bit({ message: { role: 'assistant', content: innhold.slice(i, i + 7) }, done: false }); await vent(s.sakte ? 30 : delayMs) }
        if (lukket) return;
        bit({ message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', total_duration: (Date.now() - t0) * 1e6, prompt_eval_count: 12, eval_count: Math.ceil(innhold.length / 4), eval_duration: 5e8 });
        return res.end();
      }
      ut(404, { error: 'ukjent' });
    });
  });
  return new Promise(ok => server.listen(port, '127.0.0.1', () => {
    const url = 'http://127.0.0.1:' + server.address().port;
    ok({ url, server, forespørsler, lukk: () => new Promise(r => { server.closeAllConnections && server.closeAllConnections(); server.close(r) }) });
  }));
}

module.exports = { start, MODELLER, KODESVAR };
if (require.main === module) start({ port: +process.argv[2] || 11434, delayMs: 12, logg: true }).then(f => console.log('Falsk Ollama på ' + f.url));
