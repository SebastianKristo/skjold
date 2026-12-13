// Invitasjoner til et album med e-post (gjester uten konto). Ren logikk, så den kan testes uten React Native.
// Serveren: bilder/server/src/gjest.ts. Felles regler: docs/epost.md.

export type InvitasjonStatus = 'invitert' | 'apnet' | 'utlopt';

export interface Invitasjon {
  id: string;
  email: string;
  navn: string | null;
  rolle: 'viewer' | 'contributor';
  nedlasting: boolean;
  status: InvitasjonStatus;
  sendtAntall: number;
  sistSett: string | null;
  utloper: string;
  melding: string | null;
}

/** Svaret fra serveren om e-posten: sendt, eller hvorfor ikke. */
export type EpostSvar = { sent: true; via?: string } | { sent: false; reason?: string };

export const VARIGHETER = [7, 30, 90, 365] as const;

const s = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const sn = (v: unknown) => (typeof v === 'string' && v ? v : null);

export function normInvitasjon(r: Record<string, unknown>): Invitasjon {
  const status = r.status === 'apnet' || r.status === 'utlopt' ? r.status : 'invitert';
  return {
    id: s(r.id),
    email: s(r.email),
    navn: sn(r.navn),
    rolle: r.rolle === 'contributor' ? 'contributor' : 'viewer',
    nedlasting: r.allow_download !== false,
    status,
    sendtAntall: Number(r.sendt_antall) || 0,
    sistSett: sn(r.sist_sett),
    utloper: s(r.utloper),
    melding: sn(r.melding),
  };
}

export function gyldigEpost(e: string): boolean {
  return /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/.test(e.trim());
}

/** «for 5 min siden», «i går» … kort og norsk. */
export function sidenTekst(iso: string | null, naa = Date.now()): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const min = Math.max(0, Math.round((naa - t) / 60_000));
  if (min < 1) return 'nå nettopp';
  if (min < 60) return `for ${min} min siden`;
  const t2 = Math.round(min / 60);
  if (t2 < 24) return `for ${t2} t siden`;
  const d = Math.round(t2 / 24);
  if (d === 1) return 'i går';
  return `for ${d} dager siden`;
}

/** Linja under navnet i «Delt med». */
export function statusTekst(i: Invitasjon, naa = Date.now()): string {
  const rett = i.rolle === 'contributor' ? 'Kan legge til' : 'Kan se';
  if (i.status === 'utlopt') return `${rett} · utløpt`;
  if (i.status === 'apnet') return `${rett} · åpnet${i.sistSett ? ` · sist sett ${sidenTekst(i.sistSett, naa)}` : ''}`;
  return `${rett} · invitert`;
}

/** Hva eieren får vite etter «Send invitasjon». `lenke` er sant når eieren må sende lenken selv. */
export function epostMelding(e: EpostSvar, til: string): { tekst: string; lenke: boolean } {
  if (e.sent) return { tekst: `Invitasjonen er sendt til ${til}.`, lenke: false };
  switch (e.reason) {
    case 'ikke_satt_opp':
      return { tekst: 'E-post er ikke satt opp på serveren. Kopier lenken og send den selv.', lenke: true };
    case 'rate_limited':
      return { tekst: 'Mange e-poster på kort tid. Kopier lenken og send den selv, eller prøv igjen senere.', lenke: true };
    case 'link_not_https':
      return { tekst: 'Serveren har ingen offentlig https-adresse, så e-posten ble ikke sendt. Kopier lenken.', lenke: true };
    default:
      return { tekst: 'E-posten kom ikke fram. Kopier lenken og send den selv.', lenke: true };
  }
}
