// Skjold Stack · vakten for reserven på hytta (samme som drive/server/src/reserve.ts, se docs/reserve.md).
//
// Skjold Backup på hytta bestemmer om hjem eller hytta leder. Stack spør før den starter, og hvert 30. sekund etterpå.
//   SKJOLD_RESERVE_VAKT    adressen til Skjold Backup på hytta, f.eks. http://100.64.0.3:8090 (tom = vakten er av)
//   SKJOLD_RESERVE_NOKKEL  reservenøkkelen (Skjold Backup → Reserve)
//   SKJOLD_RESERVE_STED    hjem (standard) eller hytta
//   SKJOLD_RESERVE_VENT    hjem: sekunder å vente når vakten ikke svarer, før Stack starter likevel (standard 120)
// Hjemme starter Stack når vakten ikke svarer (etter ventetiden). På hytta starter den bare når vakten sier at hytta leder.
'use strict';
const http = require('http');
const { svarStatus } = require('./statusside');

function vaktFraMiljø(env, tjeneste) {
  const url = String(env.SKJOLD_RESERVE_VAKT || '').trim().replace(/\/+$/, '');
  if (!url) return null;
  return { url, nøkkel: String(env.SKJOLD_RESERVE_NOKKEL || '').trim(), sted: env.SKJOLD_RESERVE_STED === 'hytta' ? 'hytta' : 'hjem', tjeneste,
    ventUkjentMs: Math.max(0, Number(env.SKJOLD_RESERVE_VENT ?? 120)) * 1000, intervallMs: Math.max(200, Number(env.SKJOLD_RESERVE_INTERVALL_MS ?? 30000)) };
}
const stedFraMiljø = env => env.SKJOLD_RESERVE_STED === 'hytta' ? 'hytta' : (env.SKJOLD_RESERVE_STED === 'hjem' || env.SKJOLD_RESERVE_VAKT) ? 'hjem' : '';

async function spør(cfg, f = fetch) {
  try {
    const r = await f(`${cfg.url}/api/reserve/vakt?tjeneste=${encodeURIComponent(cfg.tjeneste)}&sted=${cfg.sted}`, { headers: { 'x-skjold-reserve': cfg.nøkkel }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return { svar: 'ukjent', grunn: 'vakten svarte ' + r.status };
    const j = await r.json();
    return j.svar === 'leder' || j.svar === 'hvile' ? { svar: j.svar, leder: j.leder } : { svar: 'ukjent', grunn: 'uventet svar' };
  } catch (e) { return { svar: 'ukjent', grunn: e.message } }
}

async function ventPåLedelse(cfg, { fetch: f, sleep = ms => new Promise(r => setTimeout(r, ms)), now = Date.now, log = () => {} } = {}) {
  const start = now(); let sist = '';
  for (;;) {
    const r = await spør(cfg, f);
    if (r.svar === 'leder') return 'leder';
    const m = r.svar === 'hvile' ? `Reserve: ${r.leder === 'ingen' ? 'lederen byttes' : r.leder + ' leder'} – ${cfg.tjeneste} hviler her (${cfg.sted}).` : `Reserve: vakten svarer ikke (${r.grunn}).`;
    if (m !== sist) { log(m); sist = m }
    if (r.svar === 'ukjent' && cfg.sted === 'hjem' && now() - start >= cfg.ventUkjentMs) { log('Reserve: starter hjemme uten svar fra vakten.'); return 'ukjent' }
    await sleep(Math.min(cfg.intervallMs, 10000));
  }
}

function vakt(cfg, hvile, { fetch: f } = {}) {
  let ferdig = false;
  const t = setInterval(async () => { if (ferdig) return; const r = await spør(cfg, f); if (r.svar === 'hvile' && !ferdig) { ferdig = true; hvile(r.leder) } }, cfg.intervallMs);
  t.unref && t.unref();
  return () => { ferdig = true; clearInterval(t) };
}

// Svarer 503 på porten mens Stack venter, så helsesjekker ser hvorfor.
function hvileServer(port, sted) {
  // Nettlesere får Skjold-statussiden (scripts/statusside), helsesjekker JSON som før.
  const s = http.createServer((req, res) => svarStatus(req, res, 503, { tjeneste: 'stack', variant: 'bytter', sekunder: 30, tittel: 'Kjører et annet sted',
    tekst: 'Skjold Stack kjører fra et annet sted akkurat nå, og denne serveren venter som reserve. Prøv adressen du vanligvis bruker, eller vent litt.' },
  { error: `Skjold Stack hviler her (${sted}) fordi et annet sted leder. Se Skjold Backup → Reserve.` }, { 'x-skjold-sted': sted }));
  return new Promise(ok => { s.once('error', () => ok(null)); s.listen(port, () => ok(s)) });
}

module.exports = { vaktFraMiljø, stedFraMiljø, spør, ventPåLedelse, vakt, hvileServer };
