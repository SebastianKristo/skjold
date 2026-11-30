import { spawn } from 'node:child_process';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/*
 * SMB-klienten: snakker med en Windows-deling, Unraid, TrueNAS eller en annen NAS.
 *
 * Valget: `smbclient` fra Samba (pakken samba-client i Docker-bildet), ikke en ren Node-pakke.
 * - Node-pakkene for SMB (f.eks. @marsaud/smb2) er lite vedlikeholdt, snakker bare SMB 2.0.2 og mangler signering og
 *   kryptering. TrueNAS og nyere Windows krever ofte det. smbclient kan SMB2 og SMB3, NTLMv2, signering og kryptering,
 *   og er det samme som Samba selv bruker.
 * - `mount -t cifs` krever en privilegert container. smbclient er et vanlig program og trenger ingen privilegier.
 *
 * Sikkerhet
 * - Programmet startes uten shell, med en fast argumentliste. Adressen er sjekket (bare vertsnavn eller IPv4, og et
 *   delingsnavn uten spesialtegn), så den kan aldri bli et flagg eller en annen protokoll.
 * - Passordet står aldri på kommandolinjen. Det skrives til en midlertidig authfil (`-A`) med 0600 i en egen mappe
 *   med 0700, og filen slettes når programmet er ferdig.
 * - Kommandoene (ls, get) sendes på stdin, én linje. Stier med anførselstegn, jokertegn eller kontrolltegn avvises
 *   før de kommer hit, så de kan ikke bryte ut av kommandoen.
 * - Programmet får et lite, rent miljø (ingen av serverens hemmeligheter) og drepes ved tidsavbrudd.
 * - Bare SMB2 og nyere: SMB1 er slått av med `client min protocol`.
 */

export interface SmbMål {
  vert: string;
  port?: number;
  deling: string;
  brukernavn: string;
  passord: string;
  domene: string;
}

export interface SmbOppføring {
  navn: string;
  type: 'file' | 'folder';
  size: number;
  /** Endringstid i ms. */
  mtime: number;
}

/** Det importen trenger av en SMB-klient. Testene bruker en falsk klient bak samme grensesnitt. */
export interface SmbKlient {
  /** Er klienten tilgjengelig (smbclient finnes)? */
  tilgjengelig(): Promise<boolean>;
  /** Innholdet i en mappe i delingen. `sti` er renset og starter med `/` (`/` er roten av delingen). */
  liste(m: SmbMål, sti: string, signal?: AbortSignal): Promise<SmbOppføring[]>;
  /** Last ned en fil til `lokal`. `framdrift` får antall byte som er hentet så langt (omtrent). */
  hent(m: SmbMål, sti: string, lokal: string, signal?: AbortSignal, framdrift?: (n: number) => void): Promise<void>;
}

/** En feil fra delingen, med en norsk melding brukeren kan forstå. */
export class SmbFeil extends Error {
  constructor(message: string, readonly kode?: string) {
    super(message);
  }
  /** Feil som gjelder hele tilkoblingen (ikke bare én fil). */
  get tilkobling() {
    return Boolean(this.kode && TILKOBLING.has(this.kode));
  }
}

const TILKOBLING = new Set([
  'NT_STATUS_LOGON_FAILURE', 'NT_STATUS_BAD_NETWORK_NAME', 'NT_STATUS_CONNECTION_REFUSED', 'NT_STATUS_HOST_UNREACHABLE',
  'NT_STATUS_NETWORK_UNREACHABLE', 'NT_STATUS_IO_TIMEOUT', 'NT_STATUS_UNSUCCESSFUL', 'NT_STATUS_CONNECTION_RESET',
  'NT_STATUS_CONNECTION_DISCONNECTED', 'NT_STATUS_ACCOUNT_DISABLED', 'NT_STATUS_ACCOUNT_LOCKED_OUT', 'NT_STATUS_PASSWORD_EXPIRED',
  'NT_STATUS_NOT_SUPPORTED', 'NT_STATUS_INVALID_NETWORK_RESPONSE', 'NT_STATUS_PORT_UNREACHABLE', 'TIDSAVBRUDD',
]);

