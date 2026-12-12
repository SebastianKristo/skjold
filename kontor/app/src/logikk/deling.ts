// «Del» i Kontor-appene: del et dokument med en e-postadresse. Mottakeren trenger ingen konto: hun får en invitasjon,
// skriver navnet sitt og ser, kommenterer eller redigerer dokumentet i Skjold Kontor. Har mottakeren konto på
// serveren, deles det med kontoen i stedet. Serveren er Skjold Drive (drive/server/src/gjest.ts); reglene i docs/epost.md.

export type Rettighet = 'viewer' | 'commenter' | 'editor';

export const RETTIGHETER: { id: Rettighet; tittel: string; under: string }[] = [
  { id: 'viewer', tittel: 'Kan se', under: 'Leser og laster ned' },
  { id: 'commenter', tittel: 'Kan kommentere', under: 'Leser og skriver kommentarer' },
  { id: 'editor', tittel: 'Kan redigere', under: 'Endrer dokumentet i Skjold Kontor' },
];

export const VARIGHETER = [7, 30, 90, 365] as const;

export const varighetTekst = (d: number) => (d === 365 ? '1 år' : `${d} dager`);

export function gyldigEpost(e: string): boolean {
  return /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/.test(e.trim());
}

/** «nå nettopp», «for 5 min siden», «i går» … fra millisekunder. */
export function sidenTekst(ms: number | null | undefined, naa = Date.now()): string {
  if (!ms) return '';
  const min = Math.max(0, Math.round((naa - ms) / 60_000));
  if (min < 1) return 'nå nettopp';
  if (min < 60) return `for ${min} min siden`;
  const t = Math.round(min / 60);
  if (t < 24) return `for ${t} t siden`;
  const d = Math.round(t / 24);
  return d === 1 ? 'i går' : `for ${d} dager siden`;
}

export interface GjestLinje {
  rolle: Rettighet;
  status: 'invitert' | 'apnet' | 'utlopt';
  sist_sett: number | null;
}

/** Linja under navnet i «Delt med». */
export function statusTekst(i: GjestLinje, naa = Date.now()): string {
  const rett = RETTIGHETER.find((r) => r.id === i.rolle)?.tittel ?? 'Kan se';
  if (i.status === 'utlopt') return `${rett} · utløpt`;
  if (i.status === 'apnet') return `${rett} · åpnet${i.sist_sett ? ` · sist sett ${sidenTekst(i.sist_sett, naa)}` : ''}`;
  return `${rett} · invitert`;
}

export type EpostSvar = { sent: true; via?: string } | { sent: false; reason?: string };

/** Hva eieren får vite etter «Send». `lenke` er sant når eieren må sende lenken selv. */
export function epostMelding(e: EpostSvar | undefined, til: string, konto: boolean): { tekst: string; lenke: boolean } {
  if (e?.sent) return { tekst: konto ? `Delt med ${til}. De har fått beskjed på e-post.` : `Invitasjonen er sendt til ${til}.`, lenke: false };
  if (konto) return { tekst: `Delt med ${til}. Dokumentet ligger under «Delt med meg».`, lenke: false };
  switch (e?.reason) {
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
