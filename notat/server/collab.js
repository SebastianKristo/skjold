import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Delte sider mellom personer, innlogging med SSO (OpenID Connect) og import via Notion-API-et.
const rid = () => crypto.randomBytes(5).toString('base64url');
const KEEP = ['parent', 'fav', 'private', 'trashed'];   // eierens egne felt som ikke overskrives av andre

export function createCollab({ db, send, readJson, audit, isAdmin, ssoRole = async () => 'member', settings, saveWs, workspace, FILES, cors, hash, skjold, publicBase, onLogin = () => {} }) {
  const userByEmail = async email => (await db.query('SELECT id, email FROM users WHERE email=$1', [String(email || '').toLowerCase().trim()])).rows[0];
  const userBySub = async sub => (await db.query('SELECT id, email FROM users WHERE skjold_sub=$1', [String(sub)])).rows[0];

  // ---------- SSO (OIDC authorization code) ----------
  // To leverandører: egen OIDC (Authentik, Keycloak …) og «Logg inn med Skjold» fra Skjold Cloud-koblingen.
  let publishLogin = null;   // settes av publisering.js
  const pending = new Map();   // state -> { provider, redirect, verifier, nonce, token?, email?, error?, at }
  setInterval(() => { for (const [k, v] of pending) if (Date.now() - v.at > 10 * 60000) pending.delete(k); }, 60000).unref();
  // Claims fra familiekontoen i Skjold Cloud (skjold/sky/README.md, «Kontrakten for tjenestene»).
  const skjoldClaims = c => Object.fromEntries(['skjold_rolle', 'barn', 'skjold_grenser', 'skjold_tilgang', 'skjold_tjenester'].filter(k => c[k] !== undefined).map(k => [k, c[k]]));
  const ssoOn = () => !!(settings.oidc_issuer && settings.oidc_client_id);
  const requestBase = req => `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers['x-forwarded-host'] || req.headers.host}`;
  const ssoBase = req => settings.public_url?.replace(/\/$/, '') || requestBase(req);
  const providers = {
    sso: () => ssoOn() ? { issuer: settings.oidc_issuer, client_id: settings.oidc_client_id, client_secret: settings.oidc_client_secret, label: settings.oidc_name || 'SSO',
      callback: '/api/sso/callback', base: ssoBase, audit: 'login_sso', mayCreate: async () => settings.oidc_auto_create === 'true' } : null,
    skjold: () => { const o = skjold?.oidc(); return o ? { issuer: o.issuer, client_id: o.client_id, client_secret: o.client_secret, label: 'Skjold',
      callback: '/api/auth/skjold/callback', base: req => skjold.publicUrl() || (publicBase ? publicBase(req) : ssoBase(req)), audit: 'login_skjold',
      mayCreate: email => skjold.isMember(email) } : null; }
  };
  const discovery = async issuer => (await fetch(issuer.replace(/\/$/, '') + '/.well-known/openid-configuration', { signal: AbortSignal.timeout(8000) })).json();
  // Mobilappene (app=1 i start-adressen): siden går tilbake til appen (skjoldnotat://) med en gang, og viser en knapp
  // i tilfelle det ikke skjer. På iPhone lukker det innloggingsvinduet.
  const APP_RETURN = 'skjoldnotat://innlogget';
  const html = (res, code, msg, app) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Skjold Notat</title><body style="font:16px Sora,-apple-system,system-ui,sans-serif;background:#0b0b0c;color:#f2f2ee;display:grid;place-items:center;height:100vh;margin:0;text-align:center"><div><div style="font-size:40px">${code === 200 ? '✓' : '⚠️'}</div><p>${String(msg).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}</p>${app ? `<p><a href="${APP_RETURN}" style="display:inline-block;margin-top:8px;padding:12px 22px;border-radius:22px;background:#f2f2ee;color:#0b0b0c;text-decoration:none;font-weight:600">Tilbake til Skjold Notat</a></p>` : ''}</div>${app ? (code === 200 ? `<script>setTimeout(()=>{location.href='${APP_RETURN}'},400)</script>` : '') : '<script>setTimeout(()=>window.close(),1500)</script>'}`); };

  const ssoStart = name => async (req, res, _uid, _params, ekstra = null) => {
    const p = providers[name]();
    if (!p) return html(res, 400, name === 'skjold' ? 'Skjold-innlogging er ikke slått på. Koble Notat til Skjold Cloud først.' : 'SSO er ikke satt opp på serveren.');
    const q = new URL(req.url, 'http://x').searchParams;
    const state = ekstra?.state || q.get('state');
    if (!/^[\w-]{16,}$/.test(state || '')) return html(res, 400, 'Ugyldig forespørsel.');
    // prompt=none: stille innlogging (Skjold Cloud svarer login_required når ingen er logget inn der).
    const prompt = ekstra?.prompt || (['none', 'login'].includes(q.get('prompt')) ? q.get('prompt') : '');
    // «Koble til Skjold-konto»: tilstanden er laget av serveren for en innlogget bruker (POST /api/auth/skjold/link).
    const link = pending.get(state)?.linkUid && pending.get(state).provider === name ? pending.get(state).linkUid : null;
    // «Logg inn med Skjold» for en publisert side (publisering.js): tilstanden er laget av serveren.
    const publish = name === 'skjold' && pending.get(state)?.publish ? pending.get(state).publish : null;
    const app = new URL(req.url, 'http://x').searchParams.get('app') === '1';
    // passkey=1: «Logg inn med Skjold» ber om den universelle Skjold-passkeyen (login_hint=passkey). Bare til Skjold
    // Cloud (OIDC-klienten kommer alltid fra koblingen), og ikke ved «Koble til Skjold-konto».
    const passkey = name === 'skjold' && !link && new URL(req.url, 'http://x').searchParams.get('passkey') === '1';
    try {
      const d = await discovery(p.issuer), verifier = crypto.randomBytes(32).toString('base64url'), nonce = rid(), redirect = p.base(req) + p.callback;
      pending.set(state, { provider: name, redirect, verifier, nonce, at: Date.now(), ...(link ? { linkUid: link } : {}), ...(publish ? { publish } : {}), ...(app ? { app } : {}), ...(ekstra?.initiate ? { initiate: ekstra.initiate } : {}) });
      const u = new URL(d.authorization_endpoint);
      Object.entries({ response_type: 'code', client_id: p.client_id, redirect_uri: redirect, scope: 'openid email profile', state, nonce,
        code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
        ...(passkey ? { login_hint: 'passkey' } : {}), ...(prompt ? { prompt } : {}) }).forEach(([k, v]) => u.searchParams.set(k, v));
      res.writeHead(302, { Location: u.toString() }); res.end();
    } catch { html(res, 502, 'Fikk ikke kontakt med innloggingstjenesten.'); }
  };
  // Innlogging startet fra Skjold Cloud («Mine tjenester»): tilbake til web-appen, som henter økten med /api/sso/poll.
  // Feiler den stille innloggingen (login_required …), viser appen innloggingssiden som vanlig.
  const tilAppen = (res, p, param, verdi) => {
    const u = new URL(p.initiate.target || '/', p.initiate.origin);
    u.searchParams.set(param, verdi);
    res.writeHead(302, { Location: u.toString(), 'Cache-Control': 'no-store' }); res.end();
  };
  const ssoCallback = name => async (req, res) => {
    const q = new URL(req.url, 'http://x').searchParams, state = q.get('state'), p = pending.get(state), prov = providers[name]();
    if (!p || p.provider !== name) return html(res, 400, 'Innloggingen har utløpt. Prøv igjen fra appen.');
    if (!prov) { p.error = 'Innloggingen er ikke lenger slått på'; return html(res, 400, p.error); }
    if (q.get('error')) {
      p.error = q.get('error_description') || q.get('error');
      if (p.initiate) { pending.delete(state); return tilAppen(res, p, 'skjold_innlogging_feil', String(q.get('error')).replace(/[^a-z_]/g, '').slice(0, 40)); }
      return html(res, 400, 'Innloggingen ble avbrutt.');
    }
    try {
      const d = await discovery(prov.issuer);
      const tr = await fetch(d.token_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: p.redirect, client_id: prov.client_id, client_secret: prov.client_secret, code_verifier: p.verifier }) });
      const tok = await tr.json(); if (!tr.ok) throw new Error(tok.error_description || tok.error || 'tokenfeil');
      let claims = JSON.parse(Buffer.from(tok.id_token.split('.')[1], 'base64url').toString());
      if (claims.nonce !== p.nonce || claims.aud !== prov.client_id && !(Array.isArray(claims.aud) && claims.aud.includes(prov.client_id))) throw new Error('Ugyldig ID-token');
      if (!claims.email && d.userinfo_endpoint) claims = { ...claims, ...(await (await fetch(d.userinfo_endpoint, { headers: { Authorization: `Bearer ${tok.access_token}` } })).json()) };
      if (!claims.email) throw new Error('Innloggingstjenesten sendte ingen e-post');
      // Innlogging for en publisert side: bare brukere på serveren eller medlemmer av Skjold-kontoen. Ingen økt i appen.
      if (p.publish) {
        pending.delete(state);
        const member = (claims.sub && await userBySub(claims.sub)) || await userByEmail(claims.email) || await skjold?.isMember?.(claims.email);
        if (!member) return html(res, 403, 'Siden er bare for brukere av denne Skjold-kontoen.');
        audit(null, 'published_login', claims.email);
        return publishLogin ? publishLogin(req, res, p.publish, claims) : html(res, 400, 'Ikke tilgjengelig.');
      }
      // Koble Skjold til en lokal konto som allerede er logget inn. Ingen ny økt.
      if (name === 'skjold' && p.linkUid) {
        if (!claims.sub) throw new Error('Skjold sendte ingen bruker-ID');
        const other = await userBySub(claims.sub);
        if (other && other.id !== p.linkUid) throw new Error('Denne Skjold-kontoen er allerede koblet til en annen bruker');
        await db.query('UPDATE users SET skjold_sub=$2, name=coalesce($3, name), picture=coalesce($4, picture) WHERE id=$1', [p.linkUid, claims.sub, claims.name || null, claims.picture || null]);
        Object.assign(p, { linked: true }); audit(p.linkUid, 'skjold_linked', claims.email);
        return html(res, 200, 'Skjold-kontoen er koblet til. Gå tilbake til Skjold Notat.', p.app);
      }
      // Kontoen finnes først på skjold_sub, så på e-post.
      // Eieren av Skjold-koblingen blir administrator. Ellers følger rollen reglene i setup.js.
      let u = (name === 'skjold' && claims.sub && await userBySub(claims.sub)) || await userByEmail(claims.email);
      const barn = name === 'skjold' && (claims.barn === true || claims.skjold_rolle === 'barn');
      const role = barn ? 'member' : await ssoRole(claims.email, name);
      if (!u) {
        if (role !== 'admin' && !(await prov.mayCreate(claims.email))) throw new Error('Ingen konto for ' + claims.email);
        u = (await db.query('INSERT INTO users(email, pw_hash, role) VALUES ($1,$2,$3) ON CONFLICT (email) DO UPDATE SET email=excluded.email RETURNING id, email', [claims.email.toLowerCase().trim(), hash(crypto.randomBytes(24).toString('hex')), role])).rows[0];
      } else if (role === 'admin' && name === 'skjold' && !barn) await db.query("UPDATE users SET role='admin' WHERE id=$1", [u.id]);
      if (name === 'skjold') {
        await db.query('UPDATE users SET skjold_sub=$2, name=coalesce($3, name), picture=coalesce($4, picture) WHERE id=$1', [u.id, claims.sub || null, claims.name || null, claims.picture || null]);
        // Familiekontoen i Skjold Cloud: rolle, barn, grenser og tjenester lagres. En barneprofil blir aldri administrator.
        await db.query('UPDATE users SET skjold_claims=$2 WHERE id=$1', [u.id, JSON.stringify(skjoldClaims(claims))]);
        if (barn) await db.query("UPDATE users SET role='member' WHERE id=$1 AND role='admin'", [u.id]);
      }
      const token = crypto.randomBytes(32).toString('hex');
      // sid fra Skjold brukes av felles utlogging (cloud.js) til å finne økten.
      await db.query('INSERT INTO sessions(token, user_id, user_agent, via, skjold_sid) VALUES ($1,$2,$3,$4,$5)', [token, u.id, prov.label + ' · ' + String(req.headers['user-agent'] || '').slice(0, 180), name, name === 'skjold' && claims.sid ? String(claims.sid) : null]);
      Object.assign(p, { token, email: u.email }); audit(u.id, prov.audit, prov.label);
      Promise.resolve(onLogin({ uid: u.id, ua: req.headers['user-agent'], email: u.email, via: prov.label })).catch(() => {});
      if (p.initiate) return tilAppen(res, p, 'skjold_innlogging', state);
      html(res, 200, 'Du er logget inn. Gå tilbake til Skjold Notat.', p.app);
    } catch (e) {
      p.error = e.message;
      if (p.initiate) { pending.delete(state); return tilAppen(res, p, 'skjold_innlogging_feil', 'server_error'); }
      html(res, 400, e.message, p.app);
    }
  };

  // ---------- Notion-API ----------
  const NOTION = 'https://api.notion.com/v1';
  const notion = async (token, p, body) => {
    const r = await fetch(NOTION + p, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) }).catch(() => { throw Object.assign(new Error('Fikk ikke kontakt med api.notion.com fra serveren'), { code: 502 }); });
    const j = await r.json();
    if (!r.ok) throw Object.assign(new Error('Notion: ' + (j.message || r.status)), { code: r.status === 401 ? 400 : 502 });
    return j;
  };
  const rich = a => (a || []).map(t => t.plain_text).join('');
  async function storeRemote(url, uid) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!r.ok) return url;
      const buf = Buffer.from(await r.arrayBuffer()), id = crypto.randomBytes(18).toString('base64url');
      fs.writeFileSync(path.join(FILES, id), buf);
      await db.query('INSERT INTO files(id, user_id, name, mime, size) VALUES ($1,$2,$3,$4,$5)', [id, uid, 'notion-bilde', r.headers.get('content-type') || 'image/png', buf.length]);
      return `/api/files/${id}`;
    } catch { return url; }
  }
  async function notionBlocks(token, id, uid, depth = 0) {
    const out = []; let cursor;
    do {
      const j = await notion(token, `/blocks/${id}/children?page_size=100${cursor ? '&start_cursor=' + cursor : ''}`);
      for (const b of j.results) {
        const v = b[b.type] || {}, text = rich(v.rich_text);
        const push = x => out.push({ id: rid(), ...x });
        switch (b.type) {
          case 'paragraph': push({ type: 'p', text }); break;
          case 'heading_1': case 'heading_2': case 'heading_3': push({ type: 'h', text }); break;
          case 'bulleted_list_item': case 'numbered_list_item': push({ type: 'li', text }); break;
          case 'to_do': push({ type: 'todo', text, done: !!v.checked }); break;
          case 'quote': push({ type: 'quote', text }); break;
          case 'callout': push({ type: 'callout', icon: v.icon?.emoji || '💡', text }); break;
          case 'code': push({ type: 'callout', icon: '⌨️', text }); break;
          case 'equation': push({ type: 'math', text: v.expression }); break;
          case 'divider': push({ type: 'divider', text: '' }); break;
          case 'toggle': {
            const kids = b.has_children && depth < 2 ? await notionBlocks(token, b.id, uid, depth + 1) : [];
            push({ type: 'toggle', text, body: kids.map(k => k.text).filter(Boolean).join('\n') }); break;
          }
          case 'image': { const u = v.type === 'external' ? v.external.url : v.file?.url; if (u) push({ type: 'image', url: v.type === 'file' ? await storeRemote(u, uid) : u, text: rich(v.caption) }); break; }
          case 'bookmark': case 'link_preview': push({ type: 'p', text: v.url }); break;
          default: if (text) push({ type: 'p', text });
        }
      }
      cursor = j.has_more ? j.next_cursor : null;
    } while (cursor);
    return out;
  }

  const routes = {
    // ----- Deling -----
    'POST /api/shares': async (req, res, uid) => {
      const { pageId, email, role = 'edit' } = await readJson(req);
      const m = await userByEmail(email);
      if (!m) return send(res, 404, { error: 'Fant ingen bruker med den e-posten på serveren. Legg dem til under Personer først.' });
      if (m.id === uid) return send(res, 400, { error: 'Du eier allerede siden' });
      if (!(await workspace(uid)).pages?.[pageId]) return send(res, 404, { error: 'Siden er ikke synket ennå – prøv igjen om et øyeblikk' });
      await db.query('INSERT INTO shares(owner_id, page_id, member_id, role) VALUES ($1,$2,$3,$4) ON CONFLICT (owner_id, page_id, member_id) DO UPDATE SET role=$4', [uid, pageId, m.id, role === 'read' ? 'read' : 'edit']);
      audit(uid, 'page_shared', `${pageId} → ${m.email}`); send(res, 200, { ok: true });
    },
    'POST /api/shares/list': async (req, res, uid) => {
      const { pageId } = await readJson(req);
      send(res, 200, (await db.query('SELECT s.member_id, u.email, u.name, u.picture, s.role FROM shares s JOIN users u ON u.id=s.member_id WHERE owner_id=$1 AND page_id=$2 ORDER BY u.email', [uid, pageId])).rows);
    },
    'POST /api/shares/remove': async (req, res, uid) => {
      const { pageId, memberId } = await readJson(req);
      await db.query('DELETE FROM shares WHERE owner_id=$1 AND page_id=$2 AND member_id=$3', [uid, pageId, memberId]); send(res, 200, { ok: true });
    },
    'GET /api/shared': async (req, res, uid) => {
      const rows = (await db.query('SELECT s.owner_id, s.page_id, s.role, s.created_at, u.email, u.name, u.picture FROM shares s JOIN users u ON u.id=s.owner_id WHERE member_id=$1 ORDER BY s.created_at DESC', [uid])).rows;
      const out = [];
      for (const r of rows) { const p = (await workspace(r.owner_id)).pages?.[r.page_id]; if (p && !p.trashed) out.push({ ownerId: r.owner_id, owner: r.email, ownerName: r.name, ownerPicture: r.picture, pageId: r.page_id, role: r.role, since: r.created_at, page: p }); }
      send(res, 200, out);
    },
    'POST /api/shared/save': async (req, res, uid) => {
      const { ownerId, pageId, page } = await readJson(req);
      const s = (await db.query('SELECT role FROM shares WHERE owner_id=$1 AND page_id=$2 AND member_id=$3', [ownerId, pageId, uid])).rows[0];
      if (!s || s.role !== 'edit') return send(res, 403, { error: 'Du har bare lesetilgang' });
      await saveWs(ownerId, d => { const cur = d.pages?.[pageId]; if (!cur) return d;
        const keep = Object.fromEntries(KEEP.filter(k => k in cur).map(k => [k, cur[k]]));
        const incoming = Object.fromEntries(Object.entries(page || {}).filter(([k]) => !KEEP.includes(k)));
        return { ...d, pages: { ...d.pages, [pageId]: { ...incoming, ...keep, t: Date.now() } } }; });
      send(res, 200, { ok: true });
    },

    // ----- SSO -----
    'GET /api/sso/config': async (req, res) => send(res, 200, { enabled: ssoOn(), name: settings.oidc_name || 'SSO', skjold: !!providers.skjold() }),
    'GET /api/sso/start': ssoStart('sso'),
    'GET /api/sso/callback': ssoCallback('sso'),
    'GET /api/auth/skjold/start': ssoStart('skjold'),
    'GET /api/auth/skjold/callback': ssoCallback('skjold'),
    // initiate_login_uri (OIDC Core 4): «Mine tjenester» i Skjold Cloud åpner Notat innlogget med ett klikk.
    // Prøver stille (prompt=none) og sender så nettleseren til web-appen.
    'GET /api/auth/skjold/initiate': async (req, res) => {
      const o = skjold?.oidc(), q = new URL(req.url, 'http://x').searchParams;
      if (!o) return html(res, 400, 'Skjold-innlogging er ikke slått på. Koble Notat til Skjold Cloud først.');
      if (q.get('iss') && q.get('iss').replace(/\/$/, '') !== o.issuer.replace(/\/$/, '')) return html(res, 400, 'Ukjent innloggingstjeneste.');
      const origin = new URL(providers.skjold().base(req)).origin;
      let target = '/';
      try { const t = new URL(q.get('target_link_uri') || '/', origin); if (t.origin === origin && !t.pathname.startsWith('/api/')) target = t.pathname + t.search; } catch { /* ugyldig: forsiden */ }
      return ssoStart('skjold')(req, res, null, [], { state: crypto.randomBytes(18).toString('hex'), prompt: 'none', initiate: { origin, target } });
    },
    // Start «Koble til Skjold-konto» for den som er logget inn. Svaret er tilstanden appen åpner start-adressen med.
    'POST /api/auth/skjold/link': async (req, res, uid) => {
      if (!providers.skjold()) return send(res, 400, { error: 'Skjold-innlogging er ikke slått på. Koble Notat til Skjold Cloud først.' });
      const state = crypto.randomBytes(18).toString('hex');
      pending.set(state, { provider: 'skjold', linkUid: uid, at: Date.now() });
      send(res, 200, { state, start: '/api/auth/skjold/start?state=' + state });
    },

    // Den som er logget inn. skjold: kontoen har Skjold. skjold_session: økten er startet med «Logg inn med Skjold».
    // ring: Skjold-ringen vises bare når begge er sanne.
    'GET /api/me': async (req, res, uid) => {
      const u = (await db.query('SELECT id, email, name, picture, role, skjold_sub FROM users WHERE id=$1', [uid])).rows[0];
      if (!u) return send(res, 404, { error: 'Fant ikke brukeren' });
      const token = (req.headers.authorization || '').replace(/^Bearer /, '');
      const via = token ? (await db.query('SELECT via FROM sessions WHERE token=$1 AND user_id=$2', [token, uid])).rows[0]?.via : null;
      const skjoldAcc = !!u.skjold_sub, skjoldSession = skjoldAcc && via === 'skjold';
      send(res, 200, { id: u.id, email: u.email, name: u.name || '', picture: u.picture || '', role: u.role, skjold: skjoldAcc, skjold_session: skjoldSession, ring: skjoldSession });
    },
    'GET /api/sso/poll': async (req, res) => {
      const state = new URL(req.url, 'http://x').searchParams.get('state'), p = pending.get(state);
      if (!p) return send(res, 404, { error: 'Utløpt' });
      if (p.token || p.error || p.linked) { pending.delete(state); return send(res, p.error ? 400 : 200, p.error ? { error: p.error } : p.linked ? { linked: true } : { token: p.token, email: p.email }); }
      send(res, 202, { waiting: true });
    },

    // ----- Notion-API-import -----
    'POST /api/import/notion': async (req, res, uid) => {
      const { token } = await readJson(req);
      if (!token) return send(res, 400, { error: 'Mangler integrasjonsnøkkel' });
      try {
        const found = []; let cursor;
        do { const j = await notion(token, '/search', { filter: { property: 'object', value: 'page' }, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }); found.push(...j.results); cursor = j.has_more ? j.next_cursor : null; } while (cursor && found.length < 500);
        if (!found.length) return send(res, 404, { error: 'Fant ingen sider. Del sidene med integrasjonen i Notion (··· → Tilkoblinger).' });
        const ids = Object.fromEntries(found.map(p => [p.id, 'p' + rid()])), pages = {}, roots = [];
        for (const p of found) {
          const titleProp = Object.values(p.properties || {}).find(x => x.type === 'title');
          const icon = p.icon?.type === 'emoji' ? p.icon.emoji : 'doc', cover = p.cover?.type === 'external' ? `url("${p.cover.external.url}")` : undefined;
          const parent = p.parent?.type === 'page_id' && ids[p.parent.page_id] ? ids[p.parent.page_id] : null;
          pages[ids[p.id]] = { icon, cover, title: rich(titleProp?.title) || 'Uten tittel', props: [], blocks: await notionBlocks(token, p.id, uid), parent, t: Date.now() };
          if (!pages[ids[p.id]].blocks.length) pages[ids[p.id]].blocks = [{ id: rid(), type: 'p', text: '' }];
          if (!parent) roots.push(ids[p.id]);
        }
        audit(uid, 'import_notion_api', String(found.length)); send(res, 200, { pages, roots });
      } catch (e) { send(res, e.code || 502, { error: e.message }); }
    }
  };
  const startPublishLogin = (state, publish) => pending.set(state, { provider: 'skjold', publish, at: Date.now() });
  return { startPublishLogin, onPublishLogin: fn => { publishLogin = fn; }, routes, publicKeys: ['GET /api/sso/config', 'GET /api/sso/start', 'GET /api/sso/callback', 'GET /api/sso/poll', 'GET /api/auth/skjold/start', 'GET /api/auth/skjold/callback', 'GET /api/auth/skjold/initiate'] };
}
