// Bare serveradministratoren velger adresse. Ingen adresse eller nøkkel fra klienten.
export function strataConfig(env = process.env) {
  const raw = env.STRATA_URL?.trim();
  if (!raw) return null;
  let u;
  try { u = new URL(raw); } catch { throw new Error('Ugyldig Strata-adresse'); }
  const local = /^(localhost|host\.docker\.internal|strata|\[::1\]|(?:127|10)\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)$/;
  if (!local.test(u.hostname) || !/^https?:$/.test(u.protocol) || u.username || u.password ||
      u.search || u.hash || !['/', '/v1', '/v1/'].includes(u.pathname)) throw new Error('Bruk en lokal Strata-adresse uten påloggingsdata');
  return { url: u.origin, key: env.STRATA_API_KEY?.trim() || '', model: env.STRATA_MODEL?.trim() || '', label: 'Strata' };
}

let cached;
export async function strataModel(conf, fetcher) {
  if (conf.model) {
    if (!cached?.pinned || cached.url !== conf.url || cached.id !== conf.model || cached.until <= Date.now()) {
      const state = await strataStatus(fetcher);
      cached = { url: conf.url, id: conf.model, pinned: true, vision: state.vision === true, until: Date.now() + 30000 };
    }
    return conf.model;
  }
  if (!cached?.pinned && cached?.url === conf.url && cached.until > Date.now()) return cached.id;
  const res = await fetcher(conf.url + '/v1/models', {
    headers: conf.key ? { Authorization: 'Bearer ' + conf.key } : {},
    redirect: 'error', signal: AbortSignal.timeout(4000)
  });
  if (!res.ok) throw new Error('Strata svarte ' + res.status);
  const { data } = await res.json();
  if (!Array.isArray(data) || !data.length) throw new Error('Last en modell i Strata');
  if (data.length !== 1) throw new Error('Velg én modell med STRATA_MODEL');
  const id = data[0]?.id;
  if (typeof id !== 'string' || !id.trim()) throw new Error('Strata mangler modellnavn');
  cached = { url: conf.url, id, vision: data[0]?.vision === true, until: Date.now() + 30000 };
  return id;
}

// Bruk bare eksplisitt bildestøtte fra den lokale adapteren.
export function hasStrataVision(id) {
  return cached?.vision === true && cached.id === id && cached.until > Date.now() && cached.url === strataConfig()?.url;
}

export async function strataRoute(fetcher) {
  let id;
  try {
    const conf = strataConfig();
    if (!conf) throw new Error('Mangler Strata');
    id = await strataModel(conf, fetcher);
  } catch (e) {
    const reason = /^(Bruk en lokal Strata|Ugyldig Strata|Last en modell|Velg én modell|Strata svarte \d+$)/.test(e.message) ? e.message : 'Kunne ikke hente modell fra Strata';
    return { list: [], reason, warnings: [reason], notices: [], route: {}, ollama: { ok: false, skipped: true }, engine: 'strata' };
  }
  return { list: [{ provider: 'ollama', id, engine: 'strata', from: 'strata' }], reason: null, warnings: [], notices: [],
    route: { model: id, fallback: '' }, ollama: { ok: false, skipped: true }, engine: 'strata' };
}

// Ingen rå status, maskinidentifikatorer eller feilmeldinger videre til klienten.
export async function strataStatus(fetcher) {
  try {
    const conf = strataConfig();
    if (!conf) return { state: 'disabled' };
    const r = await fetcher(conf.url + '/v1/status', {
      headers: conf.key ? { Authorization: 'Bearer ' + conf.key } : {},
      redirect: 'error', signal: AbortSignal.timeout(4500)
    });
    if (!r.ok) return { state: 'offline' };
    const s = await r.json();
    if (typeof s.loaded !== 'boolean') return { state: 'offline' };
    const model = typeof s.model === 'string' ? s.model.slice(0, 160) : '';
    if (!s.loaded || !model || (conf.model && model !== conf.model)) return { state: 'unloaded', model: conf.model || model };
    const num = v => Number.isFinite(v) && v >= 0 ? v : null;
    const gpu = num(s.machine?.gpu?.used_mib);
    return { ...(['splash','strata','starting'].includes(s.active) ? { active:s.active } : {}), ...(s.vision === true ? { vision: true } : {}), state: s.activity?.in_flight > 0 ? 'busy' : 'ready', model,
      ram: num(s.machine?.ram?.used_gib), total: num(s.machine?.ram?.total_gib),
      gpu: gpu == null ? null : gpu / 1024, speed: num(s.last_timings?.predicted_per_second) };
  } catch { return { state: 'offline' }; }
}