const MELDINGER: Record<string, string> = {
  NT_STATUS_LOGON_FAILURE: 'Feil brukernavn eller passord',
  NT_STATUS_ACCOUNT_DISABLED: 'Kontoen er slått av på serveren',
  NT_STATUS_ACCOUNT_LOCKED_OUT: 'Kontoen er låst på serveren',
  NT_STATUS_PASSWORD_EXPIRED: 'Passordet er utløpt på serveren',
  NT_STATUS_BAD_NETWORK_NAME: 'Delingen finnes ikke på serveren. Sjekk navnet etter vertsnavnet.',
  NT_STATUS_ACCESS_DENIED: 'Ingen tilgang. Brukeren har ikke lov til å lese dette.',
  NT_STATUS_OBJECT_NAME_NOT_FOUND: 'Finnes ikke i delingen',
  NT_STATUS_OBJECT_PATH_NOT_FOUND: 'Mappa finnes ikke i delingen',
  NT_STATUS_NO_SUCH_FILE: 'Finnes ikke i delingen',
  NT_STATUS_NOT_A_DIRECTORY: 'Dette er en fil, ikke en mappe',
  NT_STATUS_FILE_IS_A_DIRECTORY: 'Dette er en mappe, ikke en fil',
  NT_STATUS_SHARING_VIOLATION: 'Filen er i bruk et annet sted og kan ikke leses nå',
  NT_STATUS_CONNECTION_REFUSED: 'Serveren svarer ikke på SMB (port 445). Sjekk adressen, og at fildeling er slått på.',
  NT_STATUS_HOST_UNREACHABLE: 'Fant ikke serveren på nettet',
  NT_STATUS_NETWORK_UNREACHABLE: 'Fant ikke serveren på nettet',
  NT_STATUS_PORT_UNREACHABLE: 'Serveren svarer ikke på SMB',
  NT_STATUS_IO_TIMEOUT: 'Serveren svarte ikke i tide',
  NT_STATUS_UNSUCCESSFUL: 'Fikk ikke kontakt med serveren. Sjekk vertsnavnet eller IP-adressen.',
  NT_STATUS_CONNECTION_RESET: 'Serveren brøt forbindelsen',
  NT_STATUS_CONNECTION_DISCONNECTED: 'Serveren brøt forbindelsen',
  NT_STATUS_INVALID_NETWORK_RESPONSE: 'Serveren ga et svar Drive ikke forstår',
  NT_STATUS_NOT_SUPPORTED: 'Serveren støtter ikke SMB2 eller nyere. Slå på SMB2/SMB3 på serveren (SMB1 er ikke trygt).',
  TIDSAVBRUDD: 'Serveren svarte ikke i tide',
};

export const smbMelding = (kode: string) => MELDINGER[kode] ?? `SMB-feil (${kode.replace(/^NT_STATUS_/, '').toLowerCase().replace(/_/g, ' ')})`;

