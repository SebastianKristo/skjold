import type { Ctx } from './context.js';
import type { Varsel } from './cloudStatus.js';

/**
 * Hendelser i Bilder som blir varsler i Skjold Cloud (cloudStatus.ts sender og begrenser dem):
 * - en jobb har feilet for godt (etter alle forsøkene), gruppert per jobbtype;
 * - opplastingen fra en telefon har stoppet: telefonen lastet opp jevnlig, men ingenting på tre dager.
 */
export type Varsle = (v: Varsel) => Promise<boolean>;

const ML = new Set(['faces', 'objects', 'clip', 'face-cluster']);
const NAVN: Record<string, string> = {
  faces: 'ansiktsgjenkjenning', objects: 'gjenkjenning av ting', clip: 'smart søk', 'face-cluster': 'gruppering av ansikter',
  metadata: 'lesing av metadata', thumbnail: 'miniatyrer', video: 'videobehandling', transcode: 'omkoding av video',
  live: 'levende bilder', 'library-scan': 'skanning av bibliotek', 'auto-deling': 'automatisk deling',
};

/** En jobb har feilet for godt. */
export function jobbFeilet(varsle: Varsle, type: string, melding: string, lenke?: string) {
  const ml = ML.has(type);
  return varsle({
    nivå: 'advarsel',
    tittel: ml ? 'Maskinlæringen i Skjold Bilder feilet' : 'En jobb i Skjold Bilder feilet',
    tekst: `${NAVN[type] ?? type}: ${melding.slice(0, 200)}${ml ? ' Sjekk at ML-tjenesten kjører.' : ''}`,
    lenke,
    nokkel: `jobb:${type}`,
  });
}

/**
 * Telefoner som har stoppet å laste opp: minst 10 opplastinger siste 30 dager, men ingen siste 3 døgn
 * (og ikke over 14 døgn, da er telefonen trolig byttet ut). Varselet går til eieren av bildene.
 */
export async function sjekkStoppetOpplasting(ctx: Ctx, varsle: Varsle, lenke?: string): Promise<number> {
  const rader = await ctx.sql.query<{ owner_id: string; device_id: string; sist: string; email: string | null; skjold_sub: string | null; role: string }>(
    `SELECT a.owner_id, a.device_id, max(a.created_at)::text AS sist, u.email, u.skjold_sub, u.role
       FROM assets a JOIN users u ON u.id = a.owner_id
      WHERE a.source = 'upload' AND a.device_id IS NOT NULL AND a.created_at > now() - interval '30 days' AND NOT u.is_disabled
      GROUP BY a.owner_id, a.device_id, u.email, u.skjold_sub, u.role
     HAVING count(*) >= 10 AND max(a.created_at) < now() - interval '3 days' AND max(a.created_at) > now() - interval '14 days'`,
  );
  let n = 0;
  for (const r of rader) {
    const til = r.skjold_sub && r.email ? [r.email] : r.role === 'admin' ? 'konto' : null;
    if (!til) continue;
    const dager = Math.max(3, Math.floor((Date.now() - Date.parse(r.sist)) / 86400_000));
    const ok = await varsle({
      nivå: 'advarsel',
      til,
      tittel: 'Opplastingen fra telefonen har stoppet',
      tekst: `Skjold Bilder har ikke fått nye bilder fra telefonen på ${dager} dager. Åpne appen og sjekk sikkerhetskopieringen.`,
      lenke,
      nokkel: `opplasting:${r.owner_id}:${r.device_id}`,
      pauseMs: 3 * 86400_000,
    });
    if (ok) n++;
  }
  return n;
}

/** Ingen filnavn, stier eller opplysninger om brukere sendes til Cloud. */
export async function sjekkKopier(ctx: Ctx, varsle: Varsle, sist: number | null, naa = Date.now()) {
  const [rad] = await ctx.sql.query<{ antall: number }>(
    'SELECT count(*)::int AS antall FROM assets WHERE is_offline AND NOT is_trashed',
  );
  if (rad.antall) await varsle({
    til: 'konto', nivå: 'advarsel', nokkel: 'originaler-utilgjengelige', pauseMs: 86400_000,
    tittel: 'Skjold Bilder finner ikke alle originalene',
    tekst: `Antall utilgjengelige filer er ${rad.antall}. Sjekk monterte mapper og søk etter filene igjen i Administrasjon.`,
  });
  if (sist !== null && (!Number.isFinite(sist) || sist > naa || naa - sist > 36 * 3600_000)) await varsle({
    til: 'konto', nivå: 'advarsel', nokkel: 'databasekopi-gammel', pauseMs: 86400_000,
    tittel: 'Skjold Bilder mangler en fersk databasekopi',
    tekst: 'Ingen bekreftet databasekopi de siste 36 timene. Sjekk ledig plass og loggen for databasekopiering.',
  });
}
