import { skybackup } from './skybackup.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type { AppConfig } from './config.js';
import { Db } from './db.js';
import type { Ctx, Logger } from './context.js';
import { Cloud, type CloudOptions } from './cloud.js';
import { hashPassword, userForToken, validUsername } from './auth.js';
import { HttpError, tokenFrom } from './http.js';
import { Massevakt, type MassevaktHendelse } from './slettevern.js';
import { Store, type StoreHendelse } from './store.js';
import { Thumbs } from './thumbs.js';
import { kontorMiniatyr } from './kontor/miniatyr.js';
import { Scanner } from './scanner.js';
import { authRoutes } from './routes/auth.js';
import { oktRoutes } from './routes/okter.js';
import { tofaktorRoutes } from './routes/tofaktor.js';
import { fileRoutes } from './routes/files.js';
import { uploadRoutes, cleanUploads } from './routes/uploads.js';
import { syncRoutes } from './routes/sync.js';
import { Shares, shareRoutes } from './routes/shares.js';
import { workspaceRoutes } from './routes/workspace.js';
import { snarveiRoutes } from './routes/snarvei.js';
import { skjoldRoutes } from './routes/skjold.js';
import { kontorRoutes } from './kontor/index.js';
import { epostRoutes } from './epost.js';
import { Gjester, gjestRoutes } from './gjest.js';
import { SkjoldGodkjenn } from './godkjenn.js';
import { discover, oidcConfig } from './oidc.js';
import { webdav } from './webdav.js';
import { DiskHub, diskRoutes } from './disker.js';
import { registerWeb } from './web.js';
import { smbRoutes } from './routes/smb.js';
import { skannRoutes } from './skann/index.js';
import { boligRoutes } from './bolig.js';
import { Laas, laastRoutes } from './laast/index.js';
import { SmbJobber } from './smb/import.js';
import { Smbclient, type SmbKlient } from './smb/klient.js';

export const VERSION = '0.1.0';

export interface App {
  f: FastifyInstance;
  ctx: Ctx;
  cloud: Cloud;
  shares: Shares;
  /** Gjester uten konto (deling med e-post, gjest.ts). */
  gjester: Gjester;
  /** Eksterne disker (Skjold Drive Lager). */
  disker: DiskHub;
  scanner: Scanner;
  /** «Godkjenn innlogging» fra appen (Skjold Cloud). */
  godkjenn: SkjoldGodkjenn;
  /** Import fra nettverksdeling (SMB). */
  smb: SmbJobber;
  version: string;
  /** Ferdig når Skjold Cloud er sjekket ved oppstart. Testene venter på den. */
  cloudReady: Promise<void>;
  close(): Promise<void>;
}

export interface AppDeps {
  config: AppConfig;
  fetch?: typeof fetch;
  logger?: boolean;
  /** Bytt ut cloudflared og tidtakere (tester). */
  cloud?: CloudOptions;
  /** Bytt ut SMB-klienten (tester). */
  smbKlient?: SmbKlient;
}

