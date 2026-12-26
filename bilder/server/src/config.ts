import { glimtAdresse, lokal, ML_NAVN } from './analyseLokal.js';
import { lesEpostOppsett, type EpostOppsett } from './epost/index.js';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { stedFraMiljø } from './reserve.js';

/** Oversettelse av stier fra Immich-containeren til stier her, f.eks. «/usr/src/app/upload=/immich». */
export interface PathMap {
  from: string;
  to: string;
}

export interface AppConfig {
  glimt?: { url: string; nokkel: string; modell?: string };
  port: number;
  host: string;
  /** Postgres-adressen. Tom betyr innebygd PGlite (bare for utvikling og tester). */
  databaseUrl: string;
  /** Her lagres opplastinger, miniatyrer og videoer. */
  uploadDir: string;
  /** Dager originalene ligger i sikkerhetsbufferen etter at brukeren har slettet dem for godt (SLETTET_DAGER, 0 = av). */
  slettetDager: number;
  /** Massevakt: så mange bilder lagt i papirkurven eller slettet for godt (MASSE_GRENSE, 0 = av) innen MASSE_MINUTTER gir et kritisk varsel. */
  masseGrense: number;
  masseMinutter: number;
  /** Adressen til ML-tjenesten (bilder/ml). Tom slår av maskinlæring. */
  mlUrl: string;
  /** Den offentlige adressen til serveren, f.eks. https://bilder.eksempel.no. */
  publicUrl?: string;
  /** Mappen med den eksporterte web-appen. */
  webDir?: string;
  adminEmail?: string;
  adminPassword?: string;
  /** Hemmelighet for signerte delelenker. Lages og lagres i databasen hvis den mangler. */
  secret?: string;
  oidc: {
    issuer: string;
    clientId?: string;
    clientSecret?: string;
    /** Lag nye brukere automatisk første gang de logger inn med Skjold. */
    autoRegister: boolean;
    /** Redirect-URI-en appene bruker (registreres hos Skjold Cloud ved kobling). */
    appRedirectUri: string;
  };
  /** Skjold Cloud (SKJOLD_CLOUD_URL). Standard er den konfigurerte OIDC-utstederen. */
  cloudUrl: string;
  /** Koblingsnøkkelen fra Skjold Cloud (SKJOLD_CLOUD_KEY). Med den kobler serveren seg til selv. */
  cloudKey?: string;
  /** Reserve på hytta: stedet tjenesten kjører på (SKJOLD_RESERVE_STED). «hytta» = reserve-modus: ingen ny kobling til
   *  Skjold Cloud og ingen nye adresser meldes, fordi kopien har samme server og tunnel som hjemme. */
  reserveSted?: 'hjem' | 'hytta';
  /** SKJOLD_CLOUD_REMOTE: navnet tunnelen skal få, eller «false» for ingen Skjold-adresse. Tom = Skjold Cloud velger. */
  cloudRemote?: string;
  /**
   * Adressene på hjemmenettet, f.eks. http://192.168.1.20:2283 (SKJOLD_LOCAL_URL, flere med komma). Valgfri:
   * uten den finner serveren adressen selv (se lokal.ts).
   */
  localUrls: string[];
  /** Standard stioversettelse for Immich-import i «link»-modus. */
  immichPathMap: PathMap[];
  /** Der Immich-biblioteket er montert i containeren (bare lesing). Brukes til å finne filene av seg selv. */
  immichRoot: string;
  /**
   * Alle mappene Immich-filene kan ligge i her (IMMICH_ROOTS, komma). Standard: immichRoot, /external og /bibliotek.
   * Når en fil ikke finnes, prøves de i rekkefølge (se `findLocal`).
   */
  immichRoots: string[];
  /** Der mappen fra en tidligere Skjold Bilder er montert, skrivebeskyttet (GAMMEL_ROOT, se gammel.ts). */
  gammelRoot: string;
  /** Immich sin Postgres (IMMICH_DB_URL), for import av alle Immich-brukerne uten API-nøkler. */
  immichDbUrl?: string;
  /** Antall jobber som kjører samtidig. */
  jobConcurrency: number;
  /** Slå av jobbkøen (tester kjører jobbene selv). */
  startWorker: boolean;
  /** Fil med byer for omvendt geokoding (GeoNames-format eller vårt eget). Standard er det innebygde utdraget. */
  geodataFile?: string;
  /** Høyeste filstørrelse ved opplasting, i byte. */
  maxUploadBytes: number;
  /** E-post med egen SMTP (SKJOLD_EPOST_*, se docs/epost.md). null = ikke satt opp. */
  epost: EpostOppsett | null;
}

/** «a=b,c=d» → [{from:a,to:b},{from:c,to:d}] */
export function parsePathMap(s: string | undefined): PathMap[] {
  if (!s) return [];
  return s
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const i = p.indexOf('=');
      return i < 0 ? null : { from: p.slice(0, i).trim(), to: p.slice(i + 1).trim() };
    })
    .filter((x): x is PathMap => Boolean(x && x.from && x.to));
}

const trimSlash = (s: string) => s.replace(/\/+$/, '');

