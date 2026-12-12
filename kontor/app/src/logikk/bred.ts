// Det brede oppsettet (iPad, brede vinduer på Mac og nettbrett): sidestolpe, «Anbefalt», de store kortene i «Nylige»,
// sortering og plassering. Ren TypeScript uten React Native, så testene kan bruke den.

/** Det en fil trenger her (et utdrag av Entry fra Drive). */
export interface BredFil {
  id: string;
  name: string;
  path: string;
  mtime?: number | null;
  apnet_at?: number | null;
  shared_at?: number | null;
  owner?: { name?: string | null } | null;
}

export type Sortering = 'dato' | 'navn';

/** Bredden sidestolpen tar. Under denne vindusbredden skjules den av seg selv (iPad i delt visning). */
export const STOLPE_BREDDE = 300;
export const STOLPE_FRA = 1000;

/** Brukerens valg for sidestolpen. «auto»: vist i brede vinduer, skjult i smalere (iPad på høykant, delt visning). */
export type Stolpevalg = 'auto' | 'vis' | 'skjul';

/** Vises sidestolpen? */
export const visStolpe = (bredde: number, valg: Stolpevalg) => (valg === 'auto' ? bredde >= STOLPE_FRA : valg === 'vis');

/** Når filen sist ble åpnet (eller endret, for eldre servere). */
export const sistÅpnet = (f: BredFil) => f.apnet_at ?? f.mtime ?? 0;

/**
 * Hvorfor en fil står under «Anbefalt»: «Du redigerte» når den ble endret mens du hadde den åpen (endret etter at du
 * åpnet den, eller innen to minutter før), ellers «Du åpnet nylig».
 */
export function hvorfor(f: BredFil): 'redigerte' | 'åpnet' {
  const å = f.apnet_at, m = f.mtime;
  if (å && m && m >= å - 120_000) return 'redigerte';
  return 'åpnet';
}

export const HVORFOR_TEKST = { redigerte: 'Du redigerte', åpnet: 'Du åpnet nylig' } as const;

/** «Anbefalt»: de tre siste du har jobbet med, de du redigerte først. Bare tre, som én rad. */
export function anbefalte<F extends BredFil>(filer: F[], antall = 3): F[] {
  const etter = [...filer].sort((a, b) => sistÅpnet(b) - sistÅpnet(a)).slice(0, 8);
  const redigert = etter.filter((f) => hvorfor(f) === 'redigerte');
  const andre = etter.filter((f) => hvorfor(f) !== 'redigerte');
  return [...redigert, ...andre].slice(0, antall);
}

/** Sorter lista: nyeste først (etter `dato`), eller etter navn A–Å (norsk rekkefølge, tall som tall). */
export function sorter<F extends BredFil>(filer: F[], måte: Sortering, dato: (f: F) => number | null | undefined = sistÅpnet): F[] {
  const k = [...filer];
  if (måte === 'navn') return k.sort((a, b) => a.name.localeCompare(b.name, 'nb', { numeric: true, sensitivity: 'base' }));
  return k.sort((a, b) => (dato(b) ?? 0) - (dato(a) ?? 0));
}

export const SORTERING_TEKST: Record<Sortering, string> = { dato: 'Nyeste først', navn: 'Navn A–Å' };

/** «Skjold Drive · Dokumenter» (mappa filen ligger i), «Skjold Drive · Min Drive» i roten, «Delt av Kari» for delte. */
export function plassering(f: BredFil, delt = false): string {
  if (delt) return `Delt av ${f.owner?.name || 'noen'}`;
  const deler = f.path.split('/').filter(Boolean);
  const mappe = deler.length > 1 ? deler[deler.length - 2]! : 'Min Drive';
  return `Skjold Drive · ${mappe}`;
}

/** Navnet uten filendelsen («Rapport.docx» → «Rapport»). */
export const utenEndelse = (navn: string) => navn.replace(/\.[^.]+$/, '') || navn;

/** Hvor mange store kort per rad i «Nylige»: to på iPad, tre når det er svært bredt, ett i smale vinduer. */
export const kortKolonner = (innhold: number) => (innhold >= 1500 ? 3 : innhold >= 620 ? 2 : 1);

/** «Logg på kari@eksempel.no-kontoen.» (eller brukernavnet når e-posten mangler). */
export function påloggingTekst(bruker: { email?: string | null; username?: string | null; name?: string | null } | null): string {
  const hvem = bruker?.email || bruker?.username || bruker?.name;
  return hvem ? `Logg på ${hvem}-kontoen.` : 'Logg på igjen for å se filene dine.';
}
