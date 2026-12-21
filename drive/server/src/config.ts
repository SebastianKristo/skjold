import { lesEpostOppsett, type EpostOppsett } from './epost/index.js';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { stedFraMiljø } from './reserve.js';
import { kontorFraMiljø, type KontorMiljø } from './kontor/oppsett.js';
import { adresseliste } from './snarvei.js';

export interface AppConfig {
  port: number;
  host: string;
  /** Her ligger drive.db og cache/ (miniatyrer). Standard /data. */
  dataDir: string;
  /** Her ligger brukernes filer, én mappe per bruker. Standard /filer. */
  filesDir: string;
  skybackupDir?: string;
  skybackupMål: string[];
  /** Mappen med den bygde web-appen (drive/web/dist). */
  webDir?: string;
  /** Den offentlige adressen, f.eks. https://drive.eksempel.no. Brukes i delte lenker. */
  publicUrl?: string;
  adminUsername?: string;
  adminEmail?: string;
  adminPassword?: string;
  oidc: {
    issuer: string;
    clientId?: string;
    clientSecret?: string;
    /** Lag nye brukere automatisk første gang de logger inn med Skjold. */
    autoRegister: boolean;
    /** Redirect-URI-ene appene bruker (registreres hos Skjold Cloud ved kobling). */
    appRedirectUris: string[];
  };
  /** Skjold Cloud (SKJOLD_CLOUD_URL). Standard er OIDC-utstederen, altså https://hjem.skjold-lab.com. */
  cloudUrl: string;
  /** Koblingsnøkkelen fra Skjold Cloud (SKJOLD_CLOUD_KEY). Med den kobler serveren seg til selv. */
  cloudKey?: string;
  /** Reserve på hytta: stedet tjenesten kjører på (SKJOLD_RESERVE_STED). «hytta» = reserve-modus: ingen ny kobling til
   *  Skjold Cloud og ingen nye adresser meldes, fordi kopien har samme server og tunnel som hjemme. */
  reserveSted?: 'hjem' | 'hytta';
  /** SKJOLD_CLOUD_REMOTE: navnet tunnelen skal få (standard «drive»), eller «false» for ingen Skjold-adresse. */
  cloudRemote: string;
  /** Adressen på hjemmenettet, f.eks. http://192.168.1.20:8484 (SKJOLD_LOCAL_URL). Standard: maskinens IP-adresse. */
  localUrl?: string;
  /** Antall eldre versjoner som tas vare på per fil, og hvor mange dager. */
  versionsKeep: number;
  versionsDays: number;
  /** Dager i papirkurven før filene slettes for godt. */
  trashDays: number;
  /** Dager det som er slettet for godt fra papirkurven, ligger i sikkerhetsbufferen (SLETTET_DAGER, 0 = av). Se slettevern.ts. */
  slettetDager: number;
  /** Massevakt: så mange slettede eller overskrevne filer (MASSE_GRENSE, 0 = av) innen MASSE_MINUTTER gir et varsel. */
  masseGrense: number;
  masseMinutter: number;
  /** Låste mapper (laast/): minutter uten aktivitet før en opplåst mappe låses igjen (LAAST_MINUTTER, standard 15). */
  laastMinutter: number;
  /** Låste mapper: scrypt-kostnaden N for passordet (LAAST_KDF_N, standard 131072 = 2^17, minst 16384). */
  laastKdfN: number;
  /**
   * Opplasting via delelenke når eieren ikke har lagringsgrense: høyst så mange byte i alt per lenke
   * (LENKE_OPPLASTING_GB, standard 10, 0 = ingen grense).
   */
  lenkeMaksByte: number;
  /** Så mye ledig plass (MIN_LEDIG_GB, standard 2) skal alltid være igjen på disken etter en opplasting via delelenke. */
  minLedigByte: number;
  /** Se etter endringer gjort utenfra (fs.watch). Full skanning skjer uansett hver time. */
  watch: boolean;
  /** Minutter mellom hver fulle skanning. 0 slår den av. */
  scanMinutes: number;
  /** Bit-størrelsen for store opplastinger. */
  chunkSize: number;
  /** Lengste tid /api/changes/wait venter (ms). */
  longPollMs: number;
  /** Kjør bakgrunnsjobber (skanning, tømming). Testene slår dem av. */
  background: boolean;
  /** Skjold Kontor (redigering av dokumenter): KONTOR_URL m.fl. Se kontor/oppsett.ts. */
  kontor?: KontorMiljø;
  /** Adressene til Skjold Skriv og Skjold Notat (SKJOLD_SKRIV_URL, SKJOLD_NOTAT_URL; flere skilles med komma).
   *  Brukes for snarveier og «Ny». Innstillingen i Administrasjon går foran. */
  appAdresser: { skriv: string[]; notat: string[] };
  /** Eksterne disker med Skjold Drive Lager (EKSTERNE_DISKER, standard på). */
  disker: boolean;
  /** Lengste tid Lager venter på oppgaver i én spørring (ms, LAGER_POLL_MS). Under 100 s, så Cloudflare ikke bryter den. */
  lagerPollMs: number;
  /** Største bit Drive leser fra Lager i én forespørsel (byte, LAGER_BIT). Under grensen til Cloudflare (100 MB). */
  lagerBit: number;
  /** Import fra nettverksdeling (SMB). Se smb/klient.ts. */
  smb: {
    /** Hvem kan bruke den (SMB_IMPORT): 'alle' innloggede (standard), 'admin' eller 'av'. Administrasjon kan endre det. */
    tilgang: 'alle' | 'admin' | 'av';
    /** Programmet (SMBCLIENT, standard smbclient). */
    program: string;
    /** Tidsavbrudd i sekunder (SMB_TIDSAVBRUDD, standard 60). */
    tidsavbrudd: number;
    /** Grenser per jobb: antall filer (SMB_MAKS_FILER) og total størrelse i GB (SMB_MAKS_GB). */
    maksFiler: number;
    maksByte: number;
    /** Egen nøkkel for lagrede passord (SMB_NOKKEL). Uten den brukes serverens hemmelighet i databasen. */
    nøkkel?: string;
  };
  /** Skanne-innboksen (skann/index.ts). */
  skann: {
    /** Programmet for tekstgjenkjenning (SKANN_TESSERACT, standard tesseract). Finnes det ikke, lagres PDF-en uten tekst. */
    tesseract: string;
    /** Språkene Tesseract leser (SKANN_OCR_SPRAK, standard nor+eng). */
    språk: string;
    /** Høyst antall sider per skanning (SKANN_MAKS_SIDER, standard 30). */
    maksSider: number;
    /** Største bilde per side i byte (SKANN_MAKS_MB, standard 25). */
    maksByte: number;
  };
  /** E-post med egen SMTP (SKJOLD_EPOST_*, se docs/epost.md). null = ikke satt opp. */
  epost: EpostOppsett | null;
}

