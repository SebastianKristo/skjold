/**
 * E-post og gjesteinvitasjoner, felles for Skjold-tjenestene (se docs/epost.md).
 * Samme fil ligger i drive/server/src/epost og bilder/server/src/epost. Endrer du den ene, endre den andre.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { lesSmtpUrl, sendSmtp, adresse, type Brev, type SmtpOppsett, type SmtpValg } from './smtp.js';

export { invitasjonMal, rettighetTekst, type Rettighet } from './mal.js';
export { lesSmtpUrl, lagMelding, sendSmtp, type SmtpOppsett } from './smtp.js';

// ---------- oppsettet ----------

export interface EpostOppsett {
  smtp: SmtpOppsett;
  fra: string;
  svarTil?: string;
}

/** `SKJOLD_EPOST_SMTP_URL`, `SKJOLD_EPOST_FRA` og `SKJOLD_EPOST_SVAR_TIL`. Uten gyldig oppsett: null. */
export function lesEpostOppsett(env: Record<string, string | undefined> = process.env): EpostOppsett | null {
  const smtp = lesSmtpUrl(env.SKJOLD_EPOST_SMTP_URL);
  if (!smtp) return null;
  const fraEnv = env.SKJOLD_EPOST_FRA?.trim();
  const fra = fraEnv || (smtp.bruker && /@/.test(smtp.bruker) ? `Skjold <${smtp.bruker}>` : '');
  if (!fra || /[\r\n]/.test(fra) || !/^[^\s@<>]+@[^\s@<>]+$/.test(adresse(fra))) return null;
  const svarTil = env.SKJOLD_EPOST_SVAR_TIL?.trim() || undefined;
  return { smtp, fra, svarTil: svarTil && !/[\r\n]/.test(svarTil) ? svarTil : undefined };
}

export type EpostResultat = { sent: true; via: 'smtp' | 'skjold-post' } | { sent: false; reason: string };

/** Sender med SMTP. Feil logges, men detaljene går ikke til klienten (`smtp_feil`). */
export async function sendMedSmtp(
  o: EpostOppsett,
  brev: Omit<Brev, 'fra' | 'svarTil'> & { fraNavn?: string },
  logg: (m: string) => void,
  valg?: SmtpValg,
): Promise<EpostResultat> {
  // «Kari via Skjold <ikke-svar@…>»: mottakeren ser hvem som delte, men adressen er alltid tjenestens.
  const fraNavn = brev.fraNavn?.replace(/[\r\n<>"]/g, '').trim();
  const navn = o.fra.includes('<') ? o.fra.slice(0, o.fra.lastIndexOf('<')).trim().replace(/^"|"$/g, '') : 'Skjold';
  const fra = fraNavn ? `${fraNavn} via ${navn || 'Skjold'} <${adresse(o.fra)}>` : o.fra;
  try {
    await sendSmtp(o.smtp, { fra, svarTil: o.svarTil, til: brev.til, emne: brev.emne, tekst: brev.tekst, html: brev.html }, valg);
    return { sent: true, via: 'smtp' };
  } catch (e) {
    logg(`E-post: sendingen feilet (${(e as Error).message})`);
    return { sent: false, reason: 'smtp_feil' };
  }
}

// ---------- nøkkelen i lenken ----------

export interface InvitasjonsNokkel {
  v: 1;
  /** Tjenesten («drive», «bilder» …). */
  s: string;
  /** Invitasjonen. */
  i: string;
  /** Ressursen (fil, mappe, album). */
  r: string;
  /** sha256(e-post), de første 16 tegnene. */
  e: string;
  /** Utløp i sekunder. */
  x: number;
}

export const epostAvtrykk = (epost: string) => createHash('sha256').update(epost.trim().toLowerCase()).digest('hex').slice(0, 16);
const hmacNokkel = (hemmelighet: string) => createHmac('sha256', hemmelighet).update('skjold-invitasjon').digest();
const sign = (hemmelighet: string, data: string) => createHmac('sha256', hmacNokkel(hemmelighet)).update(data).digest('base64url');

export function lagNokkel(hemmelighet: string, d: { tjeneste: string; id: string; ressurs: string; epost: string; utloper: number }): string {
  const json: InvitasjonsNokkel = { v: 1, s: d.tjeneste, i: d.id, r: d.ressurs, e: epostAvtrykk(d.epost), x: Math.floor(d.utloper / 1000) };
  const data = Buffer.from(JSON.stringify(json)).toString('base64url');
  return `${data}.${sign(hemmelighet, data)}`;
}

/** Sjekker signaturen, formen, tjenesten og utløpet. Ellers null. Resten (finnes, ikke trukket tilbake) sjekker tjenesten. */
export function lesNokkel(hemmelighet: string, nokkel: unknown, tjeneste: string, naa = Date.now()): InvitasjonsNokkel | null {
  if (typeof nokkel !== 'string' || nokkel.length > 1000) return null;
  const [data, sig, ...rest] = nokkel.split('.');
  if (!data || !sig || rest.length) return null;
  const venter = Buffer.from(sign(hemmelighet, data));
  const fikk = Buffer.from(sig);
  if (venter.length !== fikk.length || !timingSafeEqual(venter, fikk)) return null;
  let j: InvitasjonsNokkel;
  try {
    j = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (j?.v !== 1 || j.s !== tjeneste || typeof j.i !== 'string' || typeof j.r !== 'string' || typeof j.e !== 'string' || typeof j.x !== 'number') return null;
  if (j.x * 1000 <= naa) return null;
  return j;
}

// ---------- små hjelpere ----------

/** Utløpet i dager: 1–365, standard 30. */
export function gyldigeDager(v: unknown, standard = 30): number {
  const n = Math.round(Number(v));
  if (v === undefined || v === null || v === '' || !Number.isFinite(n)) return standard;
  return Math.min(365, Math.max(1, n));
}

/** Gjestens navn: 1–60 tegn, uten kontrolltegn og vinkelparenteser. Tomt = ugyldig. */
export function rensNavn(v: unknown): string {
  return String(v ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

/** IP-en i loggen: siste del bort (`192.168.1.x`, `2001:db8:1:2::x`). */
export function maskerIp(ip: string | undefined): string {
  if (!ip) return '';
  const v4 = ip.replace(/^::ffff:/, '');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(v4)) return v4.replace(/\.\d+$/, '.x');
  return ip.split(':').slice(0, 4).join(':') + '::x';
}

/** Enkel teller per nøkkel i et tidsvindu (grenser mot misbruk). Bare i minnet. */
export class Teller {
  private m = new Map<string, number[]>();
  constructor(private maks: number, private vinduMs: number) {}
  /** Er det plass? Teller med når `tell` er sann. */
  ok(nokkel: string, tell = true, naa = Date.now()): boolean {
    const liste = (this.m.get(nokkel) ?? []).filter((t) => t > naa - this.vinduMs);
    const plass = liste.length < this.maks;
    if (plass && tell) liste.push(naa);
    if (liste.length) this.m.set(nokkel, liste);
    else this.m.delete(nokkel);
    if (this.m.size > 10_000) this.m.delete(this.m.keys().next().value!);
    return plass;
  }
}
