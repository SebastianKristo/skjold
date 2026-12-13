// «Del med en person» (arket som åpnes fra «Del»): forslag mens du skriver, sjekk av e-posten og teksten etterpå.
// Ren logikk, så den kan testes uten React Native. Serveren: bilder/server/src/routes/delMedPerson.ts.

import type { EpostSvar } from './invitasjon';

/** Samme sjekk som `gyldigEpost` i invitasjon.ts (kopiert, så filen ikke trenger andre filer når den testes). */
const gyldigEpost = (e: string) => /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/.test(e.trim());

export interface Forslag {
  email: string;
  navn: string;
  /** Har konto på serveren: bildene deles da i et album. */
  bruker: boolean;
  /** Har du delt med personen før? */
  tidligere: boolean;
  id?: string;
  avatarUrl?: string | null;
  skjold?: boolean;
}

export type Rolle = 'viewer' | 'editor';

/** Svaret fra `POST /api/deling/person`. */
export type DelSvar =
  | { type: 'bruker'; bruker: { id: string; name: string; email: string }; album: { id: string; name: string }; nytt_album: boolean; lagt_til: number; rolle: Rolle; email: EpostSvar }
  | { type: 'lenke'; url: string; lenke: { key: string; has_password: boolean; expires_at: string | null }; email: EpostSvar };

export type EpostOppsett = 'smtp' | 'skjold-post' | null;

const s = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));

/** Brukerne på serveren og tidligere mottakere i én liste. Én rad per e-post; tidligere mottakere først. */
export function slaSammen(brukere: Record<string, unknown>[], tidligere: Record<string, unknown>[]): Forslag[] {
  const m = new Map<string, Forslag>();
  for (const t of tidligere) {
    const email = s(t.email).trim().toLowerCase();
    if (!email) continue;
    m.set(email, { email, navn: s(t.navn), bruker: false, tidligere: true });
  }
  for (const b of brukere) {
    const email = s(b.email).trim().toLowerCase();
    if (!email) continue;
    const før = m.get(email);
    m.set(email, {
      email,
      navn: s(b.name) || før?.navn || '',
      bruker: true,
      tidligere: Boolean(før),
      id: s(b.id),
      avatarUrl: typeof b.avatar_url === 'string' ? b.avatar_url : null,
      skjold: Boolean(b.skjold),
    });
  }
  return [...m.values()];
}

const norm = (v: string) => v.toLocaleLowerCase('nb').normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * Forslagene for det som er skrevet. Tomt felt: de siste mottakerne (så brukerne). Ellers treff i navn og e-post,
 * de som starter med det du skriver først. Er adressen skrevet helt ut, vises den ikke som forslag.
 */
export function filtrerForslag(liste: Forslag[], sok: string, maks = 5): Forslag[] {
  const q = norm(sok.trim());
  if (!q) return [...liste].sort((a, b) => Number(b.tidligere) - Number(a.tidligere)).slice(0, maks);
  const poeng = (f: Forslag) => {
    const e = norm(f.email);
    const n = norm(f.navn);
    if (e === q) return -1;
    if (e.startsWith(q)) return 3;
    if (n.startsWith(q) || n.split(/\s+/).some((d) => d.startsWith(q))) return 2;
    if (e.includes(q) || n.includes(q)) return 1;
    return 0;
  };
  return liste
    .map((f) => ({ f, p: poeng(f) }))
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p || Number(b.f.tidligere) - Number(a.f.tidligere) || a.f.navn.localeCompare(b.f.navn, 'nb'))
    .slice(0, maks)
    .map((x) => x.f);
}

/** Brukeren på serveren med denne e-posten, hvis det er en. */
export function finnBruker(liste: Forslag[], epost: string): Forslag | undefined {
  const e = epost.trim().toLowerCase();
  return liste.find((f) => f.bruker && f.email === e);
}

/** Feilen under feltet, eller null. `egen` er din egen e-post. */
export function epostFeil(epost: string, egen?: string | null): string | null {
  const e = epost.trim();
  if (!e) return 'Skriv inn e-posten til den du vil dele med';
  if (!gyldigEpost(e)) return 'Det ser ikke ut som en e-postadresse. Sjekk at den har @ og et domene.';
  if (egen && e.toLowerCase() === egen.trim().toLowerCase()) return 'Det er din egen e-post. Skriv adressen til den du vil dele med.';
  return null;
}

export const UTLOP = [
  { verdi: 0, tekst: 'Aldri' },
  { verdi: 1, tekst: '1 dag' },
  { verdi: 7, tekst: '1 uke' },
  { verdi: 30, tekst: '30 dager' },
] as const;

/** Utløpsdatoen for lenken (ISO), eller null for «Aldri». */
export function utlopDato(dager: number, naa = Date.now()): string | null {
  return dager > 0 ? new Date(naa + dager * 86_400_000).toISOString() : null;
}

/** «3 bilder», «Et bilde» eller albumnavnet: hva arket deler. */
export function hvaDeles(antall: number, albumNavn?: string | null): string {
  if (albumNavn) return `«${albumNavn}»`;
  return antall === 1 ? 'Ett bilde' : `${antall} bilder`;
}

/** Linja under feltet: hva som skjer når du deler med denne adressen. */
export function hjelpTekst(bruker: Forslag | undefined, oppsett: EpostOppsett, album: boolean): string {
  if (bruker) {
    const navn = bruker.navn || bruker.email;
    return album
      ? `${navn} har konto her og får albumet under Delt.`
      : `${navn} har konto her. Bildene havner i albumet «Delt med ${navn}».`;
  }
  return oppsett
    ? 'Personen får en lenke på e-post og trenger ingen konto.'
    : 'Personen får en lenke. E-post er ikke satt opp på serveren, så du sender lenken selv.';
}

/** Hva som skjedde, og om lenken må vises (e-posten ble ikke sendt). */
export function resultat(svar: DelSvar, til: string): { tekst: string; visLenke: boolean } {
  if (svar.type === 'bruker') {
    const navn = svar.bruker.name || svar.bruker.email;
    const hvor = svar.nytt_album ? `det nye albumet «${svar.album.name}»` : `«${svar.album.name}»`;
    const rett = svar.rolle === 'editor' ? '. Personen kan også legge til bilder' : '';
    const sendt = svar.email.sent ? ` ${navn} har fått e-post.` : '';
    return { tekst: `Delt med ${navn} i ${hvor}${rett}.${sendt}`, visLenke: false };
  }
  if (svar.email.sent) return { tekst: `Lenken er sendt til ${til}.`, visLenke: false };
  switch (svar.email.reason) {
    case 'ikke_satt_opp':
      return { tekst: 'E-post er ikke satt opp på serveren. Kopier lenken og send den selv.', visLenke: true };
    case 'rate_limited':
      return { tekst: 'Mange e-poster på kort tid. Kopier lenken og send den selv.', visLenke: true };
    case 'link_not_https':
      return { tekst: 'Serveren har ingen offentlig https-adresse, så e-posten ble ikke sendt. Kopier lenken.', visLenke: true };
    default:
      return { tekst: 'E-posten kom ikke fram. Kopier lenken og send den selv.', visLenke: true };
  }
}
