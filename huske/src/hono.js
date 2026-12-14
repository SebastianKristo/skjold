// Skjold Huske · en liten ruter med samme form som Hono (det Skjoldlab bruker), uten avhengigheter.
// Kodefilene som er kopiert fra Skjoldlab (src/lab/gjoremal/*.js) importerer { Hono } herfra i stedet for fra 'hono', så
// de kan være like som i lab (test/kopier.test.js sjekker det). Bare det de bruker, finnes her:
//   new Hono(), .get/.post/.put/.patch/.delete(sti, ...behandlere), .use(sti, ...behandlere), .route(prefiks, under)
//   stier: '/', '/lists/:id', '/:id{[0-9]+}', '/tasks/:id{[0-9]+}/snooze', '*'
//   c.req: method, path, url, param(k), query(k?), header(k), json(), text()
//   c: json(), body(), html(), text(), redirect(), header(), get(), set(), res
// Behandlerne kjøres i rekkefølgen de ble registrert, som i Hono. En behandler som svarer uten å kalle next(), avslutter.

export class Svar {
  constructor(status = 200, headers = {}, body = '') { this.status = status; this.headers = headers; this.body = body; }
  clone() { const s = this; return { json: async () => JSON.parse(String(s.body)), text: async () => String(s.body) }; }
}

const escRe = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
/** Gjør en Hono-sti om til et regulært uttrykk. full: hele stien (med prefiks). */
function kompiler(full, erUse) {
  if (full.endsWith('/*') || full === '*') {
    const pre = full === '*' ? '' : full.slice(0, -2);
    return { re: new RegExp(`^${escRe(pre)}(?:/.*)?$`), keys: [] };
  }
  const keys = [];
  let src = '';
  const deler = full.split('/').filter((d, i) => i === 0 || d !== '');
  for (const d of deler.slice(1)) {
    const m = /^:(\w+)(?:\{(.+)\})?$/.exec(d);
    if (m) { keys.push(m[1]); src += `/(${m[2] ?? '[^/]+'})`; } else src += `/${escRe(d)}`;
  }
  if (!src) src = '/';
  return { re: new RegExp(`^${src === '/' ? '/?' : `${src}/?`}$`), keys, erUse };
}

export class Hono {
  constructor() { this.ruter = []; }
  #legg(metode, sti, handlere) {
    for (const h of handlere) this.ruter.push({ metode, sti, h });
    return this;
  }
  get(sti, ...h) { return this.#legg('GET', sti, h); }
  post(sti, ...h) { return this.#legg('POST', sti, h); }
  put(sti, ...h) { return this.#legg('PUT', sti, h); }
  patch(sti, ...h) { return this.#legg('PATCH', sti, h); }
  delete(sti, ...h) { return this.#legg('DELETE', sti, h); }
  all(sti, ...h) { return this.#legg('*', sti, h); }
  use(sti, ...h) {
    if (typeof sti === 'function') { h = [sti, ...h]; sti = '*'; }
    return this.#legg('USE', sti, h);
  }
  route(prefiks, under) {
    const p = prefiks.replace(/\/+$/, '');
    for (const r of under.ruter) this.ruter.push({ ...r, sti: r.sti === '*' ? `${p}/*` : r.sti === '/' ? p || '/' : `${p}${r.sti}` });
    return this;
  }
  /** Ferdig kompilert liste (lages første gang den trengs). */
  #kompilert() {
    if (!this._k || this._k.n !== this.ruter.length) this._k = { n: this.ruter.length, liste: this.ruter.map((r) => ({ ...r, ...kompiler(r.sti, r.metode === 'USE') })) };
    return this._k.liste;
  }
  /** Kjører kjeden for c (fra lagKontekst). → Svar eller null når ingen rute passet. */
  async kjor(c) {
    const kjede = [];
    let traff = false;
    for (const r of this.#kompilert()) {
      if (r.metode !== 'USE' && r.metode !== '*' && r.metode !== c.req.method && !(r.metode === 'GET' && c.req.method === 'HEAD')) continue;
      const m = r.re.exec(c.req.path);
      if (!m) continue;
      if (r.metode !== 'USE') traff = true;
      const params = {};
      r.keys.forEach((k, i) => { try { params[k] = decodeURIComponent(m[i + 1]); } catch { params[k] = m[i + 1]; } });
      kjede.push({ h: r.h, params });
    }
    if (!traff) return null;
    const kjør = async (i) => {
      if (i >= kjede.length) return undefined;
      c._params = kjede[i].params;
      const ut = await kjede[i].h(c, async () => { await kjør(i + 1); });
      if (ut instanceof Svar) c.res = ut;
      return ut;
    };
    await kjør(0);
    return c.res ?? null;
  }
}

/**
 * Konteksten for én forespørsel. req er node:http-forespørselen, url en URL, kropp en Buffer (lest på forhånd).
 * ekstra: verdier for c.get() (for eksempel 'user').
 */
export function lagKontekst(req, url, kropp = Buffer.alloc(0), ekstra = {}) {
  const verdier = new Map(Object.entries(ekstra));
  const hoder = {};
  let jsonBuffer;
  const c = {
    res: null,
    _params: {},
    req: {
      method: req.method === 'HEAD' ? 'HEAD' : req.method,
      path: url.pathname,
      url: url.href,
      raw: req,
      param: (k) => (k === undefined ? { ...c._params } : c._params[k]),
      query: (k) => (k === undefined ? Object.fromEntries(url.searchParams) : url.searchParams.get(k) ?? undefined),
      header: (k) => { const v = req.headers[String(k).toLowerCase()]; return Array.isArray(v) ? v.join(', ') : v; },
      async json() {
        if (jsonBuffer === undefined) { try { jsonBuffer = { ok: true, v: JSON.parse(kropp.toString('utf8')) }; } catch (e) { jsonBuffer = { ok: false, e }; } }
        if (!jsonBuffer.ok) throw jsonBuffer.e;
        return jsonBuffer.v;
      },
      async text() { return kropp.toString('utf8'); },
    },
    get: (k) => verdier.get(k),
    set: (k, v) => { verdier.set(k, v); },
    header(k, v, valg = {}) {
      const n = String(k);
      if (valg.append && hoder[n]) hoder[n] = [].concat(hoder[n], v); else hoder[n] = v;
    },
    _hoder: hoder,
    json: (data, status = 200, h = {}) => new Svar(status, { 'Content-Type': 'application/json; charset=utf-8', ...hoder, ...h }, JSON.stringify(data)),
    body: (data, status = 200, h = {}) => new Svar(status, { ...hoder, ...h }, data),
    html: (data, status = 200, h = {}) => new Svar(status, { 'Content-Type': 'text/html; charset=utf-8', ...hoder, ...h }, data),
    text: (data, status = 200, h = {}) => new Svar(status, { 'Content-Type': 'text/plain; charset=utf-8', ...hoder, ...h }, data),
    redirect: (sted, status = 302) => new Svar(status, { ...hoder, Location: sted }, ''),
  };
  return c;
}
