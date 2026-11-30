import type { Ctx } from '../context.js';
import { HttpError } from '../http.js';
import type { KontorOppsett } from './oppsett.js';

/**
 * WOPI-oppdagelse: motoren forteller i /hosting/discovery hvilke filtyper den kan åpne, og adressen (urlsrc) for å
 * redigere («edit») eller se («view»). Svaret lagres i en time.
 */
export interface Handlinger {
  edit?: string;
  view?: string;
}
export type Oppdagelse = Map<string, Handlinger>;

/** Filtypene Drive åpner i Skjold Kontor (også når motoren kan flere). */
export const KONTOR_TYPER = ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'doc', 'xls', 'ppt', 'rtf', 'csv'] as const;

const attr = (tag: string, navn: string) => tag.match(new RegExp(`\\s${navn}="([^"]*)"`))?.[1];
const ent = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

export function lesOppdagelse(xml: string): Oppdagelse {
  const ut: Oppdagelse = new Map();
  for (const m of xml.matchAll(/<action\b[^>]*>/g)) {
    const tag = m[0];
    const ext = attr(tag, 'ext')?.toLowerCase();
    const name = attr(tag, 'name');
    const src = attr(tag, 'urlsrc');
    if (!ext || !src || (name !== 'edit' && name !== 'view')) continue;
    const h = ut.get(ext) ?? {};
    if (!h[name]) h[name] = ent(src);
    ut.set(ext, h);
  }
  return ut;
}

/**
 * Adressen iframen skal poste til: urlsrc uten plassholdere (`<ui=UI_LLCC&>`), med WOPISrc og språk.
 * Hentes oppdagelsen fra en intern adresse (http://skjold-kontor:9980), byttes opprinnelsen ut med den offentlige.
 */
export function handlingsUrl(urlsrc: string, offentlig: string, wopiSrc: string, ekstra: Record<string, string> = {}): string {
  let u = urlsrc.replace(/<[^>]*>/g, '');
  try {
    const fra = new URL(u);
    const til = new URL(offentlig);
    if (fra.origin !== til.origin) {
      const prefiks = til.pathname.replace(/\/+$/, '');
      u = `${til.origin}${prefiks}${fra.pathname}${fra.search}`;
    }
  } catch {
    /* beholdes som den er */
  }
  const p = new URLSearchParams({ WOPISrc: wopiSrc, lang: 'nb-NO', ...ekstra });
  const sep = u.endsWith('?') || u.endsWith('&') ? '' : u.includes('?') ? '&' : '?';
  return `${u}${sep}${p.toString()}`;
}

export class OppdagelseBuffer {
  private buffer: { url: string; at: number; data: Oppdagelse } | null = null;
  constructor(private ctx: Ctx, private levetidMs = 3600_000) {}

  tøm() {
    this.buffer = null;
  }

  async hent(o: KontorOppsett): Promise<Oppdagelse> {
    if (this.buffer && this.buffer.url === o.internUrl && Date.now() - this.buffer.at < this.levetidMs) return this.buffer.data;
    let xml: string;
    try {
      const r = await this.ctx.fetch(`${o.internUrl}/hosting/discovery`, { signal: AbortSignal.timeout(8_000) });
      if (!r.ok) throw new Error(`status ${r.status}`);
      xml = await r.text();
    } catch (e) {
      this.ctx.log.warn(`Skjold Kontor: fikk ikke kontakt med ${o.internUrl}/hosting/discovery (${String(e)})`);
      throw new HttpError(503, 'Skjold Kontor svarer ikke akkurat nå. Prøv igjen om litt.');
    }
    const data = lesOppdagelse(xml);
    if (!data.size) throw new HttpError(503, 'Skjold Kontor svarte, men uten filtyper. Sjekk adressen i innstillingene.');
    this.buffer = { url: o.internUrl, at: Date.now(), data };
    return data;
  }
}
