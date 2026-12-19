// Valgfri, selvhostet KI. Sender bare værverdier, aldri konto, sted eller koordinater.
'use strict';
const crypto = require('node:crypto');

const tall = v => typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) / 10 : null;
const symbol = v => typeof v === 'string' && /^[a-z0-9_]{1,60}$/i.test(v) ? v : null;
function fakta(v) {
  const n = v?.nå || {};
  const dag = d => d ? { minC: tall(d.tmin), maksC: tall(d.tmaks), nedborMm: tall(d.nedbør), symbol: symbol(d.symbol) } : null;
  return { nå: { tempC: tall(n.temp), folesC: tall(n.følesSom), vindMs: tall(n.vind), symbol: symbol(n.symbol) },
    iDag: dag(v?.dager?.[0]), iMorgen: dag(v?.dager?.[1]) };
}
function lagKiSammendrag({ env = process.env, fetch: hent = fetch, nå = Date.now } = {}) {
  let adresse, modell = String(env.TORDEN_OLLAMA_MODELL || '').trim();
  try {
    const u = new URL(String(env.TORDEN_OLLAMA_URL || '').trim());
    if (['http:', 'https:'].includes(u.protocol) && !u.username && !u.password && !u.search && !u.hash &&
      (u.pathname === '/' || u.pathname === '')) adresse = new URL('/api/chat', u).href;
  } catch (_) { /* KI er valgfritt. */ }
  const aktiv = !!adresse && /^[a-z0-9][a-z0-9._:/-]{0,127}$/i.test(modell);
  const cache = new Map(), pågår = new Map();
  async function lag(v) {
    if (!aktiv) throw new Error('KI er ikke satt opp.');
    const data = fakta(v);
    if (data.nå.tempC === null) throw new Error('Mangler værdata.');
    const nøkkel = crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
    const gammel = cache.get(nøkkel);
    if (gammel && nå() - gammel.hentet < 30 * 60e3) return gammel.svar;
    if (pågår.has(nøkkel)) return pågår.get(nøkkel);
    if (pågår.size >= 2) throw new Error('KI er opptatt.');
    const jobb = (async () => {
      const r = await hent(adresse, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(18000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: modell, stream: false, format: { type: 'object', required: ['sammendrag', 'punkter'],
          properties: { sammendrag: { type: 'string' }, punkter: { type: 'array', items: { type: 'string' }, maxItems: 4 } } },
          options: { temperature: 0.1, num_predict: 320 },
          messages: [{ role: 'system', content: 'Du skriver kort værinformasjon på norsk bokmål. Bruk bare oppgitte fakta, ingen nye tall, råd, farevarsler eller påstander om luftkvalitet. Null betyr ukjent. Svar med kort sammendrag og opptil fire korte punkter. Temperatur er Celsius og vind m/s.' },
            { role: 'user', content: JSON.stringify(data) }] }) });
      if (!r.ok) throw new Error('Modellen svarte ikke.');
      const biter = []; let størrelse = 0;
      for await (const del of r.body) {
        størrelse += del.byteLength;
        if (størrelse > 32768) throw new Error('For stort KI-svar.');
        biter.push(Buffer.from(del));
      }
      const j = JSON.parse(JSON.parse(Buffer.concat(biter).toString('utf8'))?.message?.content || '');
      const ren = (s, maks) => typeof s === 'string' ? s.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, maks) : '';
      const sammendrag = ren(j.sammendrag, 360);
      const punkter = Array.isArray(j.punkter) ? j.punkter.slice(0, 4).map(s => ren(s, 220)).filter(Boolean) : [];
      if (!sammendrag) throw new Error('Tomt KI-svar.');
      const svar = { sammendrag, punkter, generert: nå(), kilde: 'ollama' };
      cache.set(nøkkel, { hentet: nå(), svar });
      while (cache.size > 64) cache.delete(cache.keys().next().value);
      return svar;
    })();
    pågår.set(nøkkel, jobb);
    try { return await jobb } finally { pågår.delete(nøkkel) }
  }
  return { aktiv, lag };
}
module.exports = { lagKiSammendrag, fakta };
