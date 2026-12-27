import { registrerSkykopi } from './skykopi.js';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import type { AppConfig } from './config.js';
import { migrate, one, openDatabase, type Sql } from './db.js';
import { getSetting, setSetting, type Ctx, type Logger } from './context.js';
import { Storage } from './storage.js';
import { MlClient } from './ml.js';
import { Geocoder } from './geocode.js';
import { JobQueue } from './jobs.js';
import { lagAppvelger } from './appvelger.js';
import { Cloud, type CloudOptions } from './cloud.js';
import type { Varsel } from './cloudStatus.js';
import { jobbFeilet, sjekkKopier, sjekkStoppetOpplasting } from './varsler.js';
import { ImmichImporter } from './immich.js';
import { hashPassword, userForToken } from './auth.js';
import { HttpError, requireUser, tokenFrom } from './http.js';
import { serverId } from './lokal.js';
import { startLibraryCron } from './library.js';
import { authRoutes } from './routes/auth.js';
import { assetRoutes, purgeAssets } from './routes/assets.js';
import { Massevakt, ryddBuffer, type MassevaktHendelse } from './slettevern.js';
import { albumRoutes } from './routes/albums.js';
import { peopleRoutes } from './routes/people.js';
import { discoverRoutes } from './routes/discover.js';
import { gjestRoutes } from './gjest.js';
import { sharedRoutes } from './routes/shared.js';
import { delMedPersonRoutes } from './routes/delMedPerson.js';
import { GammelImport, type Hjelper } from './gammel.js';
import { gammelRoutes } from './routes/gammel.js';
import { adminRoutes } from './routes/admin.js';
import { collectionRoutes } from './routes/collections.js';
import { skjoldRoutes } from './routes/skjold.js';
import { skjoldSokRoutes } from './routes/skjoldSok.js';
import { folderRoutes } from './routes/folders.js';
import { skjermsparerRoutes } from './routes/skjermsparer.js';
import { delingRoutes } from './routes/deling.js';
import { fotobokRoutes } from './routes/fotobok.js';
import { stackRoutes } from './routes/stabler.js';
import { planleggDeling } from './deling.js';
import { SkjoldGodkjenn } from './godkjenn.js';
import { Mappelaas } from './folders.js';
import { TotpLager } from './tofaktor.js';
import { tofaktorRoutes } from './routes/tofaktor.js';
import { discover, oidcConfig } from './oidc.js';
import { registerWeb } from './web.js';
import { closeExiftool } from './media/exif.js';

export const VERSION = '0.1.0';

export interface App {
  f: FastifyInstance;
  ctx: Ctx;
  cloud: Cloud;
  /** Ferdig når Skjold Cloud er sjekket ved oppstart (kobling eller oppdatering). Testene venter på den. */
  cloudReady: Promise<void>;
  immich: ImmichImporter;
  /** Import fra mappen til en tidligere Skjold Bilder (gammel.ts). */
  gammel: GammelImport;
  /** «Godkjenn innlogging» fra appen (Skjold Cloud). */
  godkjenn: SkjoldGodkjenn;
  /** Låste avlukkede mapper: opplåsingsnøklene (folders.ts). */
  laas: Mappelaas;
  /** Kryptering av TOTP-hemmelighetene (tofaktor.ts). */
  totp: TotpLager;
  /** Mange slettinger på kort tid gir et kritisk varsel (slettevern.ts). */
  vakt: Massevakt;
  close(): Promise<void>;
}

export interface AppDeps {
  config: AppConfig;
  /** Ferdig database (tester). Ellers åpnes DATABASE_URL, eller PGlite i minnet. */
  sql?: Sql;
  fetch?: typeof fetch;
  geocoder?: Geocoder;
  logger?: boolean;
  /** Bytt ut cloudflared og tidtakere (tester). */
  cloud?: CloudOptions;
  /** Bytt ut lesingen av gamle databaser (tester). */
  gammelHjelper?: Hjelper;
}

/** Papirkurven tømmes for bilder som har ligget der i mer enn 30 dager. */
const TRASH_DAYS = 30;

