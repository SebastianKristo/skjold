import type { FastifyInstance } from 'fastify';
import { get, run, json } from '../db.js';
import { createUser, hasPassword, hashPassword, issueToken, publicUser, selfUser, verifyPassword, type UserRow } from '../auth.js';
import { patchPreferences } from '../preferences.js';
import { Innloggingssperre, sperretMelding } from '../util/sperre.js';
import { getSettings, updateSettings } from '../settings.js';
import { config } from '../config.js';
import { HttpError } from '../util/misc.js';
import { authFlags } from './passwordless.js';
import { engineInfo } from '../engine/state.js';
import { ipInNetworks } from '../admin/network.js';
import { arrInfo } from '../arr/index.js';
import { activeCount as liveTvChannelCount } from '../livetv/store.js';
import { failedRecordingCount } from '../livetv/dvr.js';
import { freeFilmsInfo } from '../free/index.js';
import { localAddressInfo } from '../localAddress.js';
import { serverId } from '../serverId.js';

export function isRemoteRequest(cfIp: string | undefined, ip: string) {
  // «Lokale nettverk» (Nettverk page): addresses the admin listed always count as home
  if (ipInNetworks(cfIp || ip, getSettings().localNetworks ?? '')) return false;
  if (cfIp) return true;
  const v4 = ip.replace(/^::ffff:/, '');
  return !(/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(v4) || ip === '::1' || /^f[cd]/i.test(ip) || /^fe80/i.test(ip));
}

export function setupRequired() {
  return !get('SELECT id FROM users LIMIT 1');
}

/** Felles innloggingssperre (util/sperre.ts). Eksportert for testene. */
export const loginLock = new Innloggingssperre({ hva: 'Media', logg: (m) => console.warn(m) });
/** Sjekkes mot når brukeren ikke finnes, så svartiden ikke røper hvilke brukernavn som finnes. */
let dummyHash: string | null = null;

