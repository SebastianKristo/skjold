// «Publiser som nettside»: en side (og valgfritt undersidene) på /p/<adresse>.
// Tilgang: alle med lenken, passord, eller bare innloggede Skjold-brukere («Logg inn med Skjold»).
// Bare den publiserte siden, undersidene som er valgt og databasene som vises på dem kan nås.
// Bilder hentes via publiseringstokenet (/p/<adresse>/f/<token>/<fil>), og bare filer som står på de publiserte sidene.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pageHtml, notePage, katexAsset } from './publish.js';
import { lagGrense, klientIp } from './grense.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const hmac = (key, s) => crypto.createHmac('sha256', String(key)).update(s).digest('base64url');
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const rid = () => crypto.randomBytes(5).toString('base64url');
export const ACCESS = ['public', 'password', 'skjold'];
const SKJOLD_HOURS = 12;

// Adressen: små bokstaver, tall, æøå og bindestrek. Maks 60 tegn. Tom gir en tilfeldig adresse.
export function cleanSlug(s) {
  const c = String(s || '').normalize('NFC').toLowerCase().replace(/[^a-z0-9æøå-]+/g, '-').replace(/-{2,}/g, '-').replace(/^-|-$/g, '').slice(0, 60).replace(/-$/, '');
  return c || rid().toLowerCase().replace(/[^a-z0-9]/g, 'x');
}