const VERT = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;
const IPV4 = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
/** Tegn Windows ikke tillater i navn, pluss kontrolltegn. Jokertegn (* ?) og " ville ødelagt smbclient-kommandoen. */
const ULOVLIG = /[\u0000-\u001f\u007f"*?<>|]/;

export class AdresseFeil extends Error {}

/**
 * Leser adressen til en deling: `//192.168.1.20/deling`, `\\nas\deling`, `smb://nas.eksempel.no/deling` eller
 * `smb://nas.eksempel.no:445/deling/undermappe`. Alt annet (http:, file:, brukernavn i adressen) avvises.
 */
export function lesAdresse(s: unknown): { vert: string; port?: number; deling: string; rot: string; visning: string } {
  if (typeof s !== 'string' || !s.trim()) throw new AdresseFeil('Skriv adressen til delingen, f.eks. //192.168.1.20/deling');
  let a = s.trim().replace(/\\/g, '/');
  if (/^smb:\/\//i.test(a)) a = a.slice(6);
  else if (a.startsWith('//')) a = a.slice(2);
  else if (/^[a-z][a-z0-9+.-]*:/i.test(a)) throw new AdresseFeil('Bare SMB-adresser er lov (smb:// eller //vert/deling)');
  else throw new AdresseFeil('Adressen må starte med // eller smb://, f.eks. //192.168.1.20/deling');
  const deler = a.split('/');
  const vertport = deler.shift() ?? '';
  if (vertport.includes('@')) throw new AdresseFeil('Skriv brukernavnet i feltet for brukernavn, ikke i adressen');
  const m = vertport.match(/^([^:]+)(?::(\d{1,5}))?$/);
  if (!m) throw new AdresseFeil('Ugyldig vertsnavn eller IP-adresse');
  const vert = m[1]!.toLowerCase();
  if (!IPV4.test(vert) && (!VERT.test(vert) || /^\d+(\.\d+)*$/.test(vert))) throw new AdresseFeil('Ugyldig vertsnavn eller IP-adresse');
  const port = m[2] ? Number(m[2]) : undefined;
  if (port !== undefined && (port < 1 || port > 65535)) throw new AdresseFeil('Ugyldig port');
  const rest = deler.filter((d) => d !== '' && d !== '.');
  const deling = rest.shift();
  if (!deling) throw new AdresseFeil('Adressen mangler navnet på delingen, f.eks. //192.168.1.20/deling');
  if (deling.length > 80 || ULOVLIG.test(deling) || /[:/\\]/.test(deling) || deling === '..' || deling.startsWith('-')) throw new AdresseFeil('Ugyldig navn på delingen');
  let rot: string;
  try {
    rot = renSti(rest.join('/'));
  } catch {
    throw new AdresseFeil('Ugyldig mappe i adressen');
  }
  const visning = `//${vert}${port ? `:${port}` : ''}/${deling}${rot === '/' ? '' : rot}`;
  return { vert, port, deling, rot, visning };
}

/**
 * En sti i delingen fra nettleseren: `/` og `\` godtas som skille, tomme deler og `.` fjernes. `..`, absolutte
 * Windows-stier (`C:`), jokertegn, anførselstegn og kontrolltegn avvises. Svaret starter alltid med `/`.
 */
export function renSti(s: unknown): string {
  if (s === undefined || s === null || s === '') return '/';
  if (typeof s !== 'string' || s.length > 4096) throw new AdresseFeil('Ugyldig sti');
  const deler = s.replace(/\\/g, '/').split('/').filter((d) => d !== '' && d !== '.');
  for (const d of deler) {
    if (d === '..' || ULOVLIG.test(d) || d.length > 255 || /^[a-z]:$/i.test(d)) throw new AdresseFeil(`Ugyldig sti: ${s.slice(0, 200)}`);
  }
  return '/' + deler.join('/');
}

/** Er dette et navn vi kan bruke fra delingen (et enkelt navn, ikke en sti)? */
export const gyldigNavn = (n: string) => n !== '' && n !== '.' && n !== '..' && n.length <= 255 && !ULOVLIG.test(n) && !/[/\\]/.test(n);

const MND: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const LS = /^ {2}(.+?)\s+([A-Z]*)\s+(\d+)\s+\w{3} (\w{3}) +(\d{1,2}) (\d\d):(\d\d):(\d\d) (\d{4})$/;

/** Leser utskriften fra `ls` i smbclient (tidene er i UTC, fordi programmet kjøres med TZ=UTC). */
export function lesLs(ut: string): SmbOppføring[] {
  const liste: SmbOppføring[] = [];
  for (const linje of ut.split('\n')) {
    const m = LS.exec(linje.replace(/\r$/, ''));
    if (!m) continue;
    const navn = m[1]!;
    if (navn === '.' || navn === '..') continue;
    const mnd = MND[m[4]!];
    const mtime = mnd === undefined ? 0 : Date.UTC(Number(m[9]), mnd, Number(m[5]), Number(m[6]), Number(m[7]), Number(m[8]));
    liste.push({ navn, type: m[2]!.includes('D') ? 'folder' : 'file', size: m[2]!.includes('D') ? 0 : Number(m[3]), mtime });
  }
  return liste;
}

/** `/a/b c` → `"\a\b c"` (for smbclient). Stien er renset på forhånd. */
const smbSti = (sti: string) => `"\\${sti.split('/').filter(Boolean).join('\\')}"`;

export interface SmbclientValg {
  /** Programmet (standard `smbclient`, eller SMBCLIENT). */
  program?: string;
  /** Tidsavbrudd i sekunder for oppslag, og for nedlasting som står stille. */
  tidsavbrudd?: number;
}

/** Den ekte klienten: kaller `smbclient`. */
export class Smbclient implements SmbKlient {
  private finnes: Promise<boolean> | null = null;
  private readonly program: string;
  private readonly sek: number;

  constructor(o: SmbclientValg = {}) {
    this.program = o.program || 'smbclient';
    this.sek = Math.max(5, o.tidsavbrudd ?? 60);
  }

  tilgjengelig(): Promise<boolean> {
    this.finnes ??= new Promise((ok) => {
      try {
        const p = spawn(this.program, ['--version'], { stdio: 'ignore', env: { PATH: process.env.PATH ?? '/usr/bin:/bin' } });
        p.on('error', () => ok(false));
        p.on('close', (k) => ok(k === 0));
      } catch {
        ok(false);
      }
    });
    return this.finnes;
  }

  async liste(m: SmbMål, sti: string, signal?: AbortSignal): Promise<SmbOppføring[]> {
    const mønster = sti === '/' ? '"\\*"' : `${smbSti(sti).slice(0, -1)}\\*"`;
    const { ut } = await this.kjør(m, `ls ${mønster}`, { signal, maksMs: this.sek * 1000 * 5 });
    return lesLs(ut);
  }

  async hent(m: SmbMål, sti: string, lokal: string, signal?: AbortSignal, framdrift?: (n: number) => void): Promise<void> {
    if (ULOVLIG.test(lokal)) throw new SmbFeil('Ugyldig lokal sti');
    let sist = -1;
    let stille = Date.now();
    // Nedlastingen kan ta lang tid for store filer. Den stoppes bare når filen ikke har vokst på en stund.
    const vakt = async () => {
      const n = (await stat(lokal).catch(() => null))?.size ?? 0;
      if (n !== sist) {
        sist = n;
        stille = Date.now();
        framdrift?.(n);
      }
      return Date.now() - stille > this.sek * 1000;
    };
    await this.kjør(m, `get ${smbSti(sti)} "${lokal}"`, { signal, vakt });
    if (!(await stat(lokal).catch(() => null))) throw new SmbFeil('Filen ble ikke hentet');
  }

  /** Start smbclient med én kommando på stdin. Kaster SmbFeil med norsk melding ved feil. */
  private async kjør(m: SmbMål, kommando: string, o: { signal?: AbortSignal; maksMs?: number; vakt?: () => Promise<boolean> }): Promise<{ ut: string }> {
    if (kommando.includes('\n')) throw new SmbFeil('Ugyldig kommando');
    const mappe = await mkdtemp(join(tmpdir(), 'skjold-smb-'));
    try {
      const args = [`//${m.vert}/${m.deling}`, '-s', '/dev/null', '-t', String(this.sek),
        '--option=client min protocol=SMB2_02', '--option=client max protocol=SMB3'];
      if (m.port) args.push('-p', String(m.port));
      if (m.brukernavn) {
        const auth = join(mappe, 'auth');
        const linjer = [`username = ${m.brukernavn}`, `password = ${m.passord}`];
        if (m.domene) linjer.push(`domain = ${m.domene}`);
        await writeFile(auth, linjer.join('\n') + '\n', { mode: 0o600 });
        args.push('-A', auth);
      } else {
        // Gjest (uten passord).
        args.push('-N', '-U', 'guest');
      }
      return await new Promise((ok, feil) => {
        const p = spawn(this.program, args, {
          stdio: ['pipe', 'pipe', 'pipe'],
          cwd: mappe,
          env: { PATH: process.env.PATH ?? '/usr/bin:/bin', TZ: 'UTC', LANG: 'C.UTF-8', HOME: mappe },
        });
        let ut = '';
        const les = (b: Buffer) => {
          if (ut.length < 64 * 1024 * 1024) ut += b.toString('utf8');
        };
        p.stdout.on('data', les);
        p.stderr.on('data', les);
        let grunn: string | null = null;
        const stopp = (g: string) => {
          if (grunn) return;
          grunn = g;
          p.kill('SIGKILL');
        };
        const avbryt = () => stopp('AVBRUTT');
        if (o.signal?.aborted) avbryt();
        o.signal?.addEventListener('abort', avbryt, { once: true });
        const t = o.maksMs ? setTimeout(() => stopp('TIDSAVBRUDD'), o.maksMs) : null;
        const iv = o.vakt ? setInterval(() => void o.vakt!().then((stille) => stille && stopp('TIDSAVBRUDD')), 1000) : null;
        const rydd = () => {
          if (t) clearTimeout(t);
          if (iv) clearInterval(iv);
          o.signal?.removeEventListener('abort', avbryt);
        };
        p.on('error', (e: NodeJS.ErrnoException) => {
          rydd();
          feil(new SmbFeil(e.code === 'ENOENT' ? 'smbclient er ikke installert på serveren' : `Kunne ikke starte smbclient: ${e.message}`, 'MANGLER'));
        });
        p.on('close', (kode) => {
          rydd();
          if (grunn === 'AVBRUTT') return feil(new SmbFeil('Avbrutt', 'AVBRUTT'));
          if (grunn) return feil(new SmbFeil(smbMelding(grunn), grunn));
          const nt = ut.match(/NT_STATUS_[A-Z_]+/);
          if (nt) return feil(new SmbFeil(smbMelding(nt[0]), nt[0]));
          if (kode !== 0) return feil(new SmbFeil('Fikk ikke kontakt med delingen', 'NT_STATUS_UNSUCCESSFUL'));
          ok({ ut });
        });
        p.stdin.on('error', () => undefined);
        p.stdin.end(`${kommando}\n`);
      });
    } finally {
      await rm(mappe, { recursive: true, force: true });
    }
  }
}