const trimSlash = (s: string) => s.replace(/\/+$/, '');

/**
 * App-adressene for «Logg inn med Skjold» (OIDC med PKCE): Skjold Drive, den samlede Skjold Kontor og de tre
 * Kontor-appene Skjold Dokument, Regneark og Presentasjon, på mobil (`skjold<app>://auth`) og Mac/Windows
 * (`skjold<app>-desktop://auth`). `OIDC_APP_REDIRECT_URIS` overstyrer lista.
 */
export const APP_REDIRECT_URIS = ['drive', 'kontor', 'dokument', 'regneark', 'presentasjon'].flatMap((a) => [`skjold${a}://auth`, `skjold${a}-desktop://auth`]);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const dataDir = resolve(env.DATA_DIR ?? '/data');
  const filesDir = resolve(env.FILES_DIR ?? '/filer');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(filesDir, { recursive: true });
  const issuer = trimSlash(env.OIDC_ISSUER || 'https://hjem.skjold-lab.com');
  return {
    port: Number(env.PORT ?? 8484),
    host: env.HOST ?? '0.0.0.0',
    dataDir,
    filesDir,
    skybackupDir: env.SKYBACKUP_DIR ? resolve(env.SKYBACKUP_DIR) : undefined,
    skybackupMål: (env.SKYBACKUP_MAAL ?? '').split(',').map(v => v.trim()),
    webDir: env.WEB_DIR ? resolve(env.WEB_DIR) : undefined,
    publicUrl: env.PUBLIC_URL ? trimSlash(env.PUBLIC_URL) : undefined,
    adminUsername: env.ADMIN_USERNAME || undefined,
    adminEmail: env.ADMIN_EMAIL || undefined,
    adminPassword: env.ADMIN_PASSWORD || undefined,
    oidc: {
      issuer,
      clientId: env.OIDC_CLIENT_ID || undefined,
      clientSecret: env.OIDC_CLIENT_SECRET || undefined,
      autoRegister: env.OIDC_AUTO_REGISTER === 'true',
      appRedirectUris: env.OIDC_APP_REDIRECT_URIS ? env.OIDC_APP_REDIRECT_URIS.split(',').map((s) => s.trim()).filter(Boolean) : APP_REDIRECT_URIS,
    },
    cloudUrl: trimSlash(env.SKJOLD_CLOUD_URL || issuer),
    cloudKey: env.SKJOLD_CLOUD_KEY?.trim() || undefined,
    reserveSted: stedFraMiljø(env),
    cloudRemote: env.SKJOLD_CLOUD_REMOTE?.trim() || 'drive',
    localUrl: env.SKJOLD_LOCAL_URL ? trimSlash(env.SKJOLD_LOCAL_URL.trim()) : undefined,
    versionsKeep: Math.max(0, Number(env.VERSIONS_KEEP ?? 30)),
    versionsDays: Math.max(1, Number(env.VERSIONS_DAYS ?? 90)),
    trashDays: Math.max(1, Number(env.TRASH_DAYS ?? 30)),
    slettetDager: Math.max(0, Number(env.SLETTET_DAGER ?? 7)) || 0,
    masseGrense: Math.max(0, Number(env.MASSE_GRENSE ?? 500)) || 0,
    masseMinutter: Math.max(1, Number(env.MASSE_MINUTTER ?? 10)) || 10,
    laastMinutter: Math.max(1, Number(env.LAAST_MINUTTER ?? 15)) || 15,
    laastKdfN: kdfN(env.LAAST_KDF_N),
    lenkeMaksByte: Math.round((Math.max(0, Number(env.LENKE_OPPLASTING_GB ?? 10)) || 0) * 1e9),
    minLedigByte: Math.round((Math.max(0, Number(env.MIN_LEDIG_GB ?? 2)) || 0) * 1e9),
    watch: env.WATCH !== 'false',
    scanMinutes: Math.max(0, Number(env.SCAN_MINUTES ?? 60)),
    chunkSize: Math.max(1024, Number(env.CHUNK_SIZE ?? 8 * 1024 * 1024)),
    longPollMs: Math.max(100, Number(env.LONG_POLL_MS ?? 55_000)),
    background: env.BACKGROUND !== 'false',
    kontor: kontorFraMiljø(env),
    appAdresser: { skriv: adresseliste(env.SKJOLD_SKRIV_URL), notat: adresseliste(env.SKJOLD_NOTAT_URL) },
    disker: env.EKSTERNE_DISKER !== 'false',
    lagerPollMs: Math.min(90_000, Math.max(100, Number(env.LAGER_POLL_MS ?? 25_000))),
    lagerBit: Math.min(64 * 1024 * 1024, Math.max(1024, Number(env.LAGER_BIT ?? 16 * 1024 * 1024))),
    smb: {
      tilgang: env.SMB_IMPORT === 'admin' || env.SMB_IMPORT === 'av' ? env.SMB_IMPORT : 'alle',
      program: env.SMBCLIENT?.trim() || 'smbclient',
      tidsavbrudd: Math.min(600, Math.max(5, Number(env.SMB_TIDSAVBRUDD ?? 60) || 60)),
      maksFiler: Math.max(1, Number(env.SMB_MAKS_FILER ?? 100_000) || 100_000),
      maksByte: Math.max(1, Number(env.SMB_MAKS_GB ?? 1000) || 1000) * 1e9,
      nøkkel: env.SMB_NOKKEL?.trim() || undefined,
    },
    skann: {
      tesseract: env.SKANN_TESSERACT?.trim() || 'tesseract',
      språk: /^[a-z_]{3,}(\+[a-z_]{3,})*$/i.test(env.SKANN_OCR_SPRAK?.trim() ?? '') ? env.SKANN_OCR_SPRAK!.trim() : 'nor+eng',
      maksSider: Math.min(200, Math.max(1, Number(env.SKANN_MAKS_SIDER ?? 30) || 30)),
      maksByte: Math.max(1, Number(env.SKANN_MAKS_MB ?? 25) || 25) * 1024 * 1024,
    },
    epost: lesEpostOppsett(env),
  };
}

/** scrypt-kostnaden for låste mapper: en toerpotens mellom 2^14 og 2^20. */
function kdfN(v: string | undefined): number {
  const n = Math.floor(Number(v ?? 131072));
  if (!Number.isFinite(n) || n < 16384) return 131072;
  const p = 2 ** Math.round(Math.log2(n));
  return Math.min(p, 1 << 20);
}