export default async function authRoutes(app: FastifyInstance) {
  app.get('/api/system/info', async (req) => {
    const s = getSettings();
    return {
      name: s.serverName,
      version: config.version,
      // Fast id (serverId.ts): appene sjekker den før de sender tokenet til en lokal adresse
      serverId: serverId(),
      setupRequired: setupRequired(),
      remoteUrl: s.remoteUrl || null,
      // true when the client reached us through Cloudflare / the internet – clients may pick a lower default quality
      isRemote: isRemoteRequest(req.headers['cf-connecting-ip'] as string | undefined, req.ip),
      auth: authFlags(),
      engine: engineInfo(),
      // Sonarr/Radarr (docs/ARR.md) and household profiles (docs/PROFILES.md)
      arr: arrInfo(),
      profiles: { enabled: true },
      // Direkte-TV (docs/DIREKTE-TV.md): klientene viser «Direkte-TV» bare når det finnes kanaler
      // failedRecordings: opptak som feilet siste døgn (rødt merke på «Opptak»)
      liveTv: { channels: engineInfo().mode === 'jellyfin' ? liveTvChannelCount() : 0, failedRecordings: failedRecordingCount() },
      // Gratis filmer (docs/GRATIS-FILMER.md): klientene viser menypunktet bare når enabled er true og brukeren har
      // tilgang (visibility 'all', eller administrator). Barneprofiler ser det aldri.
      freeFilms: freeFilmsInfo(),
      // Bare under førstegangsoppsettet: den lokale adressen serveren har funnet (casting og Skjold Cloud)
      ...(setupRequired() ? { localUrl: localAddressInfo().url } : {}),
    };
  });

  // Adressene appene kan bruke for denne serveren (lokal forbindelse). Krever innlogging: LAN-IP-ene skal ikke ut til
  // hvem som helst. Appene prøver de lokale først og godtar en bare når `serverId` i /api/system/info stemmer.
  app.get('/api/system/endpoints', async () => {
    const remote = getSettings().remoteUrl?.trim().replace(/\/+$/, '') || null;
    return { serverId: serverId(), localUrls: localAddressInfo().urls, remoteUrl: remote };
  });

  app.post<{ Body: { username: string; password: string; serverName?: string; tmdbApiKey?: string } }>('/api/setup', async (req) => {
    if (!setupRequired()) throw new HttpError(409, 'Serveren er allerede satt opp');
    const { username, password, serverName, tmdbApiKey } = req.body ?? ({} as any);
    const id = createUser(username, password, true);
    updateSettings({ ...(serverName ? { serverName } : {}), ...(tmdbApiKey ? { tmdbApiKey } : {}) });
    const token = issueToken(id, 'Oppsett', 'web');
    return { token, user: selfUser(get<UserRow>('SELECT * FROM users WHERE id = ?', id)!, false) };
  });

  app.post<{ Body: { username: string; password: string; deviceName?: string; deviceType?: string } }>('/api/auth/login', async (req) => {
    const { username, password, deviceName, deviceType } = req.body ?? ({} as any);
    const login = String(username ?? '').trim();
    const wait = loginLock.vent(req.ip, login);
    if (wait > 0) throw new HttpError(429, sperretMelding(wait));
    const row = login ? get<UserRow>('SELECT * FROM users WHERE username = ?', login) : undefined;
    const ok = row ? verifyPassword(String(password ?? ''), row.password_hash) : verifyPassword(String(password ?? ''), (dummyHash ??= hashPassword(String(Math.random()))));
    if (!row || row.active === 0 || !ok) {
      loginLock.feilet(req.ip, login);
      throw new HttpError(401, 'Feil brukernavn eller passord');
    }
    loginLock.lyktes(req.ip, login);
    return { token: issueToken(row.id, deviceName, deviceType), user: selfUser(row, false) };
  });

  app.post('/api/auth/logout', async (req) => {
    run('DELETE FROM tokens WHERE token = ?', req.user.token);
    return { ok: true };
  });

  app.get('/api/me', async (req) => selfUser(get<UserRow>('SELECT * FROM users WHERE id = ?', req.user.id)!, req.user.skjoldSession));

  app.patch<{ Body: Record<string, unknown> }>('/api/me/preferences', async (req) => {
    const row = get<UserRow>('SELECT * FROM users WHERE id = ?', req.user.id)!;
    // Ukjente nøkler ignoreres; de nye «Hopp over»/«Fortsett»-nøklene sjekkes (400) – se preferences.ts.
    const next = patchPreferences(json<Record<string, unknown>>(row.preferences, {}), req.body);
    run('UPDATE users SET preferences = ? WHERE id = ?', JSON.stringify(next), req.user.id);
    return selfUser(get<UserRow>('SELECT * FROM users WHERE id = ?', req.user.id)!, req.user.skjoldSession);
  });

  app.post<{ Body: { currentPassword: string; newPassword: string } }>('/api/me/password', async (req) => {
    const row = get<UserRow>('SELECT * FROM users WHERE id = ?', req.user.id)!;
    // Accounts created from a Skjold account have no password yet – the first one needs no current password.
    if (hasPassword(row.password_hash) && !verifyPassword(req.body?.currentPassword ?? '', row.password_hash)) throw new HttpError(401, 'Feil passord');
    if (!req.body.newPassword || req.body.newPassword.length < 4) throw new HttpError(400, 'Nytt passord må ha minst 4 tegn');
    const { hashPassword } = await import('../auth.js');
    run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(req.body.newPassword), req.user.id);
    // Nytt passord logger ut alle andre enheter (som når admin bytter passordet). Den som har fått tak i en økt,
    // mister den. Første passord for en konto fra Skjold lar de andre øktene være.
    if (hasPassword(row.password_hash)) run('DELETE FROM tokens WHERE user_id = ? AND token != ?', req.user.id, req.user.token);
    return { ok: true };
  });
}