export async function buildApp(deps: AppDeps): Promise<App> {
  const { config } = deps;
  const sql = deps.sql ?? (await openDatabase(config.databaseUrl));
  await migrate(sql);

  // Hemmeligheten for delelenker: SECRET, ellers en tilfeldig som lagres i databasen.
  let secret = config.secret ?? (await getSetting<string>(sql, 'secret'));
  if (!secret) {
    secret = randomBytes(32).toString('base64url');
    await setSetting(sql, 'secret', secret);
  }

  const f = Fastify({ logController: new Fastify.LogController({disableRequestLogging:true}), logger: deps.logger ?? false, bodyLimit: 10 * 1024 * 1024, trustProxy: true });
  const log: Logger = {
    info: (m) => f.log.info(m),
    warn: (m) => f.log.warn(m),
    error: (m) => f.log.error(m),
  };
  const jobs = new JobQueue(config.jobConcurrency);
  const ctx: Ctx = {
    sql,
    config,
    storage: new Storage(config.uploadDir),
    ml: new MlClient(config.mlUrl, deps.fetch ?? fetch),
    geocoder: deps.geocoder ?? Geocoder.load(config.geodataFile),
    jobs,
    log,
    fetch: deps.fetch ?? fetch,
    secret,
  };
  jobs.ctx = ctx;
  const cloud = new Cloud(ctx, VERSION, deps.cloud);
  // Varsler i Skjold Cloud (varsler.ts): jobber som feiler for godt, og telefoner som har sluttet å laste opp.
  const varsle = (v: Varsel) => cloud.puls.varsel(v);
  jobs.onFeilet = (type, msg) => void jobbFeilet(varsle, type, msg, cloud.lenke('/')).catch(() => undefined);
  const immich = new ImmichImporter(ctx);
  // Massevakt (slettevern.ts): mange bilder slettet på kort tid logges, huskes (de siste 50) og varsles som kritisk,
  // til brukeren (når e-posten er med i Skjold Cloud) og til eieren av serveren.
  const vakt = new Massevakt({
    grense: config.masseGrense,
    vinduMs: config.masseMinutter * 60_000,
    varsle: (ownerId, antall, hva) => void (async () => {
      const u = await one<{ name: string; email: string; skjold_sub: string | null }>(sql, 'SELECT name, email, skjold_sub FROM users WHERE id = $1', [ownerId]);
      const navn = u?.name || u?.email || ownerId;
      log.warn(`Massevakt: ${antall} bilder ${hva} på ${config.masseMinutter} minutter`);
      const før = (await getSetting<MassevaktHendelse[]>(sql, 'massevakt')) ?? [];
      await setSetting(sql, 'massevakt', [{ at: Date.now(), owner_id: ownerId, antall, hva }, ...før].slice(0, 50));
      const varsel: Varsel = {
        nivå: 'kritisk', nokkel: `masse:${ownerId}`, pauseMs: 3600_000,
        tittel: 'Mange bilder slettet på kort tid i Skjold Bilder',
        tekst: `${antall} bilder er ${hva} for ${navn} de siste ${config.masseMinutter} minuttene. Var det ikke deg: logg ut alle enheter og bytt passord. Papirkurven og sikkerhetsbufferen (Administrasjon) har bildene.`,
        lenke: cloud.lenke('/'),
      };
      if (u?.skjold_sub && u.email) await varsle({ ...varsel, til: [u.email] });
      await varsle({ ...varsel, til: 'konto', nokkel: `masse-konto:${ownerId}` });
    })().catch((e) => log.warn(`Massevakt: ${String(e)}`)),
  });
  const app: App = {
    f,
    ctx,
    cloud,
    cloudReady: Promise.resolve(),
    immich,
    gammel: new GammelImport(ctx, deps.gammelHjelper),
    laas: new Mappelaas(sql, secret),
    totp: new TotpLager(secret),
    vakt,
    godkjenn: new SkjoldGodkjenn({
      fetch: ctx.fetch,
      secret,
      klient: () => oidcConfig(ctx),
      discover: (issuer) => discover(ctx, issuer),
      warn: (m) => log.warn(m),
      lager: {
        hent: async (okt) => (await one<{ rt: string }>(sql, 'SELECT rt FROM skjold_godkjenn WHERE token_hash = $1', [okt]))?.rt,
        lagre: async (okt, rt) => {
          await sql.query('INSERT INTO skjold_godkjenn (token_hash, rt) VALUES ($1, $2) ON CONFLICT (token_hash) DO UPDATE SET rt = EXCLUDED.rt, updated_at = now()', [okt, rt]);
        },
        slett: async (okt) => {
          await sql.query('DELETE FROM skjold_godkjenn WHERE token_hash = $1', [okt]);
        },
      },
    }),
    async close() {
      stopCron();
      clearInterval(trashTimer);
      clearInterval(delingTimer);
      clearInterval(opplastingTimer);
      cloud.stop();
      await app.cloudReady;
      await jobs.stop();
      await app.gammel.stopp();
      await f.close();
      await closeExiftool();
      if (!deps.sql) await sql.close();
    },
  };

  // Admin fra miljøvariablene, hvis det ikke finnes noen brukere ennå.
  if (config.adminEmail && config.adminPassword) {
    const n = (await one<{ n: number }>(sql, 'SELECT count(*)::int AS n FROM users'))!.n;
    if (n === 0) {
      await sql.query(`INSERT INTO users (email, name, role, password_hash) VALUES ($1, $2, 'admin', $3)`, [
        config.adminEmail, 'Administrator', await hashPassword(config.adminPassword),
      ]);
      log.info('La til administrator');
    }
  }

  await f.register(multipart, { limits: { fileSize: config.maxUploadBytes, files: 1, fields: 20 } });

  // Reserve på hytta: hvert svar forteller hvilket sted det kom fra (Skjold Backup bruker det som stemme).
  if (config.reserveSted) {
    const sted = config.reserveSted;
    f.addHook('onSend', async (_req, reply, payload) => { reply.header('x-skjold-sted', sted); return payload; });
  }

  f.setErrorHandler((err: any, _req, reply) => {
    if (err instanceof HttpError) return reply.code(err.status).send({ error: err.message, ...(err.extra ?? {}) });
    if (err?.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: err.message });
    // Meldingen kan inneholde søket eller innhold fra bildet, så den logges ikke. Type, kode og hvor i koden er nok til å finne feilen.
    const sted = String(err?.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 6).join('\n');
    log.error(`Intern feil i ${_req.routeOptions.url ?? 'ukjent rute'}: ${err?.name ?? 'Feil'}${err?.code ? ' ' + err.code : ''}\n${sted}`);
    return reply.code(500).send({ error: 'Noe gikk galt på serveren' });
  });

  // Hvem er innlogget? Settes på hver forespørsel; rutene sjekker selv om de krever innlogging.
  f.addHook('onRequest', async (req) => {
    if (!req.url.startsWith('/api/') || req.url.startsWith('/api/health')) return;
    const token = tokenFrom(req);
    if (!token) return;
    req.token = token;
    req.user = await userForToken(sql, token);
  });

  // Husk adressene på hjemmenettet som serveren faktisk åpnes på (se lokal.ts). Venter ikke på databasen.
  // Bare fra innloggede brukere: Host-hodet kan settes fritt, og ellers kunne hvem som helst som når porten fylle
  // lista med falske adresser (som appene så prøver, og som melder seg til Skjold Cloud).
  f.addHook('onRequest', async (req) => { if (req.user) void cloud.lokale.merk(req).catch(() => undefined); });

  // server_id: appen sjekker at en lokal adresse er samme server før den bruker den.
  let sid: string | null = null;
  const hentServerId = async () => (sid ??= serverId(await cloud.instanceId()));
  f.get('/api/health', async () => ({ ok: true, version: VERSION, server_id: await hentServerId().catch(() => null) }));

  // Hva appen trenger etter innlogging: ID, versjon og adressene (hjemmenettet og den offentlige).
  f.get('/api/server', async (req) => {
    requireUser(req);
    await cloud.lokale.last();
    return { server_id: await hentServerId(), version: VERSION, local_urls: cloud.localUrls(), public_url: cloud.publicUrl() ?? null };
  });

  // Appvelgeren («Skjold-tjenestene»): lenker rett til de andre tjenestene på kontoen. Se appvelger.ts.
  const appvelger = lagAppvelger({ her: 'bilder', kobling: () => cloud.kobling(), fetch: (...a) => ctx.fetch(...a) });
  f.get('/api/apps', async (req) => {
    requireUser(req);
    return appvelger.liste();
  });

  authRoutes(f, app);
  tofaktorRoutes(f, app);
  assetRoutes(f, app);
  albumRoutes(f, app);
  peopleRoutes(f, app);
  discoverRoutes(f, app);
  sharedRoutes(f, app);
  gjestRoutes(f, app);
  delMedPersonRoutes(f, app);
  adminRoutes(f, app);
  gammelRoutes(f, app);
  registrerSkykopi(f, ctx);
  collectionRoutes(f, app);
  skjoldRoutes(f, app);
  skjoldSokRoutes(f, app);
  folderRoutes(f, app);
  skjermsparerRoutes(f, app);
  delingRoutes(f, app);
  fotobokRoutes(f, app);
  stackRoutes(f, app);
  await registerWeb(f, config.webDir, VERSION);

  if (config.startWorker && process.env.BILDER_OCR === '1') {
    await sql.query(`INSERT INTO jobs (type, asset_id, priority)
      SELECT 'ocr', a.id, -5 FROM assets a JOIN asset_files af ON af.asset_id=a.id AND af.kind='preview'
      LEFT JOIN asset_job_status s ON s.asset_id=a.id
      WHERE a.type='image' AND NOT a.is_trashed AND NOT a.is_offline AND s.ocr_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.type='ocr' AND j.asset_id=a.id AND j.status='failed')
      ON CONFLICT DO NOTHING`);
  }
  if (config.startWorker) jobs.start();
  const stopCron = config.startWorker ? startLibraryCron(ctx) : () => {};
  const trashTimer = setInterval(async () => {
    try {
      const old = await sql.query<{ id: string }>(`SELECT id FROM assets WHERE is_trashed AND trashed_at < now() - ($1 || ' days')::interval`, [String(TRASH_DAYS)]);
      await purgeAssets(ctx, old.map((r) => r.id));
      await ryddBuffer(ctx, config.slettetDager);
    } catch (e) {
      log.warn(`Tømming av papirkurven feilet: ${String(e)}`);
    }
  }, 6 * 3600_000);
  trashTimer.unref?.();
  // Automatisk deling (deling.ts): reglene kjøres også hvert tiende minutt, så bilder der personen er rettet for hånd
  // (flyttet ansikt, slått sammen personer) også kommer med.
  const delingTimer = setInterval(() => {
    if (config.startWorker) void planleggDeling(ctx).catch((e) => log.warn(`Automatisk deling: ${String(e)}`));
  }, 10 * 60_000);
  delingTimer.unref?.();
  async function sjekkBackup() {
    // Bare den innebygde databasen med nattkopi har en statusfil.
    const sist = await readFile('/run/skjold-bilder/dbkopi-tid', 'utf8').then((t) => Number(t) * 1000, () => null);
    await sjekkKopier(ctx, varsle, sist);
  }
  const opplastingTimer = setInterval(() => {
    if (config.startWorker) void sjekkBackup().catch(() => log.warn('Kontroll av sikkerhetskopier feilet.'));
    if (config.startWorker) void sjekkStoppetOpplasting(ctx, varsle, cloud.lenke('/')).catch((e) => log.warn(`Sjekk av opplasting: ${String(e)}`));
  }, 6 * 3600_000);
  opplastingTimer.unref?.();
  // Skjold Cloud: koble til med nøkkelen, eller meld adressene og start tunnelen. Venter ikke på det.
  app.cloudReady = cloud.init().catch((e) => log.warn(`Skjold Cloud: ${String(e)}`));
  return app;
}
