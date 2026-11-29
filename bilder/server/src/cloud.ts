import type { Ctx } from './context.js';
import { getSetting, setSetting } from './context.js';
import { one } from './db.js';
import type { UserRow } from './auth.js';

/**
 * Kobling til Skjold Cloud med kode (se «Koble en server med kode» i skjold/sky/README.md):
 * serveren ber om en kode, administratoren godkjenner den på /koble, og serveren får sin nøkkel og en
 * ferdig OIDC-klient for «Logg inn med Skjold». Etterpå synkes brukerne fra members-API-et.
 */
export const CLOUD_KIND = 'skjold-bilder';

export interface CloudSetting {
  url: string;
  server_id: string;
  server_secret: string;
  oidc: { issuer: string; client_id: string; client_secret?: string } | null;
  account?: { sub: string; email?: string; name?: string; picture?: string };
  paired_at: string;
  last_sync_at?: string;
  remote?: Record<string, unknown>;
}

export interface PairState {
  state: 'pending' | 'paired' | 'expired' | 'denied' | 'error';
  user_code?: string;
  verification_uri?: string;
  verification_uri_complete?: string;
  expires_at?: string;
  error?: string;
}

interface Member {
  sub: string;
  name?: string;
  email?: string;
  picture?: string;
  role: 'owner' | 'admin' | 'member';
}

export class Cloud {
  private pair: (PairState & { device_code?: string; interval?: number }) | null = null;
  private timer: NodeJS.Timeout | null = null;
  private syncTimer: NodeJS.Timeout | null = null;

  constructor(private ctx: Ctx, private version: string) {}

  private redirectUris(): string[] {
    const out: string[] = [];
    if (this.ctx.config.publicUrl) out.push(`${this.ctx.config.publicUrl}/api/auth/skjold/callback`);
    out.push(this.ctx.config.oidc.appRedirectUri);
    return out;
  }

  private serverInfo(name: string) {
    return {
      kind: CLOUD_KIND,
      name,
      version: this.version,
      urls: { remote: this.ctx.config.publicUrl ?? null, local: [] as string[] },
      redirect_uris: this.redirectUris(),
      port: this.ctx.config.port,
    };
  }

