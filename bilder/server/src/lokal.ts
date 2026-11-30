import { createHash } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import type { FastifyRequest } from 'fastify';
import { getSetting, setSetting, type Ctx } from './context.js';

export { parseLokale } from './config.js';

// Adressene på hjemmenettet, som appene bruker når telefonen er på samme nett som serveren.
//
// Kildene, i denne rekkefølgen:
//  1. SKJOLD_LOCAL_URL (én eller flere, med komma), f.eks. http://192.168.1.20:2283. Valgfri.
//  2. Adresser forespørslene faktisk har kommet inn på: når noen åpner http://192.168.x.x:2283 eller
//     http://navn.local:2283, huskes den (de siste fem, i databasen). I Docker er dette den eneste måten å finne
//     vertens adresse på uten at eieren skriver den inn.
//  3. Maskinens egen IPv4-adresse, bare når ingen av de andre finnes (i Docker er det containerens adresse,
//     som telefonen ikke når, men appen sjekker uansett at det er samme server før den bruker en adresse).
// Den samme lista meldes til Skjold Cloud (urls.local i cloud.ts).

const KEY = 'lokale_adresser';
const MAKS = 5;
/** Hvor ofte en kjent adresse skrives på nytt (for å oppdatere «sist sett»). */
const SKRIV_IGJEN_MS = 6 * 3600_000;

export interface SettAdresse {
  url: string;
  sist: string;
}

/** Er dette en adresse på hjemmenettet? Private IPv4-adresser og *.local, med eller uten port. */
export function privatVert(host: string): boolean {
  const h = host.trim().toLowerCase().replace(/:\d+$/, '');
  if (!h) return false;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.local$/.test(h)) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if ([m[1], m[2], m[3], m[4]].some((x) => Number(x) > 255)) return false;
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** Adressen en forespørsel kom inn på, hvis den er på hjemmenettet. Ikke via proxy (da er Host proxyens). */
export function adresseFraForesporsel(req: Pick<FastifyRequest, 'headers' | 'protocol'>): string | null {
  if (req.headers['x-forwarded-host'] || req.headers['cf-connecting-ip'] || req.headers['cf-ray']) return null;
  const host = String(req.headers.host ?? '').trim().toLowerCase();
  if (!host || !/^[a-z0-9.-]+(:\d{1,5})?$/.test(host) || !privatVert(host)) return null;
  return `${req.protocol === 'https' ? 'https' : 'http'}://${host}`;
}

/** Ny liste med `url` først (de siste MAKS). */
export function husk(liste: SettAdresse[], url: string, naa: Date): SettAdresse[] {
  return [{ url, sist: naa.toISOString() }, ...liste.filter((x) => x.url !== url)].slice(0, MAKS);
}

function maskinAdresser(port: number): string[] {
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) return [`http://${a.address}:${port}`];
  }
  return [];
}

export class LokaleAdresser {
  private sett: SettAdresse[] = [];
  private skrevet = new Map<string, number>();
  private lastet: Promise<void> | null = null;
  constructor(private ctx: Ctx, private maskin: () => string[] = () => maskinAdresser(ctx.config.port)) {}

  async last() {
    this.lastet ??= getSetting<SettAdresse[]>(this.ctx.sql, KEY)
      .then((v) => { this.sett = Array.isArray(v) ? v.filter((x) => x && typeof x.url === 'string') : []; })
      .catch(() => undefined);
    return this.lastet;
  }

  /** Husk adressen forespørselen kom inn på (hvis den er lokal). Billig når den er kjent fra før. */
  async merk(req: Pick<FastifyRequest, 'headers' | 'protocol'>) {
    const url = adresseFraForesporsel(req);
    if (!url) return;
    await this.last();
    const naa = Date.now();
    const forste = this.sett[0]?.url === url;
    if (forste && naa - (this.skrevet.get(url) ?? 0) < SKRIV_IGJEN_MS) return;
    this.skrevet.set(url, naa);
    this.sett = husk(this.sett, url, new Date(naa));
    await setSetting(this.ctx.sql, KEY, this.sett).catch(() => undefined);
  }

  /** Alle kandidatene, de beste først. */
  liste(): string[] {
    const ut = [...new Set([...this.ctx.config.localUrls, ...this.sett.map((x) => x.url)])];
    return ut.length ? ut : this.maskin();
  }
}

/** Et offentlig ID for serveren, så appen kan sjekke at den lokale adressen er samme server. Avledet, ikke hemmelig. */
export const serverId = (instanceId: string) => createHash('sha256').update(`skjold-bilder-server:${instanceId}`).digest('hex').slice(0, 24);