/** «a, b» → adresser uten / på slutten (bare http og https, uten sti). */
export function parseLokale(s: string | undefined): string[] {
  if (!s) return [];
  return [...new Set(s.split(',').map((x) => trimSlash(x.trim())).filter((x) => /^https?:\/\/[^/\s]+$/i.test(x)))];
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const uploadDir = resolve(env.UPLOAD_DIR ?? './upload');
  mkdirSync(uploadDir, { recursive: true });
  const issuer = trimSlash(env.OIDC_ISSUER || env.SKJOLD_CLOUD_URL || '');
  return {
    glimt: env.BILDER_GLIMT_URL && env.BILDER_GLIMT_NOKKEL ? {
      url: env.BILDER_GLIMT_URL, nokkel: env.BILDER_GLIMT_NOKKEL, modell: env.BILDER_GLIMT_MODELL,
    } : undefined,
    port: Number(env.PORT ?? 2283),
    host: env.HOST ?? '0.0.0.0',
    databaseUrl: env.DATABASE_URL ?? '',
    uploadDir,
    slettetDager: Math.max(0, Number(env.SLETTET_DAGER ?? 7)) || 0,
    masseGrense: Math.max(0, Number(env.MASSE_GRENSE ?? 500)) || 0,
    masseMinutter: Math.max(1, Number(env.MASSE_MINUTTER ?? 10)) || 10,
    mlUrl: lokalMl(env),
    publicUrl: env.PUBLIC_URL ? trimSlash(env.PUBLIC_URL) : undefined,
    webDir: env.WEB_DIR ? resolve(env.WEB_DIR) : undefined,
    adminEmail: env.ADMIN_EMAIL || undefined,
    adminPassword: env.ADMIN_PASSWORD || undefined,
    secret: env.SECRET || undefined,
    oidc: {
      issuer,
      clientId: env.OIDC_CLIENT_ID || undefined,
      clientSecret: env.OIDC_CLIENT_SECRET || undefined,
      autoRegister: env.OIDC_AUTO_REGISTER === 'true',
      appRedirectUri: env.OIDC_APP_REDIRECT_URI || 'skjoldbilder://auth',
    },
    cloudUrl: trimSlash(env.SKJOLD_CLOUD_URL || env.CLOUD_URL || issuer),
    cloudKey: env.SKJOLD_CLOUD_KEY?.trim() || undefined,
    reserveSted: stedFraMiljø(env),
    cloudRemote: env.SKJOLD_CLOUD_REMOTE?.trim() || undefined,
    localUrls: parseLokale(env.SKJOLD_LOCAL_URL || env.BILDER_LOKAL_URL),
    immichPathMap: parsePathMap(env.IMMICH_PATH_MAP),
    immichRoot: env.IMMICH_ROOT || '/immich',
    immichRoots: [...new Set([env.IMMICH_ROOT || '/immich', ...(env.IMMICH_ROOTS ?? '/external,/bibliotek').split(',')].map((x) => trimSlash(x.trim())).filter(Boolean))],
    gammelRoot: trimSlash(env.GAMMEL_ROOT || '/gammel'),
    immichDbUrl: env.IMMICH_DB_URL?.trim() || env.IMMICH_DATABASE_URL?.trim() || undefined,
    jobConcurrency: Math.max(1, Number(env.JOB_CONCURRENCY ?? 2)),
    startWorker: env.START_WORKER !== 'false',
    geodataFile: env.GEODATA_FILE || undefined,
    maxUploadBytes: Number(env.MAX_UPLOAD_MB ?? 20000) * 1024 * 1024,
    epost: lesEpostOppsett(env),
  };
}


function lokalMl(env:NodeJS.ProcessEnv) {
  if(/^(av|nei|0|false|off|no)$/i.test(env.BILDER_ML??'')) return '';
  const url=trimSlash(env.ML_URL??'http://bilder-ml:3003');
  if (!url) return '';
  try { lokal(url,ML_NAVN); return url; }
  catch { return ''; }
}

/** Oppsett som blir ignorert, med grunnen. Skrives i loggen ved start, så en tjeneste ikke bare er stille borte. */
export function oppsettVarsler(env: NodeJS.ProcessEnv = process.env): string[] {
  const ut: string[] = [];
  const sjekk = (navn: string, verdi: string | undefined, les: (u: string) => unknown, hjelp: string) => {
    if (!verdi) return;
    try { les(verdi); } catch { ut.push(`${navn} brukes ikke. ${hjelp}`); }
  };
  if (!/^(av|nei|0|false|off|no)$/i.test(env.BILDER_ML ?? '')) sjekk('ML_URL', env.ML_URL, (u) => lokal(u, ML_NAVN), `Adressen må være en privat IP-adresse eller et av navnene ${ML_NAVN.join(', ')}. Analysen er slått av.`);
  sjekk('BILDER_TALE_URL', env.BILDER_TALE_URL, (u) => lokal(u), 'Adressen må være en privat IP-adresse. Tale er slått av.');
  sjekk('BILDER_GLIMT_URL', env.BILDER_GLIMT_URL, glimtAdresse, 'Bruk https på en privat IP-adresse, eller http til tjenestenavnet «glimt» på et internt Docker-nett. Søket tolkes ikke av Glimt.');
  if (env.BILDER_GLIMT_URL && !env.BILDER_GLIMT_NOKKEL) ut.push('BILDER_GLIMT_NOKKEL mangler. Søket tolkes ikke av Glimt.');
  return ut;
}
