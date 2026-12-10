import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Filer og vedlegg (GET /api/files/<id>): bare for den som har tilgang, og levert trygt.
//
// Tilgang: den som lastet opp filen, eller den som har filen i arbeidsområdet sitt eller i en side som er delt med seg.
// Profilbilder (users.picture) kan alle innloggede se. Alt annet gir 404, så ingen får vite om filen finnes.
//
// Innlogging: appen sender Bearer-token i fetch, men <img src> kan ikke sende headere. Derfor gir serveren hver innlogget
// bruker en filnøkkel (GET /api/files/key) som gjelder noen timer. Appen lager én signatur per fil med nøkkelen
// (src/filsignatur.js) og legger den på adressen: /api/files/<id>?u=<bruker>&exp=<utløp>&sig=<signatur>.
//   nøkkel   = HMAC-SHA256(serverhemmelighet, "notat-fil|<bruker>|<utløp>")
//   signatur = HMAC-SHA256(nøkkel, <id>), base64url, de første 22 tegnene (128 bit)
// Selve nøkkelen står aldri i en adresse. En adresse som kommer på avveie gjelder bare én fil, til den utløper, og bare
// så lenge brukeren fortsatt har tilgang. Publiserte sider bruker sitt eget publiseringstoken (publisering.js).

export const WINDOW = 6 * 3600;   // sekunder. Utløpet rundes opp til et helt vindu, så adressene er like lenge (hurtiglager).
export const MAX_AGE = 2 * WINDOW + 60;

const b64 = buf => buf.toString('base64url');
export const fileKey = (secret, uid, exp) => b64(crypto.createHmac('sha256', secret).update(`notat-fil|${uid}|${exp}`).digest());
export const fileSig = (key, id) => b64(crypto.createHmac('sha256', key).update(String(id)).digest()).slice(0, 22);
// Utløpet for en nøkkel laget nå: slutten av neste vindu (6–12 timer frem).
export const keyExp = (now = Date.now()) => (Math.floor(now / 1000 / WINDOW) + 2) * WINDOW;

// Sjekker en signert adresse. Gir bruker-ID-en, eller null.
export function verifySigned(secret, id, q, now = Date.now()) {
  const u = String(q.get('u') || ''), exp = String(q.get('exp') || ''), sig = String(q.get('sig') || '');
  if (!/^\d{1,10}$/.test(u) || !/^\d{1,12}$/.test(exp) || !/^[\w-]{22}$/.test(sig)) return null;
  const t = Math.floor(now / 1000), e = +exp;
  if (e <= t || e > t + MAX_AGE) return null;
  const want = Buffer.from(fileSig(fileKey(secret, u, exp), id)), got = Buffer.from(sig);
  return want.length === got.length && crypto.timingSafeEqual(want, got) ? +u : null;
}

// Typene som kan vises i nettleseren. Ikke SVG, HTML eller XML: de kan kjøre skript.
const INLINE = /^(image\/(png|jpeg|gif|webp|avif)|application\/pdf|audio\/(mpeg|mp4|aac|ogg|wav|x-wav|webm|flac|x-m4a)|video\/(mp4|webm|ogg|quicktime))$/;
export const cleanMime = m => String(m || '').split(';')[0].trim().toLowerCase().replace(/^image\/jpg$/, 'image/jpeg');
export const isInline = m => INLINE.test(cleanMime(m));

// Filnavn uten kontrolltegn, skråstreker og anførselstegn. ASCII-utgaven er for eldre nettlesere.
export function safeName(name) {
  const s = String(name || '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029"\\/:*?<>|]/g, '_').replace(/^[.\s]+/, '').trim().slice(0, 150);
  return s || 'fil';
}
export function disposition(name, inline) {
  const n = safeName(name), ascii = n.replace(/[^\x20-\x7e]/g, '_').replace(/[%;]/g, '_');
  return `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(n).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())}`;
}
export function fileHeaders(f, cors = {}) {
  const inline = isInline(f.mime);
  return { ...cors, 'Content-Type': inline ? cleanMime(f.mime) : 'application/octet-stream', 'Content-Disposition': disposition(f.name, inline),
    'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cross-Origin-Resource-Policy': 'cross-origin',
    'Referrer-Policy': 'no-referrer', 'Cache-Control': 'private, max-age=21600' };
}

// Fil-ID-ene (/api/files/<id>) som står i et arbeidsområde eller en side.
export const fileIds = x => new Set([...JSON.stringify(x ?? null).matchAll(/\/api\/files\/([\w-]+)/g)].map(m => m[1]));

export function createFiler({ db, send, auth, workspace, FILES, cors = {}, secret }) {
  const SECRET = secret || (process.env.MARG_SECRET ? crypto.createHash('sha256').update('notat-filer|' + process.env.MARG_SECRET).digest() : crypto.randomBytes(32));

  // Kort hurtiglager for tilgang, så en side med mange bilder ikke leser arbeidsområdet for hvert bilde.
  const cache = new Map();
  const TTL = 30000;
  async function canRead(uid, id) {
    const k = uid + ':' + id, hit = cache.get(k);
    if (hit && Date.now() - hit.at < TTL) return hit.ok;
    const ok = await check(uid, id);
    if (cache.size > 5000) cache.clear();
    if (ok) cache.set(k, { ok, at: Date.now() });   // bare ja huskes: en ny deling virker med en gang
    return ok;
  }
  async function check(uid, id) {
    const f = (await db.query('SELECT user_id FROM files WHERE id=$1', [id])).rows[0];
    if (!f) return false;
    if (f.user_id === uid) return true;
    if (fileIds(await workspace(uid)).has(id)) return true;
    const shares = (await db.query('SELECT owner_id, page_id FROM shares WHERE member_id=$1', [uid])).rows;
    const owners = new Map();
    for (const s of shares) {
      if (!owners.has(s.owner_id)) owners.set(s.owner_id, await workspace(s.owner_id));
      const p = owners.get(s.owner_id)?.pages?.[s.page_id];
      if (p && !p.trashed && fileIds(p).has(id)) return true;
    }
    return (await db.query('SELECT 1 FROM users WHERE picture=$1 LIMIT 1', ['/api/files/' + id])).rows.length > 0;
  }

  const notFound = res => send(res, 404, { error: 'Fant ikke filen' });

  async function serve(req, res, id) {
    const q = new URL(req.url, 'http://x').searchParams;
    const uid = q.has('sig') ? verifySigned(SECRET, id, q) : await auth(req);
    if (uid == null || !(await canRead(uid, id))) return notFound(res);
    const f = (await db.query('SELECT name, mime FROM files WHERE id=$1', [id])).rows[0];
    const file = path.join(FILES, id);
    if (!f || !fs.existsSync(file)) return notFound(res);
    res.writeHead(200, fileHeaders(f, cors));
    fs.createReadStream(file).pipe(res);
  }

  const routes = {
    // Filnøkkelen for den som er logget inn. Appen henter en ny før den gamle går ut.
    'GET /api/files/key': async (req, res, uid) => {
      const exp = keyExp();
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ u: uid, exp, key: fileKey(SECRET, uid, exp) }));
    }
  };
  // Offentlig rute: innloggingen sjekkes her (Bearer eller signert adresse), og alt som ikke slipper gjennom gir 404.
  const param = [['GET', /^\/api\/files\/([\w-]+)$/, true, (req, res, uid, [id]) => serve(req, res, id)]];
  return { routes, param, canRead, SECRET };
}
