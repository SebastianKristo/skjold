import { FILTYPER, SLAG, type Slag } from './filtyper.ts';

// De fire appene fra samme kode: Skjold Dokument, Skjold Regneark, Skjold Presentasjon (én app per program, som
// tre egne apper i App Store og Google Play), og den samlede Skjold Kontor (alle tre i én app).
//
// Variant velges med miljøvariabelen KONTOR_APP når appen bygges (app.config.ts):
//   KONTOR_APP=dokument | regneark | presentasjon | kontor (standard)
// app.config.ts legger valget i `extra.kontorApp`, og appen leser det med expo-constants (src/variant.ts).
// Ren TypeScript uten React Native, så app.config.ts og testene bruker samme liste.

export type AppId = 'kontor' | Slag;

export interface Variant {
  id: AppId;
  /** Navnet i App Store og inne i appen. */
  navn: string;
  /** Ordet etter SKJOLD i ordmerket («SKJOLD Dokument»), og det korte navnet under ikonet. */
  ord: string;
  bundleId: string;
  slug: string;
  /** Skjemaet for lenker inn i appen og «Logg inn med Skjold» (`<skjema>://auth`). Må starte med «skjold». */
  skjema: string;
  /** Programmene appen lager og åpner. */
  slag: Slag[];
  /** Fargen i ikonet og logoen. */
  farge: string;
  /** Mappa med ikonene (lages av «npm run icons»). */
  ikoner: string;
  /** Logoen i kontor/merke/ som ikonene lages fra. */
  merke: string;
  /** Kort tekst til velkomstskjermen. */
  tittel: string;
  ingress: string;
}

export const ALLE_SLAG: Slag[] = ['dokument', 'regneark', 'presentasjon'];

export const VARIANTER: Record<AppId, Variant> = {
  kontor: {
    id: 'kontor',
    navn: 'Skjold Kontor',
    ord: 'Kontor',
    bundleId: 'no.kristo.skjold.kontor',
    slug: 'skjold-kontor',
    skjema: 'skjoldkontor',
    slag: ALLE_SLAG,
    farge: '#d9a441',
    ikoner: './assets',
    merke: 'skjold-kontor-ikon.svg',
    tittel: 'Dokumentene dine, på din egen server.',
    ingress: 'Skriv, regn og lag lysbilder i Skjold Drive. Del med andre og skriv sammen. Appen trenger nett: redigeringen skjer på serveren.',
  },
  dokument: {
    id: 'dokument',
    navn: 'Skjold Dokument',
    ord: 'Dokument',
    bundleId: 'no.kristo.skjold.dokument',
    slug: 'skjold-dokument',
    skjema: 'skjolddokument',
    slag: ['dokument'],
    farge: SLAG.dokument.farge,
    ikoner: './assets/dokument',
    merke: 'skjold-dokument-ikon.svg',
    tittel: 'Skriv på din egen server.',
    ingress: 'Brev, CV, rapporter og notater i Skjold Drive. Åpne .docx-filer og skriv sammen med andre. Appen trenger nett: redigeringen skjer på serveren.',
  },
  regneark: {
    id: 'regneark',
    navn: 'Skjold Regneark',
    ord: 'Regneark',
    bundleId: 'no.kristo.skjold.regneark',
    slug: 'skjold-regneark',
    skjema: 'skjoldregneark',
    slag: ['regneark'],
    farge: SLAG.regneark.farge,
    ikoner: './assets/regneark',
    merke: 'skjold-regneark-ikon.svg',
    tittel: 'Regn på din egen server.',
    ingress: 'Budsjett, lister og timelister i Skjold Drive. Åpne .xlsx- og .csv-filer, og regn sammen med andre. Appen trenger nett: redigeringen skjer på serveren.',
  },
  presentasjon: {
    id: 'presentasjon',
    navn: 'Skjold Presentasjon',
    ord: 'Presentasjon',
    bundleId: 'no.kristo.skjold.presentasjon',
    slug: 'skjold-presentasjon',
    skjema: 'skjoldpresentasjon',
    slag: ['presentasjon'],
    farge: SLAG.presentasjon.farge,
    ikoner: './assets/presentasjon',
    merke: 'skjold-presentasjon-ikon.svg',
    tittel: 'Lysbilder på din egen server.',
    ingress: 'Foredrag og presentasjoner i Skjold Drive. Åpne .pptx-filer og lag lysbilder sammen med andre. Appen trenger nett: redigeringen skjer på serveren.',
  },
};

/** Varianten for en verdi fra miljøet. Tom gir Skjold Kontor; en ukjent verdi er en feil (skrivefeil i byggejobben). */
export function variantFor(verdi: string | null | undefined): Variant {
  const v = (verdi ?? '').trim().toLowerCase();
  if (!v) return VARIANTER.kontor;
  const funnet = VARIANTER[v as AppId];
  if (!funnet) throw new Error(`Ukjent KONTOR_APP «${verdi}». Bruk dokument, regneark, presentasjon eller kontor.`);
  return funnet;
}

/** Adressen Skjold sender appen tilbake til etter «Logg inn med Skjold». */
export const redirectUri = (v: Variant) => `${v.skjema}://auth`;

/** Filtypene appen åpner. */
export const filtyperFor = (v: Variant) => FILTYPER.filter((t) => v.slag.includes(t.slag));

/** «.docx, .odt, .doc, .rtf og .txt» til tekster i appen. */
export function endelserTekst(v: Variant): string {
  const l = filtyperFor(v).map((t) => `.${t.ext}`);
  return l.length > 1 ? `${l.slice(0, -1).join(', ')} og ${l[l.length - 1]}` : (l[0] ?? '');
}

/** «dokumenter, regneark og presentasjoner» til tekster i appen. */
export function hvaTekst(v: Variant): string {
  const ord: Record<Slag, string> = { dokument: 'dokumenter', regneark: 'regneark', presentasjon: 'presentasjoner' };
  const l = v.slag.map((s) => ord[s]);
  return l.length > 1 ? `${l.slice(0, -1).join(', ')} og ${l[l.length - 1]}` : l[0]!;
}
