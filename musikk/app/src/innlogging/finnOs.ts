// Finner Skjold OS ut fra domenet brukeren skrev (OS-027), og leser adressene til Musikk fra paringen.
// Ren logikk uten React Native, så den kan testes i Node. Regelen og rutene står i plassholder.ts.
import { Avbrutt, InnloggingFeil } from './kontrakt.ts';
import { PLASSHOLDER as P } from './plassholder.ts';

type Hent = (url: string, valg: { signal: AbortSignal; credentials: 'omit'; redirect: 'error' }) => Promise<{ ok: boolean; status: number; redirected?: boolean; url?: string; json(): Promise<unknown> }>;

/** Svaret fra /api/trust: null, eller kjennemerket til serverens egen utsteder. Alt annet er ikke Skjold OS. */
export function erSkjoldOs(svar: unknown): boolean {
  if (svar === null) return true;
  const t = svar as { pin?: unknown; short?: unknown; issuer?: unknown } | undefined;
  return typeof t === 'object' && typeof t.pin === 'string' && /^sha256:[0-9a-f]{64}$/i.test(t.pin)
    && typeof t.short === 'string' && typeof t.issuer === 'string';
}

/**
 * Adressen til Skjold OS: domenet slik det er skrevet, så `sky.<domenet>`. Begge spørres samtidig, men den første
 * vinner når begge svarer riktig. `hent` må bruke enhetens vanlige sertifikatkontroll.
 * Kaster `ugyldig-svar` når noe annet enn Skjold OS svarer, og `ingen-kontakt` når ingen svarer.
 */
export async function finnOs(domene: string, hent: Hent, signal?: AbortSignal, fristMs = 6000): Promise<string> {
  const stopp = new AbortController();
  const avbryt = () => stopp.abort();
  if (signal?.aborted) throw new Avbrutt();
  signal?.addEventListener('abort', avbryt);
  const ur = setTimeout(avbryt, fristMs);
  let svarte = false;
  const prov = async (vert: string): Promise<string | null> => {
    const url = P.os(vert) + P.laas.tillit;
    try {
      const svar = await hent(url, { signal: stopp.signal, credentials: 'omit', redirect: 'error' });
      svarte = true;
      // React Native følger videresendinger uansett. Da er det en annen adresse som svarer.
      if (!svar.ok || svar.redirected || (svar.url && svar.url !== url)) return null;
      return erSkjoldOs(await svar.json()) ? P.os(vert) : null;
    } catch { return null; }
  };
  try {
    for (const svar of P.osVerter(domene).map(prov)) {
      const funnet = await svar;
      if (funnet) return funnet;
    }
    if (signal?.aborted) throw new Avbrutt();
    throw new InnloggingFeil(svarte ? 'ugyldig-svar' : 'ingen-kontakt');
  } finally {
    clearTimeout(ur);
    signal?.removeEventListener('abort', avbryt);
    stopp.abort();
  }
}

export type Adresser = { lokal: string; ekstern: string };

/** Bare en ren HTTPS-adresse uten brukernavn, sti eller spørsmål. Ellers tom. */
function ren(adresse: unknown): string {
  return typeof adresse === 'string' && /^https:\/\/[a-z0-9.-]+(:\d{1,5})?\/?$/i.test(adresse) ? adresse.replace(/\/$/, '').toLowerCase() : '';
}

/** `addresses` fra /api/pair-claim. Null når serveren er for gammel til å oppgi feltet. */
export function lesAdresser(svar: unknown): Adresser | null {
  const a = (svar as { addresses?: { local?: unknown; external?: unknown } | null } | null)?.addresses;
  return a && typeof a === 'object' ? { lokal: ren(a.local), ekstern: ren(a.external) } : null;
}