  async start(name = 'Skjold Bilder'): Promise<PairState> {
    const url = this.ctx.config.cloudUrl;
    const r = await this.ctx.fetch(`${url}/api/cloud/pair/start`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(this.serverInfo(name)),
      signal: AbortSignal.timeout(15_000),
    });
    const j = (await r.json().catch(() => ({}))) as Record<string, any>;
    if (!r.ok || !j.device_code) throw new Error(`Skjold Cloud svarte ${r.status}${j.error ? `: ${j.error}` : ''}`);
    this.pair = {
      state: 'pending',
      device_code: j.device_code,
      user_code: j.user_code,
      verification_uri: j.verification_uri,
      verification_uri_complete: j.verification_uri_complete,
      expires_at: new Date(Date.now() + (Number(j.expires_in) || 600) * 1000).toISOString(),
      interval: Math.max(1, Number(j.interval) || 3),
    };
    this.schedulePoll();
    return this.status();
  }

  private schedulePoll(extra = 0) {
    if (this.timer) clearTimeout(this.timer);
    if (!this.pair || this.pair.state !== 'pending') return;
    this.timer = setTimeout(() => void this.pollOnce(), (this.pair.interval! + extra) * 1000);
    this.timer.unref?.();
  }

  /** Spør Skjold Cloud én gang om koden er godkjent. Brukes av tidtakeren (og av testene). */
  async pollOnce(): Promise<PairState> {
    const p = this.pair;
    if (!p || p.state !== 'pending' || !p.device_code) return this.status();
    if (p.expires_at && Date.parse(p.expires_at) < Date.now()) {
      p.state = 'expired';
      return this.status();
    }
    try {
      const r = await this.ctx.fetch(`${this.ctx.config.cloudUrl}/api/cloud/pair/poll`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ device_code: p.device_code }),
        signal: AbortSignal.timeout(15_000),
      });
      const j = (await r.json().catch(() => ({}))) as Record<string, any>;
      if (r.status === 200 && j.server_id) {
        const setting: CloudSetting = {
          url: this.ctx.config.cloudUrl,
          server_id: j.server_id,
          server_secret: j.server_secret,
          oidc: j.oidc ?? null,
          account: j.account,
          paired_at: new Date().toISOString(),
          remote: j.remote,
        };
        await setSetting(this.ctx.sql, 'cloud', setting);
        p.state = 'paired';
        this.ctx.log.info('Koblet til Skjold Cloud');
        await this.syncMembers().catch((e) => this.ctx.log.warn(`Synk av brukere feilet: ${String(e)}`));
        this.startSync();
        return this.status();
      }
      if (r.status === 428) this.schedulePoll();
      else if (r.status === 429) {
        p.interval = (p.interval ?? 3) + 2;
        this.schedulePoll();
      } else if (j.error === 'expired_token') p.state = 'expired';
      else if (j.error === 'access_denied') p.state = 'denied';
      else {
        p.state = 'error';
        p.error = `Skjold Cloud svarte ${r.status}`;
      }
    } catch (e) {
      this.schedulePoll(3);
      p.error = String(e);
    }
    return this.status();
  }

  async status(): Promise<PairState & { paired: boolean; server_id?: string; account?: CloudSetting['account']; last_sync_at?: string }> {
    const s = await getSetting<CloudSetting>(this.ctx.sql, 'cloud');
    const p = this.pair;
    return {
      state: p?.state ?? (s ? 'paired' : ('none' as any)),
      user_code: p?.state === 'pending' ? p.user_code : undefined,
      verification_uri: p?.state === 'pending' ? p.verification_uri : undefined,
      verification_uri_complete: p?.state === 'pending' ? p.verification_uri_complete : undefined,
      expires_at: p?.state === 'pending' ? p.expires_at : undefined,
      error: p?.error,
      paired: Boolean(s),
      server_id: s?.server_id,
      account: s?.account,
      last_sync_at: s?.last_sync_at,
    };
  }

  private basic(s: CloudSetting) {
    return `Basic ${Buffer.from(`${s.server_id}:${s.server_secret}`).toString('base64')}`;
  }

  /**
   * Henter medlemmene av serveren i Skjold Cloud og oppdaterer brukerne her. Nye medlemmer får en
   * bruker (uten passord; de logger inn med Skjold). Fjernede medlemmer sperres, men slettes ikke.
   */
  async syncMembers(): Promise<{ created: number; updated: number; disabled: number }> {
    const s = await getSetting<CloudSetting>(this.ctx.sql, 'cloud');
    if (!s) throw new Error('Serveren er ikke koblet til Skjold Cloud');
    const r = await this.ctx.fetch(`${s.url}/api/cloud/servers/${encodeURIComponent(s.server_id)}/members`, {
      headers: { authorization: this.basic(s), accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) throw new Error(`Skjold Cloud svarte ${r.status} på medlemslisten`);
    const members = (await r.json()) as Member[];
    const base = s.oidc?.issuer ?? s.url;
    const res = { created: 0, updated: 0, disabled: 0 };
    const subs: string[] = [];
    for (const m of members) {
      if (!m.sub) continue;
      subs.push(m.sub);
      const role = m.role === 'owner' || m.role === 'admin' ? 'admin' : 'user';
      const picture = m.picture ? (m.picture.startsWith('http') ? m.picture : `${base}${m.picture}`) : null;
      const bySub = await one<UserRow>(this.ctx.sql, 'SELECT * FROM users WHERE skjold_sub = $1', [m.sub]);
      const byEmail = !bySub && m.email ? await one<UserRow>(this.ctx.sql, 'SELECT * FROM users WHERE lower(email) = lower($1) AND skjold_sub IS NULL', [m.email]) : undefined;
      const u = bySub ?? byEmail;
      if (u) {
        await this.ctx.sql.query(
          `UPDATE users SET skjold_sub = $2, name = COALESCE(NULLIF($3, ''), name), email = COALESCE(NULLIF($4, ''), email),
                  avatar_url = COALESCE($5, avatar_url), role = CASE WHEN role = 'admin' THEN 'admin' ELSE $6 END, is_disabled = false
            WHERE id = $1`,
          [u.id, m.sub, m.name ?? '', m.email ?? '', picture, role],
        );
        res.updated++;
      } else {
        await this.ctx.sql.query(
          `INSERT INTO users (email, name, avatar_url, role, skjold_sub) VALUES ($1, $2, $3, $4, $5)`,
          [m.email || `${m.sub}@skjold`, m.name ?? '', picture, role, m.sub],
        );
        res.created++;
      }
    }
    // Brukere fra Skjold som ikke lenger er medlemmer, og ikke har eget passord, sperres.
    const dis = await this.ctx.sql.query(
      `UPDATE users SET is_disabled = true WHERE skjold_sub IS NOT NULL AND password_hash IS NULL AND NOT is_disabled AND NOT (skjold_sub = ANY($1::text[])) RETURNING id`,
      [subs],
    );
    res.disabled = dis.length;
    await setSetting(this.ctx.sql, 'cloud', { ...s, last_sync_at: new Date().toISOString() });
    return res;
  }

  /** Synk brukerne hver time. */
  startSync() {
    if (this.syncTimer) return;
    this.syncTimer = setInterval(() => {
      void getSetting(this.ctx.sql, 'cloud').then((s) => s && this.syncMembers().catch((e) => this.ctx.log.warn(`Synk av brukere feilet: ${String(e)}`)));
    }, 3600_000);
    this.syncTimer.unref?.();
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    if (this.syncTimer) clearInterval(this.syncTimer);
  }
}
