// En falsk Google (OAuth og Tasks API) i minnet for testene av Google Tasks-synken. Ingen ekte nettverkskall:
// fetch() her svarer på adressene til accounts.google.com, oauth2.googleapis.com og tasks.googleapis.com, og kaster for alt annet.
import { createHash } from 'node:crypto';

export function lagFalskGoogle() {
  const lister = []; // {id, title, updated}
  const oppgaver = new Map(); // listeId → [task] i rekkefølge (hovedoppgaver og underoppgaver hver for seg via parent)
  const logg = [];
  let teller = 0, klokke = Date.now();
  const tid = () => new Date((klokke = Math.max(klokke + 1, Date.now()))).toISOString();
  const nyId = (p) => `${p}${(++teller).toString(36)}x`;
  const g = {
    lister, oppgaver, logg, feilNeste: [], tilbakekalt: [], challenge: null, accessToken: 'at-1', refreshToken: 'rt-hemmelig-token',
    kode: 'kode-ok', klientId: '123-abc.apps.googleusercontent.com', klientSecret: 'hemmelig-secret',
    nyListe(title) { const l = { id: nyId('L'), title, updated: tid() }; lister.push(l); oppgaver.set(l.id, []); return l; },
    ny(listeId, felt, { parent = null, previous = null } = {}) {
      const a = oppgaver.get(listeId);
      const t = { id: nyId('T'), etag: `"e${teller}"`, title: '', notes: undefined, status: 'needsAction', updated: tid(), parent: parent ?? undefined, ...felt };
      if (t.status === 'completed' && !t.completed) t.completed = t.updated;
      plasser(a, t, previous);
      return t;
    },
    endre(listeId, id, felt, { updated } = {}) {
      const t = oppgaver.get(listeId).find((x) => x.id === id);
      Object.assign(t, felt);
      for (const [k, v] of Object.entries(felt)) if (v === null) delete t[k];
      t.updated = updated ?? tid(); t.etag = `"e${++teller}"`;
      if (t.status === 'completed' && !t.completed) t.completed = t.updated;
      return t;
    },
    slett(listeId, id) { const t = oppgaver.get(listeId).find((x) => x.id === id); t.deleted = true; t.updated = tid(); t.etag = `"e${++teller}"`; for (const c of oppgaver.get(listeId).filter((x) => x.parent === id)) { c.deleted = true; c.updated = t.updated; } },
    synlige(listeId) { return oppgaver.get(listeId).filter((x) => !x.deleted).sort((a, b) => a.position.localeCompare(b.position)); },
    finn(listeId, title) { return oppgaver.get(listeId).find((x) => !x.deleted && x.title === title); },
    fetch,
  };
  /** Setter t inn etter previous blant søsknene (eller øverst). Som hos Google får bare t ny position (mellom naboene). */
  function plasser(a, t, previous) {
    const søsken = a.filter((x) => (x.parent ?? null) === (t.parent ?? null) && x !== t && x.position).sort((x, y) => x.position.localeCompare(y.position));
    const i = previous ? søsken.findIndex((x) => x.id === previous) + 1 : 0;
    const før = søsken[i - 1] ? Number(søsken[i - 1].position) : null, etter = søsken[i] ? Number(søsken[i].position) : null;
    const p = før == null && etter == null ? 1e15 : før == null ? etter - 1e6 : etter == null ? før + 1e6 : Math.floor((før + etter) / 2);
    t.position = String(p).padStart(20, '0');
    if (!a.includes(t)) a.push(t);
  }
  const svar = (status, data, hoder = {}) => new Response(data === undefined ? null : JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...hoder } });

  async function fetch(input, init = {}) {
    const url = new URL(String(input)), metode = init.method ?? 'GET';
    logg.push({ metode, sti: url.pathname, query: Object.fromEntries(url.searchParams) });
    if (g.feilNeste.length) { const s = g.feilNeste.shift(); return svar(s, { error: { message: 'falsk feil' } }, s === 429 ? { 'retry-after': '1' } : {}); }
    if (url.host === 'oauth2.googleapis.com' && url.pathname === '/token') {
      const f = new URLSearchParams(String(init.body));
      if (f.get('client_id') !== g.klientId || f.get('client_secret') !== g.klientSecret) return svar(401, { error: 'invalid_client' });
      if (f.get('grant_type') === 'authorization_code') {
        if (f.get('code') !== g.kode) return svar(400, { error: 'invalid_grant' });
        if (createHash('sha256').update(f.get('code_verifier') ?? '').digest('base64url') !== g.challenge) return svar(400, { error: 'invalid_grant', error_description: 'PKCE' });
        return svar(200, { access_token: g.accessToken, expires_in: 3599, refresh_token: g.refreshToken, scope: 'https://www.googleapis.com/auth/tasks', token_type: 'Bearer' });
      }
      if (f.get('grant_type') === 'refresh_token') {
        if (f.get('refresh_token') !== g.refreshToken || g.tilbakekalt.includes(f.get('refresh_token'))) return svar(400, { error: 'invalid_grant' });
        return svar(200, { access_token: g.accessToken, expires_in: 3599, token_type: 'Bearer' });
      }
      return svar(400, { error: 'unsupported_grant_type' });
    }
    if (url.host === 'oauth2.googleapis.com' && url.pathname === '/revoke') { g.tilbakekalt.push(new URLSearchParams(String(init.body)).get('token')); return svar(200, {}); }
    if (url.host !== 'tasks.googleapis.com') throw new TypeError(`Ingen nettverkskall i testene (${url.host})`);
    if (init.headers?.Authorization !== `Bearer ${g.accessToken}`) return svar(401, { error: { message: 'Invalid Credentials' } });
    const sti = url.pathname.replace(/^\/tasks\/v1/, '').split('/').map(decodeURIComponent);
    const kropp = init.body ? JSON.parse(String(init.body)) : {};
    const qp = url.searchParams;
    // /users/@me/lists[/@default]
    if (sti[1] === 'users') {
      if (sti[4] === '@default') return svar(200, lister[0]);
      if (metode === 'GET') return svar(200, { kind: 'tasks#taskLists', items: lister });
      if (metode === 'POST') return svar(200, g.nyListe(kropp.title));
    }
    if (sti[1] === 'lists') {
      const a = oppgaver.get(sti[2]);
      if (!a) return svar(404, { error: { message: 'Not Found' } });
      const id = sti[4];
      if (!id && metode === 'GET') {
        let ut = [...a].sort((x, y) => (x.parent ? 1 : 0) - (y.parent ? 1 : 0) || x.position.localeCompare(y.position));
        if (qp.get('updatedMin')) ut = ut.filter((x) => x.updated >= qp.get('updatedMin'));
        if (qp.get('showDeleted') !== 'true') ut = ut.filter((x) => !x.deleted);
        if (qp.get('showHidden') !== 'true') ut = ut.filter((x) => !x.hidden);
        const maks = Number(qp.get('maxResults') ?? 20), fra = Number(qp.get('pageToken') ?? 0);
        return svar(200, { kind: 'tasks#tasks', items: ut.slice(fra, fra + maks), ...(fra + maks < ut.length ? { nextPageToken: String(fra + maks) } : {}) });
      }
      if (!id && metode === 'POST') return svar(200, g.ny(sti[2], { ...kropp, completed: kropp.completed ?? undefined, due: kropp.due ?? undefined }, { parent: qp.get('parent'), previous: qp.get('previous') }));
      const t = a.find((x) => x.id === id);
      if (!t || (t.deleted && metode !== 'GET')) return svar(404, { error: { message: 'Not Found' } });
      if (sti[5] === 'move' && metode === 'POST') { t.updated = tid(); t.etag = `"e${++teller}"`; plasser(a, t, qp.get('previous')); return svar(200, t); }
      if (metode === 'PATCH') return svar(200, g.endre(sti[2], id, kropp));
      if (metode === 'DELETE') { g.slett(sti[2], id); return new Response(null, { status: 204 }); }
      if (metode === 'GET') return svar(200, t);
    }
    return svar(404, { error: { message: 'Not Found' } });
  }
  return g;
}