// Sidene som hører til en publisering: roten, undersidene (parent) når det er valgt, databasene som vises
// (dbview-blokker og database-undersider) og radene deres. Alt annet er utenfor.
export function buildSite(all, rootId, { subpages = false } = {}) {
  const alive = id => all[id] && !all[id].trashed;
  if (!alive(rootId) || all[rootId].rowOf) return null;
  const ids = new Set([rootId]);
  if (subpages) {
    const queue = [rootId];
    while (queue.length) {
      const cur = queue.shift();
      for (const [id, p] of Object.entries(all)) if (!ids.has(id) && alive(id) && !p.rowOf && p.parent === cur) { ids.add(id); queue.push(id); }
    }
  }
  const dbs = new Set();
  for (const id of ids) {
    if (all[id].db) dbs.add(id);
    for (const b of all[id].blocks || []) if (b?.type === 'dbview' && alive(b.db) && all[b.db].db) dbs.add(b.db);
  }
  const pages = {};
  for (const id of ids) pages[id] = all[id];
  for (const d of dbs) { pages[d] = all[d]; for (const [id, p] of Object.entries(all)) if (p.rowOf === d && !p.trashed) pages[id] = p; }
  // Navn på sider det lenkes til med [[#id]] i teksten (det leseren ser i appen). Ingen andre titler.
  const titles = {};
  const text = JSON.stringify(Object.values(pages).map(p => p.blocks || []));
  for (const m of text.matchAll(/\[\[#([\w-]+)/g)) if (alive(m[1])) titles[m[1]] = all[m[1]].title || 'Uten tittel';
  for (const id of Object.keys(pages)) titles[id] = pages[id].title || 'Uten tittel';
  return { root: rootId, pages, titles, linkable: [...ids] };
}

// Filene (/api/files/<id>) som står på de publiserte sidene: bilder, forsidebilder og ikoner.
export const siteFiles = site => new Set([...JSON.stringify(site?.pages || {}).matchAll(/\/api\/files\/([\w-]+)/g)].map(m => m[1]));

// ---------- Databaser, skrivebeskyttet ----------
const isoToday = () => new Date().toISOString().slice(0, 10);
function valueOf(pages, row, prop, schema) {
  if (prop.id === 'title') return row.title || '';
  if (prop.type === 'created') return row.created ? new Date(row.created).toISOString().slice(0, 10) : '';
  if (prop.type === 'rollup') {
    const rel = schema.props.find(x => x.id === prop.rel), ids = (row.vals?.[rel?.id] || []).filter(id => pages[id]);
    const raw = ids.map(id => prop.target === 'title' ? pages[id].title : pages[id].vals?.[prop.target]), nums = raw.map(Number).filter(n => !isNaN(n));
    if (prop.fn === 'sum') return nums.reduce((a, b) => a + b, 0);
    if (prop.fn === 'pct') return ids.length ? Math.round(raw.filter(v => prop.eq ? v === prop.eq || (Array.isArray(v) && v.includes(prop.eq)) : v != null && v !== '' && v !== false).length / ids.length * 100) + ' %' : '0 %';
    return ids.length;
  }
  return row.vals?.[prop.id];
}
function passes(pages, row, f, schema) {
  const prop = f.prop === 'title' ? { id: 'title', type: 'text' } : schema.props.find(p => p.id === f.prop);
  if (!prop) return true;
  const v = valueOf(pages, row, prop, schema), x = f.val ?? '', empty = v == null || v === '' || (Array.isArray(v) && !v.length);
  switch (f.op) {
    case 'empty': return empty;
    case 'notempty': return !empty;
    case 'contains': return (Array.isArray(v) ? v.join(' ') : String(v ?? '')).toLowerCase().includes(String(x).toLowerCase());
    case 'is': return String(v ?? '').toLowerCase() === String(x).toLowerCase();
    case 'isnot': return String(v ?? '') !== String(x);
    case 'has': return (v || []).includes(x);
    case 'hasnot': return !(v || []).includes(x);
    case 'eq': return Number(v) === Number(x);
    case 'gt': return Number(v) > Number(x);
    case 'lt': return Number(v) < Number(x);
    case 'before': return !!v && v < x;
    case 'after': return !!v && v > x;
    case 'past': return !!v && v < isoToday();
    case 'future': return !!v && v >= isoToday();
    case 'checked': return !!v;
    case 'unchecked': return !v;
    default: return true;
  }
}
// Personer vises ikke (e-postadresser skal ikke ut). Relasjoner viser navn bare når raden også er publisert.
function cellHtml(pages, row, prop, schema) {
  const v = valueOf(pages, row, prop, schema);
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '';
  switch (prop.type) {
    case 'check': return v ? '☑' : '☐';
    case 'select': return `<span class="pill">${esc(v)}</span>`;
    case 'multi': return (Array.isArray(v) ? v : [v]).map(x => `<span class="pill">${esc(x)}</span>`).join('');
    case 'relation': { const ids = Array.isArray(v) ? v : [], known = ids.filter(id => pages[id]); const rest = ids.length - known.length;
      return known.map(id => `<span class="pill">${esc(pages[id].title || 'Uten tittel')}</span>`).join('') + (rest ? `<span class="none">+${rest}</span>` : ''); }
    case 'url': return /^https?:\/\//i.test(String(v)) ? `<a href="${esc(v)}" rel="noopener nofollow">${esc(String(v).replace(/^https?:\/\//, ''))}</a>` : esc(v);
    case 'date': case 'created': return `<span class="mono">${esc(v)}</span>`;
    default: return esc(Array.isArray(v) ? v.join(', ') : v);
  }
}
export function dbHtml(pages, dbId, view, { title = true } = {}) {
  const d = pages[dbId];
  if (!d?.db) return '';
  const schema = { props: [], views: [], ...(d.schema || {}) };
  view = view || schema.views?.[0] || {};
  let rows = Object.entries(pages).filter(([, p]) => p.rowOf === dbId && !p.trashed).sort((a, b) => (a[1].order ?? a[1].created ?? 0) - (b[1].order ?? b[1].created ?? 0));
  rows = rows.filter(([, r]) => (view.filters || []).every(f => passes(pages, r, f, schema)));
  for (const s of [...(view.sorts || [])].reverse()) {
    const prop = s.prop === 'title' ? { id: 'title', type: 'text' } : schema.props.find(p => p.id === s.prop); if (!prop) continue;
    rows = [...rows].sort((a, b) => { const x = String(valueOf(pages, a[1], prop, schema) ?? ''), y = String(valueOf(pages, b[1], prop, schema) ?? ''); return x.localeCompare(y, 'nb', { numeric: true }) * (s.dir === 'desc' ? -1 : 1); });
  }
  const props = schema.props.filter(p => p.type !== 'person' && !(view.hidden || []).includes(p.id));
  const head = `<tr><th>Navn</th>${props.map(p => `<th>${esc(p.name)}</th>`).join('')}</tr>`;
  const body = rows.map(([, r]) => `<tr><td>${esc(r.icon && !/^(u:|i:|\{|doc$|db$)/.test(r.icon) ? r.icon + ' ' : '')}${esc(r.title || 'Uten tittel')}</td>${props.map(p => `<td>${cellHtml(pages, r, p, schema)}</td>`).join('')}</tr>`).join('');
  return `<div class="db">${title ? `<div class="dbt">${esc(d.title || 'Database')}${view.name ? ` <span class="none">· ${esc(view.name)}</span>` : ''}</div>` : ''}<table>${head}${body || `<tr><td class="none" colspan="${props.length + 1}">Ingen rader</td></tr>`}</table></div>`;
}

// ---------- Tilgang ----------
const cookieName = (kind, slug) => `skjold_${kind}_${sha(slug).slice(0, 12)}`;
const readCookie = (req, name) => (req.headers.cookie || '').split(/;\s*/).map(x => x.split('=')).find(([k]) => k === name)?.[1];
const pwCookie = p => hmac(p.token, 'passord:' + p.slug + ':' + p.pw_hash);
const skjoldCookie = (p, exp) => exp + '.' + hmac(p.token, 'skjold:' + p.slug + ':' + exp);
export const accessOf = p => ACCESS.includes(p.access) && p.access !== 'public' ? p.access : p.pw_hash ? 'password' : 'public';
export function hasAccess(req, p) {
  const a = accessOf(p);
  if (a === 'public') return true;
  if (a === 'password') { const c = readCookie(req, cookieName('pp', p.slug)); return !!c && !!p.pw_hash && same(c, pwCookie(p)); }
  const c = readCookie(req, cookieName('ps', p.slug)) || '', exp = +c.split('.')[0];
  return exp > Date.now() / 1000 && same(c, skjoldCookie(p, exp));
}

export function createPublisering({ db, send, readJson, audit = () => {}, hash, verify, publicBase = () => '', workspace, FILES, skjold, startSkjoldLogin, grense = lagGrense({ maks: 10, totalMaks: 100 }) }) {
  const html = (res, code, body, { nonce, robots = true, cache = 'private, no-cache', extra = {} } = {}) => {
    res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': `default-src 'none'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src ${nonce ? `'nonce-${nonce}'` : "'none'"}; form-action 'self'; base-uri 'none'; frame-ancestors 'self'`,
      ...(robots ? { 'X-Robots-Tag': 'noindex' } : {}), ...extra });
    res.end(body);
  };
  const notFound = res => html(res, 404, notePage('Ikke funnet', '<h1>Siden finnes ikke</h1><p>Den er ikke publisert, eller lenken er utløpt.</p>'));
  const secure = req => (req.headers['x-forwarded-proto'] || '').includes('https') || publicBase(req).startsWith('https:');
  const enc = s => encodeURIComponent(s);
  const decode = s => { try { return decodeURIComponent(s); } catch { return null; } };
  const row = async slug => {
    const p = (await db.query('SELECT * FROM published WHERE slug=$1', [slug])).rows[0];
    if (!p || (p.expires && new Date(p.expires) < new Date())) return null;
    if (!p.token) { p.token = crypto.randomBytes(24).toString('base64url'); await db.query('UPDATE published SET token=$1 WHERE slug=$2 AND token IS NULL', [p.token, slug]); }
    return p;
  };
  // Det som vises: øyeblikksbildet ved «Publiser endringer», ellers siste synkede versjon.
  const siteOf = async p => p.mode === 'manual' && p.snapshot ? p.snapshot : buildSite((await workspace(p.user_id)).pages || {}, p.page_id, { subpages: p.subpages });
  const skjoldOn = () => !!skjold?.oidc?.();

  const gate = (req, res, p, here) => {
    const a = accessOf(p);
    if (a === 'password') return html(res, 200, notePage('Passord', `<h1>Siden er passordbeskyttet</h1><form method="post" action="${esc(here)}" style="display:contents"><input type="password" name="pw" placeholder="Passord" aria-label="Passord" autofocus required><button>Åpne</button></form>`));
    return html(res, 200, notePage('Logg inn', `<h1>Bare for Skjold-brukere</h1><p>Logg inn med Skjold-kontoen din for å lese siden.</p>${skjoldOn() ? `<a class="btn" href="/p/${enc(p.slug)}/logg-inn?til=${enc(here)}">Logg inn med Skjold</a>` : '<p class="e">Innlogging med Skjold er ikke slått på på denne serveren.</p>'}`));
  };

  async function show(req, res, slug, pageId) {
    slug = decode(slug); if (slug == null) return notFound(res);
    const p = await row(slug); if (!p) return notFound(res);
    const here = `/p/${enc(slug)}${pageId ? '/' + enc(pageId) : ''}`;
    if (!hasAccess(req, p)) {
      if (req.method === 'POST' && accessOf(p) === 'password') {
        const chunks = []; let n = 0; for await (const c of req) { n += c.length; if (n > 10000) break; chunks.push(c); }
        const pw = new URLSearchParams(Buffer.concat(chunks).toString()).get('pw') || '';
        // Passordet kan ikke gjettes: 10 feil per adresse og 100 per side i et kvarter (grense.js).
        const nøkler = ['p:' + slug + ':' + klientIp(req), 'p:' + slug];
        if (grense.sperret(nøkler)) return html(res, 429, notePage('Passord', '<h1>Siden er passordbeskyttet</h1><p class="e">For mange feil forsøk. Vent et kvarter og prøv igjen.</p>'));
        const rett = !!p.pw_hash && verify(pw, p.pw_hash);
        if (rett) grense.ok([nøkler[0]]); else grense.feil(nøkler);
        if (!rett) return html(res, 401, notePage('Passord', `<h1>Siden er passordbeskyttet</h1><form method="post" action="${esc(here)}" style="display:contents"><input class="err" type="password" name="pw" placeholder="Passord" aria-label="Passord" autofocus required><span class="e">ⓘ Feil passord</span><button>Åpne</button></form>`));
        res.writeHead(303, { Location: here, 'Set-Cookie': `${cookieName('pp', slug)}=${pwCookie(p)}; Path=/p/${enc(slug)}; HttpOnly; SameSite=Lax; Max-Age=2592000${secure(req) ? '; Secure' : ''}` });
        return res.end();
      }
      return gate(req, res, p, here);
    }
    if (req.method === 'POST') { res.writeHead(303, { Location: here }); return res.end(); }
    const site = await siteOf(p);
    if (!site) return html(res, 404, notePage('Slettet', '<h1>Siden er slettet</h1><p>Eieren har slettet siden.</p>'));
    const id = pageId || site.root;
    if (!site.linkable.includes(id)) return notFound(res);
    const page = site.pages[id];
    const link = x => site.linkable.includes(x) ? (x === site.root ? `/p/${enc(slug)}` : `/p/${enc(slug)}/${enc(x)}`) : null;
    const byTitle = new Map(site.linkable.map(x => [String(site.pages[x].title || '').toLowerCase(), x]));
    const files = siteFiles(site);
    const file = u => { const m = String(u || '').match(/^\/api\/files\/([\w-]+)$/); if (m) return files.has(m[1]) ? `/p/${enc(slug)}/f/${p.token}/${m[1]}` : null; return /^https:\/\//i.test(String(u || '')) || /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(String(u || '')) ? String(u) : null; };
    const crumbs = [];
    for (let c = page.parent, n = 0; id !== site.root && c && n < 50; c = site.pages[c]?.parent, n++) { if (!site.linkable.includes(c)) break; crumbs.unshift({ title: site.pages[c].title || 'Uten tittel', href: link(c) }); if (c === site.root) break; }
    let author = '';
    if (p.show_author) { const u = (await db.query('SELECT name, email FROM users WHERE id=$1', [p.user_id])).rows[0]; author = u?.name || String(u?.email || '').split('@')[0]; }
    const pageWithDb = page.db ? { ...page, blocks: [...(page.blocks || []), { type: 'dbview', db: id, own: true }] } : page;
    const nonce = crypto.randomBytes(12).toString('base64');
    const out = pageHtml(pageWithDb, {
      title: page.title || 'Skjold Notat', indexable: p.indexable && accessOf(p) === 'public', titles: site.titles, pages: site.pages, link, linkTitle: t => link(byTitle.get(String(t).toLowerCase())), file, nonce,
      db: b => { const v = (b.views || site.pages[b.db]?.schema?.views || []).find(x => x.id === b.viewId) || (b.views || [])[0]; return site.pages[b.db] ? dbHtml(site.pages, b.db, v, { title: !b.own }) : ''; },
      crumbs, author, updated: p.show_updated !== false ? page.t || null : null
    });
    if (!pageId) db.query('INSERT INTO page_views(slug, day, count) VALUES ($1, current_date, 1) ON CONFLICT (slug, day) DO UPDATE SET count=page_views.count+1', [slug]).catch(() => {});
    html(res, 200, out, { nonce, robots: !(p.indexable && accessOf(p) === 'public'), cache: accessOf(p) === 'public' ? 'no-cache' : 'private, no-store' });
  }

  async function serveFile(req, res, slug, token, fileId) {
    slug = decode(slug); const p = slug != null && await row(slug);
    const no = () => { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Ikke funnet'); };
    if (!p || !same(token, p.token) || !hasAccess(req, p)) return no();
    const site = await siteOf(p);
    if (!site || !siteFiles(site).has(fileId)) return no();
    const f = (await db.query('SELECT name, mime FROM files WHERE id=$1', [fileId])).rows[0];
    const file = path.join(FILES, fileId);
    if (!f || !fs.existsSync(file)) return no();
    // Bare vanlige bilder vises i nettleseren; alt annet lastes ned (ingen HTML/SVG på samme adresse).
    const img = /^image\/(png|jpe?g|gif|webp|avif)$/i.test(f.mime);
    res.writeHead(200, { 'Content-Type': img ? f.mime : 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': accessOf(p) === 'public' ? 'public, max-age=3600' : 'private, max-age=3600', 'Content-Disposition': `${img ? 'inline' : 'attachment'}; filename*=UTF-8''${enc(f.name)}`, ...(accessOf(p) === 'public' && p.indexable ? {} : { 'X-Robots-Tag': 'noindex' }) });
    fs.createReadStream(file).pipe(res);
  }

  // Kalles av «Logg inn med Skjold» når innloggingen var for en publisert side: setter informasjonskapselen og sender tilbake.
  async function skjoldLoggedIn(req, res, { slug, til }) {
    const p = await row(slug);
    if (!p) return notFound(res);
    const exp = Math.floor(Date.now() / 1000) + SKJOLD_HOURS * 3600;
    res.writeHead(302, { Location: til, 'Set-Cookie': `${cookieName('ps', slug)}=${skjoldCookie(p, exp)}; Path=/p/${enc(slug)}; HttpOnly; SameSite=Lax; Max-Age=${SKJOLD_HOURS * 3600}${secure(req) ? '; Secure' : ''}` });
    res.end();
  }

  const listRow = (req, ws) => p => ({ slug: p.slug, page_id: p.page_id, title: ws.pages?.[p.page_id]?.title || '', access: accessOf(p), protected: accessOf(p) === 'password', indexable: p.indexable, expires: p.expires,
    subpages: !!p.subpages, show_author: !!p.show_author, show_updated: p.show_updated !== false, mode: p.mode === 'manual' ? 'manual' : 'auto', snapshot_at: p.snapshot_at || null, created_at: p.created_at, views: p.views || 0,
    url: `${publicBase(req)}/p/${enc(p.slug)}` });

  const routes = {
    'GET /api/publish': async (req, res, uid) => {
      const r = await db.query(`SELECT p.*, coalesce((SELECT sum(count) FROM page_views v WHERE v.slug=p.slug AND v.day > current_date - 28),0)::int views
        FROM published p WHERE user_id=$1 ORDER BY created_at DESC`, [uid]);
      const ws = await workspace(uid);
      send(res, 200, r.rows.map(listRow(req, ws)));
    },
    'POST /api/publish': async (req, res, uid) => {
      const b = await readJson(req);
      const { pageId } = b, ws = await workspace(uid), page = ws.pages?.[pageId];
      if (!page || page.trashed) return send(res, 404, { error: 'Fant ikke siden (er den synket?)' });
      if (page.rowOf) return send(res, 400, { error: 'En databaserad kan ikke publiseres alene. Publiser databasen.' });
      const cur = (await db.query('SELECT * FROM published WHERE user_id=$1 AND page_id=$2', [uid, pageId])).rows[0];
      const slug = cleanSlug(b.slug || cur?.slug || page.title);
      const taken = (await db.query('SELECT user_id, page_id FROM published WHERE slug=$1', [slug])).rows[0];
      if (taken && (taken.user_id !== uid || taken.page_id !== pageId)) return send(res, 409, { error: 'Adressen er tatt. Velg en annen.' });
      // Eldre klienter sender bare passord: da betyr passord «med passord».
      const access = ACCESS.includes(b.access) ? b.access : b.password ? 'password' : 'public';
      let pw = null;
      if (access === 'password') { pw = b.password ? hash(String(b.password)) : cur?.pw_hash || null; if (!pw) return send(res, 400, { error: 'Skriv inn et passord' }); }
      if (access === 'skjold' && !skjoldOn()) return send(res, 400, { error: 'Innlogging med Skjold er ikke slått på. Koble Notat til Skjold Cloud først.' });
      const mode = b.mode === 'manual' ? 'manual' : 'auto', subpages = !!b.subpages;
      const expires = b.expiresDays === 'keep' ? cur?.expires || null : +b.expiresDays > 0 ? new Date(Date.now() + Math.min(+b.expiresDays, 3650) * 864e5) : b.expires ? new Date(b.expires) : null;
      if (expires && isNaN(expires)) return send(res, 400, { error: 'Ugyldig utløpsdato' });
      const snapshot = mode === 'manual' ? buildSite(ws.pages, pageId, { subpages }) : null;
      const token = cur?.token || crypto.randomBytes(24).toString('base64url');
      await db.query('DELETE FROM published WHERE user_id=$1 AND page_id=$2', [uid, pageId]);
      await db.query(`INSERT INTO published(slug, user_id, page_id, pw_hash, indexable, expires, access, subpages, show_author, show_updated, mode, snapshot, snapshot_at, token, created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,coalesce($15, now()))`,
        [slug, uid, pageId, pw, !!b.indexable, expires, access, subpages, !!b.showAuthor, b.showUpdated !== false, mode, snapshot, snapshot ? new Date() : null, token, cur?.created_at || null]);
      audit(uid, 'published', `${slug} (${access}${subpages ? ', undersider' : ''}${mode === 'manual' ? ', manuell' : ''})`);
      send(res, 200, { slug, path: `/p/${slug}`, url: `${publicBase(req)}/p/${enc(slug)}` });
    },
    // «Publiser endringer»: nytt øyeblikksbilde for en side som oppdateres manuelt.
    'POST /api/publish/refresh': async (req, res, uid) => {
      const { pageId } = await readJson(req);
      const cur = (await db.query('SELECT slug, subpages FROM published WHERE user_id=$1 AND page_id=$2', [uid, pageId])).rows[0];
      if (!cur) return send(res, 404, { error: 'Siden er ikke publisert' });
      const site = buildSite((await workspace(uid)).pages || {}, pageId, { subpages: cur.subpages });
      if (!site) return send(res, 404, { error: 'Fant ikke siden (er den synket?)' });
      await db.query("UPDATE published SET snapshot=$1, snapshot_at=now() WHERE user_id=$2 AND page_id=$3 AND mode='manual'", [site, uid, pageId]);
      audit(uid, 'published_refresh', cur.slug); send(res, 200, { ok: true });
    },
    'POST /api/unpublish': async (req, res, uid) => {
      const { pageId, slug } = await readJson(req);
      if (slug) await db.query('DELETE FROM published WHERE user_id=$1 AND slug=$2', [uid, slug]);
      else await db.query('DELETE FROM published WHERE user_id=$1 AND page_id=$2', [uid, pageId]);
      audit(uid, 'unpublished', slug || pageId); send(res, 200, { ok: true });
    }
  };

  const param = [
    ['GET', /^\/p\/_katex\/([\w./-]+)$/, true, async (req, res, uid, [name]) => {
      const a = katexAsset(name);
      if (!a) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': a.type, 'Cache-Control': 'public, max-age=31536000, immutable' }); res.end(a.body);
    }],
    ['GET', /^\/p\/([\w%æøå-]+)\/f\/([\w-]{16,})\/([\w-]+)$/, true, (req, res, uid, [slug, token, file]) => serveFile(req, res, slug, token, file)],
    ['GET', /^\/p\/([\w%æøå-]+)\/logg-inn$/, true, async (req, res, uid, [slug]) => {
      slug = decode(slug); const p = slug != null && await row(slug);
      if (!p || accessOf(p) !== 'skjold' || !startSkjoldLogin || !skjoldOn()) return notFound(res);
      const til = new URL(req.url, 'http://x').searchParams.get('til') || '';
      const own = `/p/${enc(slug)}`, safe = til === own || (til.startsWith(own + '/') && /^\/p\/[\w%-]+(\/[\w%-]+)?$/.test(til)) ? til : own;
      const state = crypto.randomBytes(18).toString('hex');
      startSkjoldLogin(state, { slug, til: safe });
      res.writeHead(302, { Location: '/api/auth/skjold/start?state=' + state }); res.end();
    }],
    [/^(GET|POST)$/, /^\/p\/([\w%æøå-]+)\/([\w-]+)$/, true, (req, res, uid, [slug, pageId]) => show(req, res, slug, pageId)],
    [/^(GET|POST)$/, /^\/p\/([\w%æøå-]+)$/, true, (req, res, uid, [slug]) => show(req, res, slug, null)],
    ['GET', /^\/api\/publish\/([\w%æøå-]+)\/views$/, false, async (req, res, uid, [slug]) => {
      const r = await db.query(`SELECT d::date AS day, coalesce(v.count,0) AS count FROM generate_series(current_date-27, current_date, '1 day') d
        LEFT JOIN page_views v ON v.day=d::date AND v.slug=$1 WHERE EXISTS (SELECT 1 FROM published WHERE slug=$1 AND user_id=$2) ORDER BY d`, [decode(slug), uid]);
      send(res, 200, r.rows);
    }]
  ];

  return { routes, param, skjoldLoggedIn };
}
