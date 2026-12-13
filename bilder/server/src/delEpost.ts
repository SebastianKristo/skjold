import type { App } from './app.js';
import { getSetting } from './context.js';
import type { CloudSetting } from './cloud.js';
import { Teller, invitasjonMal, rettighetTekst, sendMedSmtp, type EpostResultat, type Rettighet } from './epost/index.js';

/**
 * Sender en delt adresse på e-post: med egen SMTP (`SKJOLD_EPOST_*`) eller med Skjold Post gjennom Skjold Cloud.
 * Brukes av gjesteinvitasjonene (gjest.ts) og «Del med en person» (routes/delMedPerson.ts). Se docs/epost.md.
 */

export type EpostOppsettNavn = 'smtp' | 'skjold-post' | null;

/** Hvordan serveren sender e-post nå, eller null når den ikke kan. */
export async function epostOppsett(app: App): Promise<EpostOppsettNavn> {
  if (app.ctx.config.epost) return 'smtp';
  const c = await getSetting<CloudSetting>(app.ctx.sql, 'cloud');
  return c?.server_id && c.server_secret ? 'skjold-post' : null;
}

export interface DelBrev {
  avsender: { id: string; name: string };
  til: string;
  /** Navnet på det som er delt (albumet, «3 bilder» …). */
  tittel: string;
  /** «et album», «et bilde», «3 bilder». */
  hva: string;
  rettighet: Rettighet;
  rettighetTekst?: string;
  nedlasting: boolean;
  melding?: string;
  url: string;
  utloper: number | null;
  /** Kort tillegg etter rettigheten, f.eks. at lenken har passord. Med Skjold Post kommer det etter meldingen. */
  tillegg?: string;
  /** Bytter ut setningen om at mottakeren skal skrive navnet sitt (den gjelder bare gjesteinvitasjonene). */
  bunntekst?: string;
}

const GJEST_SETNING = 'Du trenger ingen konto. Skriv inn navnet ditt når du åpner lenken.';

/** Lager en sender med egne grenser (30 i timen per avsender, 5 i timen per mottaker). */
export function lagDelSender(app: App) {
  const { ctx } = app;
  const sendPerBruker = new Teller(30, 3600_000);
  const sendPerMottaker = new Teller(5, 3600_000);

  return async function send(b: DelBrev): Promise<EpostResultat> {
    if (!/^https:\/\//.test(b.url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(b.url)) return { sent: false, reason: 'link_not_https' };
    const o = ctx.config.epost;
    const cloud = o ? null : await getSetting<CloudSetting>(ctx.sql, 'cloud');
    const koblet = Boolean(cloud?.server_id && cloud.server_secret);
    if (!o && !koblet) return { sent: false, reason: 'ikke_satt_opp' };
    if (!sendPerBruker.ok(b.avsender.id, false) || !sendPerMottaker.ok(b.til, false)) return { sent: false, reason: 'rate_limited' };
    sendPerBruker.ok(b.avsender.id);
    sendPerMottaker.ok(b.til);
    if (o) {
      const mal = invitasjonMal({
        tjeneste: 'Skjold Bilder',
        avsender: b.avsender.name,
        tittel: b.tittel,
        hva: b.hva,
        rettighet: b.rettighet,
        rettighetTekst: b.tillegg ? `${b.rettighetTekst ?? rettighetTekst(b.rettighet, b.nedlasting)} ${b.tillegg}` : b.rettighetTekst,
        nedlasting: b.nedlasting,
        melding: b.melding,
        url: b.url,
        utloper: b.utloper,
      });
      // Malen er felles med Drive. Setningen om navnet gjelder bare gjestene, så den byttes ut her ved behov.
      const bytt = (s: string) => (b.bunntekst === undefined ? s : s.split(GJEST_SETNING).join(b.bunntekst));
      return sendMedSmtp(o, { til: b.til, emne: mal.emne, tekst: bytt(mal.tekst), html: bytt(mal.html), fraNavn: b.avsender.name }, (m) => ctx.log.warn(m));
    }
    // Skjold Post (Skjold Cloud) bygger e-posten selv.
    try {
      const r = await ctx.fetch(`${cloud!.url}/api/cloud/epost/del`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Basic ${Buffer.from(`${cloud!.server_id}:${cloud!.server_secret}`).toString('base64')}` },
        body: JSON.stringify({ til: b.til, fra_navn: b.avsender.name, tittel: b.tittel, lenke: b.url, melding: [b.melding, b.tillegg].filter(Boolean).join('\n\n') || undefined, utloper: b.utloper }),
        signal: AbortSignal.timeout(30_000),
      });
      const j = (await r.json().catch(() => ({}))) as { sendt?: boolean; grunn?: string; error?: string };
      return r.ok && j.sendt
        ? { sent: true, via: 'skjold-post' }
        : { sent: false, reason: j.grunn ?? (r.status === 429 ? 'rate_limited' : r.status === 401 ? 'not_paired' : r.status === 400 ? 'link_not_allowed' : j.error ?? `http_${r.status}`) };
    } catch (e) {
      ctx.log.warn(`Skjold Post: fikk ikke kontakt med Skjold Cloud (${(e as Error).message})`);
      return { sent: false, reason: 'unreachable' };
    }
  };
}
