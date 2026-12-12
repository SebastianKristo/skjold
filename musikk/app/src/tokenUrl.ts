// Innloggingsnøkkelen (?t=) i adresser til Skjold Musikk-serveren.
//
// Lyd og bilder hentes med nøkkelen i adressen, siden avspilleren og bildene ikke kan sende headere. Slike adresser
// havner i sanger i køen (miks, podkaster via serveren, YouTube) og ble lagret som de var: i køen på disken
// (spiller.json) og i manifestet for nedlastinger. Da lå nøkkelen i klartekst utenfor nøkkelringen, og etter en ny
// innlogging eller et bytte mellom lokal og ekstern adresse pekte de på en gammel nøkkel eller en adresse som ikke
// svarer. Derfor: ta nøkkelen bort før noe lagres, og lag adressen på nytt (riktig server og nøkkel) når den brukes.
//
// Bare adresser til en av våre egne servere (lokal, ekstern, den som brukes nå) under /api/ røres. Andre adresser
// (podkaster rett fra utgiveren) kan ha sin egen «t» og står urørt. Rene funksjoner, testes i test/tokenUrl.test.ts.

const DELER = /^(https?:\/\/[^/?#]+)(\/[^?#]*)?(\?[^#]*)?(#.*)?$/i;

const opprinnelse = (s: string) => s.trim().replace(/\/+$/, '').toLowerCase();

function deler(url: string) {
  const m = DELER.exec(url);
  if (!m) return null;
  return { origin: m[1]!, path: m[2] ?? '', query: m[3] ? m[3].slice(1) : '', hash: m[4] ?? '' };
}

const utenT = (query: string) => query.split('&').filter((p) => p && !/^t(=|$)/.test(p)).join('&');

/** Er adressen en API-adresse på en av våre egne servere? */
export function erEgenAdresse(url: string, servere: string[]): boolean {
  const d = deler(url);
  if (!d || !d.path.startsWith('/api/')) return false;
  const o = opprinnelse(d.origin);
  return servere.some((s) => s && opprinnelse(s) === o);
}

/** Adressen uten innloggingsnøkkel, når den går til en av våre servere. Andre adresser gis tilbake som de er. */
export function utenToken(url: string, servere: string[]): string {
  if (!erEgenAdresse(url, servere)) return url;
  const d = deler(url)!;
  const q = utenT(d.query);
  return `${d.origin}${d.path}${q ? `?${q}` : ''}${d.hash}`;
}

/**
 * Adressen klar til bruk: serveren som brukes nå og nøkkelen som gjelder nå. Adresser til andre verter gis tilbake
 * som de er (og får aldri nøkkelen).
 */
export function friskAdresse(url: string, servere: string[], server: string, token: string): string {
  if (!server || !erEgenAdresse(url, servere)) return url;
  const d = deler(url)!;
  const q = [utenT(d.query), token ? `t=${encodeURIComponent(token)}` : ''].filter(Boolean).join('&');
  return `${server.trim().replace(/\/+$/, '')}${d.path}${q ? `?${q}` : ''}${d.hash}`;
}

/**
 * Nøkkel til bildemellomlageret: stien og spørringen uten server og nøkkel. Samme omslag hjemme (lokal adresse) og ute
 * (ekstern), og etter en ny innlogging, er da det samme bildet og hentes ikke på nytt.
 */
export function bildeNokkel(url: string, servere: string[]): string {
  if (!erEgenAdresse(url, servere)) return url;
  const d = deler(url)!;
  const q = utenT(d.query);
  return `${d.path}${q ? `?${q}` : ''}`;
}
