import crypto from 'node:crypto';

// Førstegangsoppsett, roller og registrering.
//
// Regler:
// - Har serveren ingen administrator, kan den første administratoren lages med POST /api/setup/admin.
//   Det virker selv om ALLOW_SIGNUP=false, men bare til det finnes en administrator.
// - Er serveren koblet til Skjold Cloud, blir eieren av koblingen administrator.
// - Etterpå følger registreringen ALLOW_SIGNUP og innstillingene «allow_signup» og «allow_guests».
export const ROLES = ['admin', 'member', 'guest'];

export function createSetup({ db, hash, skjold, audit = () => {}, send, readJson, settings = {}, env = process.env }) {
  const count = async sql => (await db.query(sql)).rows[0].n;
  const userCount = () => count('SELECT count(*)::int n FROM users');
  const needsAdmin = async () => (await count("SELECT count(*)::int n FROM users WHERE role='admin'")) === 0;
  const isAdmin = async uid => uid != null && (await db.query('SELECT role FROM users WHERE id=$1', [uid])).rows[0]?.role === 'admin';
  const signupOpen = () => env.ALLOW_SIGNUP === 'true' || settings.allow_signup === 'true';
  const ownerEmail = () => String(skjold?.status?.().account?.email || '').toLowerCase().trim();

  // Eldre servere: der var første konto administrator uten at det sto i databasen.
  const ensureAdmin = () => db.query("UPDATE users SET role='admin' WHERE id=(SELECT min(id) FROM users) AND NOT EXISTS (SELECT 1 FROM users WHERE role='admin')");

  // Rollen en ny konto fra «Opprett konto» får, eller null når registreringen er stengt.
  async function signupRole() {
    if ((await userCount()) === 0) return 'admin';
    if (signupOpen()) return 'member';
    if (settings.allow_guests === 'true') return 'guest';
    return null;
  }

  // Rollen en ny konto fra innlogging med SSO eller Skjold får.
  async function ssoRole(email, provider) {
    email = String(email || '').toLowerCase().trim();
    if (provider === 'skjold' && email && email === ownerEmail()) return 'admin';
    if (provider !== 'skjold' && (await userCount()) === 0) return 'admin';
    return 'member';
  }

  async function session(uid, req) {
    const token = crypto.randomBytes(32).toString('hex');
    await db.query('INSERT INTO sessions(token, user_id, user_agent) VALUES ($1,$2,$3)', [token, uid, String(req.headers?.['user-agent'] || '').slice(0, 200)]);
    return token;
  }

  async function status() {
    const need = await needsAdmin(), st = skjold?.status?.() || {};
    return {
      needsAdmin: need,
      signup: !need && !!(await signupRole()),
      skjold: { koblet: !!st.connected, login: !!st.oidc, kontoEpost: need && st.connected ? st.account?.email || '' : '' }
    };
  }

  const routes = {
    'GET /api/setup': async (req, res) => send(res, 200, await status()),

    'POST /api/setup/admin': async (req, res) => {
      const { name, email, password } = await readJson(req);
      const e = String(email || '').toLowerCase().trim();
      if (!/^[^\s@]+@[^\s@]+$/.test(e)) return send(res, 400, { error: 'Skriv inn en gyldig e-post' });
      if (String(password || '').length < 8) return send(res, 400, { error: 'Passordet må ha minst 8 tegn' });
      if (!(await needsAdmin())) return send(res, 403, { error: 'Serveren er allerede satt opp. Logg inn i stedet.' });
      // Én setning, så to samtidige forsøk ikke gir to administratorer.
      const u = (await db.query(
        `INSERT INTO users(email, pw_hash, role, name) SELECT $1,$2,'admin',$3 WHERE NOT EXISTS (SELECT 1 FROM users WHERE role='admin')
         ON CONFLICT (email) DO UPDATE SET pw_hash=excluded.pw_hash, role='admin', name=coalesce(excluded.name, users.name) RETURNING id`,
        [e, hash(String(password)), String(name || '').trim() || null])).rows[0];
      if (!u) return send(res, 403, { error: 'Serveren er allerede satt opp. Logg inn i stedet.' });
      audit(u.id, 'setup_admin', e);
      send(res, 200, { token: await session(u.id, req), email: e });
    }
  };

  return { routes, publicKeys: Object.keys(routes), status, needsAdmin, isAdmin, ensureAdmin, signupRole, ssoRole, signupOpen };
}
