import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

export interface AppConfig {
  port: number;
  host: string;
  dataDir: string;
  /** Passordet til admin-brukeren. Brukes første gang, og hver gang det endres i .env. */
  password: string;
  /** Brukernavnet til admin (standard «admin»). */
  adminUser: string;
  /** Mappe med det ferdigbygde web-grensesnittet (valgfritt). */
  webDir?: string;
  yubalUrl?: string;
  ytmusicSearch: boolean;
  publicUrl?: string;
  /** Adressene på hjemmenettet, f.eks. http://192.168.1.20:4747 (SKJOLD_LOCAL_URL, flere med komma). Meldes til Skjold Cloud. */
  localUrls?: string[];
  /** Porten på verten når den er en annen enn porten i containeren (KLANG_HOST_PORT, som i docker-compose.yml). */
  hostPort?: number;
  /** Koblingsnøkkelen fra Skjold Cloud (`skk_…`). Med den kobler serveren seg til av seg selv. */
  cloudKey?: string;
  /** Adressen til Skjold Cloud (standard https://hjem.skjold-lab.com). */
  cloudUrl?: string;
  /** Navnet tunnelen får i Skjold Cloud («false» slår av ekstern adresse). */
  cloudRemote?: string;
  /** Skjold Oppdaterer (SKJOLD_OPPDATERER_URL, standard http://skjold-oppdaterer:8099). Tom: av. */
  oppdatererUrl?: string;
  /** SKJOLD_OPPDATERER_NOKKEL, bare hvis oppdatereren krever den (f.eks. uten felles Docker-nettverk). */
  oppdatererNokkel?: string;
  /** Navnet på vår container. Standard «meg» (oppdatereren finner oss på IP-adressen); med nøkkel: HOSTNAME. */
  oppdatererContainer?: string;
  /** Commit imaget ble bygget fra (KLANG_BUILD, satt av Dockerfile). */
  build?: string;
  /** Mappa med lydbøker (KLANG_LYDBOK_DIR): én mappe per bok, eller .m4b-filer. */
  audiobookDir?: string;
  /** Mappa med e-bøker (KLANG_EBOK_DIR): .epub, .pdf og .cbz. */
  ebookDir?: string;
  /** Audiobookshelf (valgfritt): adresse og API-token. Kan også settes i appen. */
  audiobookshelfUrl?: string;
  audiobookshelfToken?: string;
  /** Mappa podkaster lagres i på serveren (KLANG_PODKAST_DIR, f.eks. /media/podkaster). Tom: av. */
  podcastDir?: string;
  /** Mappa sanger tatt opp fra radio lagres i (KLANG_OPPTAK_DIR, f.eks. /media/musikk/Radioopptak). Tom: av. */
  opptakDir?: string;
  /** Posisjonen været hentes for («Akkurat nå» på Hjem), «60.39,5.32» (KLANG_VAER_POSISJON). Kan også settes i appen. */
  vaerPosisjon?: string;
  /** Tidssonen lytterne bor i (KLANG_TIDSSONE, standard Europe/Oslo). */
  tidssone?: string;
  /** IPv4-adressen til nettverkskortet SSDP (DLNA) skal bruke (KLANG_DLNA_GRENSESNITT, valgfritt). */
  dlnaGrensesnitt?: string;
  /** Skjold-finner (SKJOLD_FINNER_URL, valgfritt): tom = let selv (gatewayen, host.docker.internal, skjold-finner). */
  finnerUrl?: string;
  /** TCP-søk etter spillere i hjemmenettet (KLANG_NETTSOK, standard på). */
  nettsok?: boolean;
  /** Vertens IP på hjemmenettet (VERT_IP, fra stacken): hjelper nettsøket å finne riktig nett. */
  vertIp?: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const dataDir = resolve(env.KLANG_DATA_DIR ?? './data');
  mkdirSync(dataDir, { recursive: true });
  const password = env.KLANG_PASSWORD ?? '';
  return {
    port: Number(env.KLANG_PORT ?? 4747),
    host: env.KLANG_HOST ?? '0.0.0.0',
    dataDir,
    password,
    adminUser: (env.KLANG_ADMIN_USER ?? 'admin').trim() || 'admin',
    webDir: env.KLANG_WEB_DIR ? resolve(env.KLANG_WEB_DIR) : undefined,
    yubalUrl: env.YUBAL_URL?.replace(/\/+$/, '') || undefined,
    ytmusicSearch: (env.KLANG_YTMUSIC_SEARCH ?? 'true') !== 'false',
    publicUrl: env.KLANG_PUBLIC_URL?.replace(/\/+$/, '') || undefined,
    hostPort: Number(env.KLANG_HOST_PORT) > 0 && Number(env.KLANG_HOST_PORT) < 65536 ? Number(env.KLANG_HOST_PORT) : undefined,
    localUrls: (env.SKJOLD_LOCAL_URL ?? '').split(',').map((u) => u.trim().replace(/\/+$/, '')).filter((u) => /^https?:\/\//.test(u)),
    cloudKey: env.SKJOLD_CLOUD_KEY?.trim() || undefined,
    cloudUrl: env.SKJOLD_CLOUD_URL?.trim().replace(/\/+$/, '') || undefined,
    cloudRemote: env.SKJOLD_CLOUD_REMOTE?.trim() || undefined,
    oppdatererUrl: (env.SKJOLD_OPPDATERER_URL ?? 'http://skjold-oppdaterer:8099').trim().replace(/\/+$/, ''),
    oppdatererNokkel: env.SKJOLD_OPPDATERER_NOKKEL?.trim() || undefined,
    oppdatererContainer: env.SKJOLD_OPPDATERER_CONTAINER?.trim() || (env.SKJOLD_OPPDATERER_NOKKEL?.trim() && env.HOSTNAME) || 'meg',
    build: env.KLANG_BUILD?.trim() && env.KLANG_BUILD !== 'lokal' ? env.KLANG_BUILD.trim() : undefined,
    audiobookDir: env.KLANG_LYDBOK_DIR?.trim() ? resolve(env.KLANG_LYDBOK_DIR.trim()) : undefined,
    ebookDir: env.KLANG_EBOK_DIR?.trim() ? resolve(env.KLANG_EBOK_DIR.trim()) : undefined,
    audiobookshelfUrl: env.AUDIOBOOKSHELF_URL?.trim().replace(/\/+$/, '') || undefined,
    audiobookshelfToken: env.AUDIOBOOKSHELF_TOKEN?.trim() || undefined,
    podcastDir: env.KLANG_PODKAST_DIR?.trim() ? resolve(env.KLANG_PODKAST_DIR.trim()) : undefined,
    opptakDir: env.KLANG_OPPTAK_DIR?.trim() ? resolve(env.KLANG_OPPTAK_DIR.trim()) : undefined,
    vaerPosisjon: env.KLANG_VAER_POSISJON?.trim() || undefined,
    // TZ teller bare når den ikke er UTC (containere står ofte i UTC uten at noen har valgt det).
    dlnaGrensesnitt: /^\d{1,3}(\.\d{1,3}){3}$/.test(env.KLANG_DLNA_GRENSESNITT?.trim() ?? '') ? env.KLANG_DLNA_GRENSESNITT!.trim() : undefined,
    finnerUrl: /^https?:\/\//.test(env.SKJOLD_FINNER_URL?.trim() ?? '') ? env.SKJOLD_FINNER_URL!.trim().replace(/\/+$/, '') : undefined,
    nettsok: (env.KLANG_NETTSOK ?? 'true').trim() !== 'false',
    vertIp: env.VERT_IP?.trim() || undefined,
    tidssone: env.KLANG_TIDSSONE?.trim() || (env.TZ?.trim() && !/^(etc\/)?(utc|gmt)$/i.test(env.TZ.trim()) ? env.TZ.trim() : undefined),
  };
}
