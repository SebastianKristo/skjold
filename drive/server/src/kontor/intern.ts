import { promises as dns } from 'node:dns';
import { networkInterfaces } from 'node:os';

/**
 * Den interne WOPI-adressen: hvor motoren (Skjold Kontor) når Drive uten å gå ut på nettet.
 *
 * Uten KONTOR_WOPI_URL og uten innstilling sendte Drive adressen nettleseren bruker som WOPISrc. Da må motoren nå Drive
 * på den adressen (ofte gjennom Cloudflare), og adressen må stå blant motorens WOPI-verter, ellers svarer motoren
 * «Uautorisert WOPI-vert». På Unraid og i Compose ligger Drive og Kontor på samme Docker-nett («skjold»), og Kontor
 * godtar http://skjold-drive:8484 som standard (DRIVE_INTERN). Da er det tryggest å hente filene der.
 *
 * Vi gjetter ikke: Kontor må svare internt (kontorOppsett prøver /hosting/discovery), og Drive-adressen må peke på
 * denne Drive-serveren (se internDriveAdresse under). Ellers brukes Drive-adressen som før.
 */
export const DRIVE_NAVN = 'skjold-drive';
export const KONTOR_NAVN = 'skjold-kontor';

export interface InternAvhengigheter {
  /** Alle IP-adressene et navn peker på (tom liste når navnet ikke finnes). */
  slåOpp: (navn: string) => Promise<string[]>;
  /** Maskinens egne IP-adresser. */
  egne: () => string[];
}

export const standardAvhengigheter: InternAvhengigheter = {
  slåOpp: async (navn) => {
    try {
      return (await dns.lookup(navn, { all: true })).map((a) => a.address);
    } catch {
      return [];
    }
  },
  egne: () =>
    Object.values(networkInterfaces())
      .flat()
      .filter((a): a is NonNullable<typeof a> => !!a)
      .map((a) => a.address),
};

/** Privat eller lokal adresse (10/8, 172.16/12, 192.168/16, 127/8, fc00::/7, ::1). */
export function privatAdresse(ip: string): boolean {
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(ip);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  const v6 = ip.toLowerCase();
  return v6 === '::1' || /^f[cd][0-9a-f]{2}:/.test(v6);
}

/** Er Kontor på samme nett som Drive? (Punkt 2 over.) */
export async function kontorPåNettet(internUrl: string, av: InternAvhengigheter): Promise<boolean> {
  try {
    const u = new URL(internUrl);
    const vert = u.hostname.replace(/^\[|\]$/g, '');
    if (u.protocol === 'http:' && (!vert.includes('.') && !vert.includes(':') ? true : privatAdresse(vert))) return true;
  } catch {
    /* ugyldig adresse: se under */
  }
  return (await av.slåOpp(KONTOR_NAVN)).some(privatAdresse);
}

/**
 * Den interne adressen motoren skal hente filene på, eller null (da brukes Drive-adressen nettleseren bruker).
 *  - http://skjold-drive:<port> når navnet peker på Drive selv og Kontor er på samme nett (Kontor godtar det navnet
 *    som standard, DRIVE_INTERN).
 *  - Ellers, når Kontor nås på et Docker-navn (samme nett) og Drive er koblet til Skjold Cloud: Drive sin egen
 *    nettverksadresse (http://<ip>:<port>). Den melder Drive til Skjold Cloud, og Kontor godtar Drive-adressene på
 *    samme konto derfra (kontor/sky.sh), så det virker også når Drive-containeren heter noe annet.
 */
export async function internDriveAdresse(port: number, internUrl: string, av: InternAvhengigheter = standardAvhengigheter, iSky = false): Promise<string | null> {
  if (!(await kontorPåNettet(internUrl, av))) return null;
  const egne = av.egne();
  const ip = await av.slåOpp(DRIVE_NAVN);
  if (ip.length && ip.every((a) => egne.includes(a))) return `http://${DRIVE_NAVN}:${port}`;
  let dockernavn = false;
  try {
    const h = new URL(internUrl).hostname;
    dockernavn = !h.includes('.') && !h.includes(':') && h !== 'localhost';
  } catch {
    /* ugyldig */
  }
  const lan = egne.find((a) => /^\d+\.\d+\.\d+\.\d+$/.test(a) && !a.startsWith('127.') && privatAdresse(a));
  return iSky && dockernavn && lan ? `http://${lan}:${port}` : null;
}