export async function buildApp(deps: AppDeps): Promise<App> {
  const { config } = deps;
  const db = new Db(join(config.dataDir, 'drive.db'));

  // Hemmeligheten for signaturer: lages én gang og lagres i databasen.
  let secret = db.getSetting<string>('secret');
  if (!secret) {
    secret = randomBytes(32).toString('base64url');
    db.setSetting('secret', secret);
  }

  const f = Fastify({ logger: deps.logger ?? false, bodyLimit: 10 * 1024 * 1024, trustProxy: true, return503OnClosing: false });
  const log: Logger = {
    info: (m) => f.log.info(m),
    warn: (m) => f.log.warn(m),
    error: (m) => f.log.error(m),
  };
  const store = new Store(db, config);
  // Massevakt (slettevern.ts): mange slettinger eller overskrivinger på kort tid logges og varsles.
  store.vakt = new Massevakt({
    grense: config.masseGrense,
    vinduMs: config.masseMinutter * 60_000,
    varsle: (ownerId, antall, hva) => {
      // De siste hendelsene vises under «Sikkerhetsbuffer» i administrasjonen.
      const før = db.getSetting<MassevaktHendelse[]>('massevakt') ?? [];
      db.setSetting('massevakt', [{ at: Date.now(), owner_id: ownerId, antall, hva }, ...før].slice(0, 50));
      f.log.warn(`Massevakt: ${antall} filer ${hva} for ${db.get<{ username: string }>('SELECT username FROM users WHERE id = ?', ownerId)?.username ?? ownerId} på ${config.masseMinutter} minutter`);
      store.events.emit('hendelse', { type: 'masse', ownerId, antall, hva } satisfies StoreHendelse);
    },
  });
  await store.init();
  // Låste mapper (laast/): eget passord, filene kryptert på disken.
  store.laas = new Laas(db, config, store);
  const ctx: Ctx = { db, config, store, thumbs: new Thumbs(config), log, fetch: deps.fetch ?? fetch, secret };
  const cloud = new Cloud(ctx, VERSION, deps.cloud);
  const scanner = new Scanner(ctx);
  const timers: NodeJS.Timeout[] = [];
  const app: App = {
    f,
    ctx,
    cloud,
    shares: undefined as unknown as Shares,
    gjester: undefined as unknown as Gjester,
    disker: undefined as unknown as DiskHub,
    scanner,
    godkjenn: new SkjoldGodkjenn({
      fetch: ctx.fetch,
      secret,
      klient: () => oidcConfig(ctx),
      discover: (issuer) => discover(ctx, issuer),
      warn: (m) => log.warn(m),
      lager: {
        hent: async (okt) => db.get<{ rt: string }>('SELECT rt FROM skjold_godkjenn WHERE token_hash = ?', okt)?.rt,
        lagre: async (okt, rt) => {
          db.run('INSERT INTO skjold_godkjenn (token_hash, rt, updated_at) VALUES (?, ?, ?) ON CONFLICT (token_hash) DO UPDATE SET rt = excluded.rt, updated_at = excluded.updated_at', okt, rt, Date.now());
        },
        slett: async (okt) => {
          db.run('DELETE FROM skjold_godkjenn WHERE token_hash = ?', okt);
        },
      },
    }),
    smb: new SmbJobber(ctx, deps.smbKlient ?? new Smbclient({ program: config.smb.program, tidsavbrudd: config.smb.tidsavbrudd }), {
      maksFiler: config.smb.maksFiler, maksByte: config.smb.maksByte,
    }),
    version: VERSION,
    cloudReady: Promise.resolve(),
    async close() {
      for (const t of timers) clearInterval(t);
      store.laas?.stopp();
      app.smb.stopp();
      scanner.stop();
      await ctx.thumbs.stopp();
      cloud.stop();
      await app.cloudReady;
      await f.close();
      db.close();
    },
  };
  app.shares = new Shares(app);
  app.gjester = new Gjester(app);
  app.disker = new DiskHub(app);

  // Miniatyrer: dokumenter og PDF lages i bakgrunnen når de lagres (også etter redigering i Skjold Kontor), og
  // ryddes bort når fila slettes for godt. Skjold Kontor lager første side av dokumentene når den svarer.
  if (config.kontor?.miniatyrer !== false) ctx.thumbs.motor = (abs, navn) => kontorMiniatyr(ctx, abs, navn);
  store.events.on('fil-endret', (id: string) => {
    try {
      const row = store.byId(id);
      // Krypterte filer (låste mapper) får aldri miniatyrer: de ville ligget ukryptert i hurtigbufferen.
      if (row && row.type === 'file' && !row.trashed_at && !row.laas_nokkel) ctx.thumbs.planlegg(row, store.abs(row.owner_id, row.path));
    } catch {
      /* databasen er stengt (serveren stopper) */
    }
  });
  store.events.on('fil-slettet', (id: string) => void ctx.thumbs.fjern(id).catch(() => undefined));

  // Varsler i Skjold Cloud: synk-konflikter og lagringsgrense nesten full. Går til brukeren det gjelder
  // (når e-posten er med på serveren i Skjold Cloud), ellers bare til eieren når brukeren er administrator.
  store.events.on('hendelse', (h: StoreHendelse) => {
    const u = db.get<{ username: string; email: string | null; role: string; skjold_sub: string | null }>('SELECT username, email, role, skjold_sub FROM users WHERE id = ?', h.ownerId);
    if (!u) return;
    const til = u.skjold_sub && u.email ? [u.email] : u.role === 'admin' ? 'konto' : null;
    if (h.type === 'masse') {
      // Mange filer slettet eller overskrevet på kort tid: innbrudd eller løsepengevirus? Brukeren og eieren av serveren.
      const varsel = {
        nivå: 'kritisk' as const, nokkel: `masse:${h.ownerId}`, pauseMs: 3600_000,
        tittel: 'Mange filer endret på kort tid i Skjold Drive',
        tekst: `${h.antall} filer er ${h.hva} for ${u.username} de siste ${config.masseMinutter} minuttene. Var det ikke deg: logg ut alle enheter og bytt passord. Eldre versjoner og papirkurven har det som var der før.`,
        lenke: cloud.lenke('/innstillinger'),
      };
      if (Array.isArray(til)) void cloud.puls.varsel({ ...varsel, til });
      void cloud.puls.varsel({ ...varsel, til: 'konto', nokkel: `masse-konto:${h.ownerId}` });
      return;
    }
    if (!til) return;
    if (h.type === 'konflikt') {
      void cloud.puls.varsel({
        nivå: 'info', til, tittel: 'Synk-konflikt i Skjold Drive', nokkel: `konflikt:${h.ownerId}`, pauseMs: 3600_000,
        tekst: `«${h.navn}» ble endret to steder. Begge versjonene er tatt vare på (konfliktkopi).`, lenke: cloud.lenke('/'),
      });
    } else {
      const pst = Math.min(100, Math.floor((h.brukt / h.grense) * 100));
      void cloud.puls.varsel({
        nivå: pst >= 100 ? 'kritisk' : 'advarsel', til, nokkel: `kvote:${h.ownerId}:${pst >= 100 ? 'full' : 'nesten'}`, pauseMs: 24 * 3600_000,
        tittel: pst >= 100 ? 'Lagringsplassen er full' : 'Lagringsplassen er nesten full',
        tekst: `Skjold Drive: ${pst} % av lagringsgrensen er brukt.`, lenke: cloud.lenke('/innstillinger'),
      });
    }
  });

  // Admin fra miljøvariablene, hvis det ikke finnes noen brukere ennå.
  if (config.adminPassword && (config.adminUsername || config.adminEmail)) {
    const n = db.get<{ n: number }>('SELECT count(*) AS n FROM users')!.n;
    if (n === 0) {
      const username = (config.adminUsername ?? config.adminEmail!.split('@')[0]).toLowerCase();
      if (validUsername(username)) {
        const id = randomUUID();
        db.run(`INSERT INTO users (id, username, email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, 'admin', ?, ?)`,
          id, username, config.adminEmail ?? null, 'Administrator', await hashPassword(config.adminPassword), Date.now());
        await store.ensureRoot(id);
        log.info(`La til administratoren ${username}`);
      }
    }
  }

  // Reserve på hytta: hvert svar forteller hvilket sted det kom fra (Skjold Backup bruker det som stemme).
  if (config.reserveSted) {
    const sted = config.reserveSted;
    f.addHook('onSend', async (_req, reply, payload) => { reply.header('x-skjold-sted', sted); return payload; });
  }

  f.setErrorHandler((err: any, _req, reply) => {
    if (err instanceof HttpError) return reply.code(err.status).send({ error: err.message, ...(err.extra ?? {}) });
    if (err?.code === 'ENOENT') return reply.code(404).send({ error: 'Filen finnes ikke på disken' });
    if (err?.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: err.message });
    log.error(err?.stack ?? String(err));
    return reply.code(500).send({ error: 'Noe gikk galt på serveren' });
  });

  // Hvem er innlogget? Settes på hver API-forespørsel; rutene sjekker selv om de krever innlogging.
  f.addHook('onRequest', async (req) => {
    if (!req.url.startsWith('/api/') || req.url.startsWith('/api/health') || req.url.startsWith('/api/public/') || req.url.startsWith('/api/lager/')) return;
    const token = tokenFrom(req);
    if (!token) return;
    req.token = token;
    req.user = userForToken(db, token, { ip: req.ip });
  });

  authRoutes(f, app);
  skybackup(f, ctx);
  oktRoutes(f, app);
  tofaktorRoutes(f, app);
  fileRoutes(f, app);
  uploadRoutes(f, app);
  syncRoutes(f, app);
  shareRoutes(f, app);
  epostRoutes(f, app);
  gjestRoutes(f, app);
  workspaceRoutes(f, app);
  snarveiRoutes(f, app);
  skjoldRoutes(f, app);
  kontorRoutes(f, app);
  diskRoutes(f, app);
  smbRoutes(f, app);
  skannRoutes(f, app);
  boligRoutes(f, app);
  laastRoutes(f, app);
  webdav(f, app);
  await registerWeb(f, config.webDir, VERSION);
  await f.ready();

  if (config.background) {
    scanner.start();
    // Første skanning litt etter oppstart, så serveren svarer med en gang.
    const first = setTimeout(() => void scanner.scanAll(), 5_000);
    first.unref?.();
    const daily = setInterval(() => {
      void store.purgeOld().catch((e) => log.warn(`Tømming av papirkurven feilet: ${String(e)}`));
      void cleanUploads(app).catch(() => undefined);
    }, 6 * 3600_000);
    daily.unref?.();
    timers.push(daily);
  }
  // Skjold Cloud: koble til med nøkkelen, eller meld adressene og start tunnelen. Venter ikke på det.
  app.cloudReady = cloud.init().catch((e) => log.warn(`Skjold Cloud: ${String(e)}`));
  return app;
}
