import type { Kandidat, Person } from './types';

// «Koble til Skjold-bruker» på en person: søk i kandidatene og tekstene i arket og på kortet. Ren logikk (testes i test/).

/** Søk i navn og e-post. Deg først, så de med bruker her, så resten etter navn. */
export function filterKandidater(list: Kandidat[], q: string): Kandidat[] {
  const t = q.trim().toLocaleLowerCase('nb');
  const hit = (k: Kandidat) => !t || k.name.toLocaleLowerCase('nb').includes(t) || k.email.toLocaleLowerCase('nb').includes(t);
  const name = (k: Kandidat) => (k.name || k.email).toLocaleLowerCase('nb');
  return list
    .filter(hit)
    .sort((a, b) => Number(b.isMe) - Number(a.isMe) || Number(b.hasUser) - Number(a.hasUser) || name(a).localeCompare(name(b), 'nb'));
}

/** Navnet som vises for en konto: navnet, ellers e-posten. */
export const kontoNavn = (k: { name?: string | null; email?: string | null }) => k.name?.trim() || k.email?.trim() || 'Skjold-bruker';

/** Fornavnet (til korte tekster som «Del bildene med Kari»). */
export const fornavn = (navn: string) => navn.trim().split(/\s+/)[0] || navn;

/** Linja under navnet i lista: koblet til en annen person, eller merket for bruker her. */
export function kandidatMerke(k: Kandidat, personId: string): string | null {
  if (k.person && k.person.id !== personId) return `Koblet til ${k.person.name || 'en annen person'}`;
  if (k.person && k.person.id === personId) return 'Koblet hit';
  if (k.isMe) return 'Deg';
  if (k.hasUser) return 'Har bruker her';
  return null;
}

/** Kan kontoen velges for denne personen? (Ikke hvis den hører til en annen person.) */
export const kanVelges = (k: Kandidat, personId: string) => !k.person || k.person.id === personId;

/** Teksten på bryteren for deling, f.eks. «Del bildene med Kari». */
export function delTekst(p: Person): string {
  return `Del bildene med ${fornavn(kontoNavn(p.skjold ?? { name: p.name }))}`;
}

/** Forklaringen under bryteren. */
export function delForklaring(p: Person): string {
  const hvem = fornavn(kontoNavn(p.skjold ?? { name: p.name }));
  if (p.isMe) return 'Dette er deg. Bildene er allerede dine.';
  if (!p.skjold?.userId) return `${hvem} har ingen bruker på denne serveren ennå.`;
  return p.sharePhotos
    ? `${hvem} ser bildene av seg selv under «Bilder av deg». Nye bilder kommer med av seg selv.`
    : `Av. Slå på for å la ${hvem} se bildene av seg selv under «Bilder av deg».`;
}
