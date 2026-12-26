// Hvilken serveradresse appen skal bruke. Ren logikk uten React Native, så den kan testes.
//
// Regelen: bruk bare en adresse som svarer nå. Foretrekk lokal (hjemmenettet), så Tailscale, så ekstern.
// Svarer ingen, beholdes den appen bruker (du kan være uten nett et øyeblikk), men den byttes aldri ut med en død.
// Ingen import: testene kjører filen rett i Node (se test/adressevalg.test.ts).

export type Slag = 'lokal' | 'tailscale' | 'ekstern';

/** Rekkefølgen adressene prøves i. */
const RANG: Record<Slag, number> = { lokal: 0, tailscale: 1, ekstern: 2 };

function vertAv(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, '');
  } catch {
    return '';
  }
}

/** Tailscale: 100.64.0.0/10 eller *.ts.net. */
export function erTailscale(host: string): boolean {
  const h = host.toLowerCase();
  if (h.endsWith('.ts.net')) return true;
  const m = /^100\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(h);
  return Boolean(m && Number(m[1]) >= 64 && Number(m[1]) <= 127);
}

/** Hjemmenettet: privat IPv4, localhost, *.local, *.lan, *.home.arpa, *.internal, IPv6 ULA eller et navn uten punktum. */
export function erLokal(host: string): boolean {
  const h = host.toLowerCase();
  if (h === 'localhost' || /\.(local|lan|home\.arpa|internal)$/.test(h) || /^[a-z0-9-]+$/.test(h)) return true;
  if (/^f[cd][0-9a-f]{2}:/.test(h)) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
}

/** Hva slags adresse dette er. */
export function slag(url: string): Slag {
  const h = vertAv(url);
  if (!h) return 'ekstern';
  if (erTailscale(h)) return 'tailscale';
  return erLokal(h) ? 'lokal' : 'ekstern';
}

/** Adressene uten tomme og doble, i rekkefølgen de skal prøves (lokal, Tailscale, ekstern; ellers som gitt). */
export function rangerAdresser(urls: (string | null | undefined)[]): string[] {
  const ut: string[] = [];
  for (const u of urls) {
    const x = (u ?? '').trim().replace(/\/+$/, '');
    if (x && /^https?:\/\//i.test(x) && !ut.includes(x)) ut.push(x);
  }
  return ut.map((u, i) => ({ u, i })).sort((a, b) => RANG[slag(a.u)] - RANG[slag(b.u)] || a.i - b.i).map((x) => x.u);
}

/** Så lenge en bedre adresse får på seg etter at en annen har svart. */
const EKSTRA_MS = 500;

/**
 * Prøv alle adressene samtidig (probe har kort frist), og gi den beste som svarer. Null når ingen svarer.
 * `probe` gir true når en Skjold Musikk-server svarer på adressen. Venter ikke ut fristen til en død adresse:
 * når en adresse har svart, får de bedre bare litt ekstra tid.
 */
export function velgAdresse(urls: (string | null | undefined)[], probe: (url: string) => Promise<boolean>, ekstra = EKSTRA_MS): Promise<string | null> {
  const liste = rangerAdresser(urls);
  return new Promise((ferdig) => {
    const svar: (boolean | undefined)[] = liste.map(() => undefined);
    let ur: ReturnType<typeof setTimeout> | undefined;
    const gi = (i: number) => { clearTimeout(ur); ferdig(i >= 0 ? liste[i]! : null); };
    if (!liste.length) return gi(-1);
    liste.forEach((u, n) => void probe(u).catch(() => false).then((ok) => {
      svar[n] = ok;
      const best = svar.indexOf(true);
      if (best < 0) { if (!svar.includes(undefined)) gi(-1); return; }
      if (!svar.slice(0, best).includes(undefined)) return gi(best);
      ur ??= setTimeout(() => gi(svar.indexOf(true)), ekstra);
    }));
  });
}

/**
 * SHA-256 av vertsnavnet appen tidligere fylte inn av seg selv som ekstern adresse. Den ble lagret i Keychain (som
 * overlever ny installasjon) og brukt uten sjekk. Navnet står ikke i koden; bare summen, så den kan ryddes bort.
 */
export const GAMMEL_STANDARD_SHA256 = '9716de4954717a7bb45e006f673a8740dbdacfa878ce9a8672077e5a6b6e6e50';

/** Er dette den gamle innebygde adressen? `sha256` gir hex-summen av teksten. */
export async function erGammelStandard(url: string, sha256: (tekst: string) => Promise<string>): Promise<boolean> {
  const h = vertAv(url);
  if (!h) return false;
  return (await sha256(h)).toLowerCase() === GAMMEL_STANDARD_SHA256;
}

// Bruk bare en HTTPS-adresse brukeren har lagt inn eller fått fra Cloud.
// Velg før OIDC starter, aldri ved å flytte en eksisterende innloggingsnøkkel.
export async function innloggingsAdresse(valgt: string, ekstern: string, svarer: (url: string) => Promise<boolean>) {
  if (valgt.startsWith('https://') || !ekstern.startsWith('https://')) return valgt;
  return await svarer(ekstern) ? ekstern : valgt;
}
