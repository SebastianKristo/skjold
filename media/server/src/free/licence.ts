/**
 * Lisenser for Gratis filmer. Rene funksjoner (testes i test/free.test.ts).
 *
 * Regelen er enkel: vi viser bare innhold som er i offentlig eiendom, har en Creative Commons-lisens, eller er lagt
 * ut gratis av rettighetshaveren selv (YouTube). Alt annet hoppes over.
 */
import type { Licence } from './types.js';

export const PUBLIC_DOMAIN: Licence = { code: 'pd', label: 'Offentlig eiendom', url: 'https://creativecommons.org/publicdomain/mark/1.0/' };

/**
 * Filmer uten lisensfelt i Internet Archive sine kuraterte samlinger godtas bare hvis de er eldre enn dette.
 * Nyere filmer uten lisens ligner for mye på opplastinger av filmer som fortsatt er beskyttet.
 */
export const PD_CUTOFF_YEAR = 1970;

/** Internet Archive-samlinger som er kuratert som offentlig eiendom (spillefilmer). */
export const CURATED_ARCHIVE_COLLECTIONS = ['feature_films', 'film_noir', 'SciFi_Horror', 'silent_films', 'Comedy_Films'] as const;

const CC_NAMES: Record<string, string> = {
  by: 'CC BY',
  'by-sa': 'CC BY-SA',
  'by-nd': 'CC BY-ND',
  'by-nc': 'CC BY-NC',
  'by-nc-sa': 'CC BY-NC-SA',
  'by-nc-nd': 'CC BY-NC-ND',
};

/** Lisens fra en lisensadresse (creativecommons.org). null = ukjent eller ikke fri. */
export function licenceFromUrl(raw: unknown): Licence | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const url = raw.trim().replace(/^http:/i, 'https:');
  if (/creativecommons\.org\/publicdomain\/mark\//i.test(url)) return { ...PUBLIC_DOMAIN, url };
  if (/creativecommons\.org\/publicdomain\/zero\//i.test(url)) return { code: 'cc0', label: 'CC0 – offentlig eiendom', url };
  const m = /creativecommons\.org\/licenses\/(by(?:-nc)?(?:-sa|-nd)?)\/(\d(?:\.\d)?)/i.exec(url);
  if (m) {
    const kind = m[1]!.toLowerCase();
    return { code: `cc-${kind}`, label: `${CC_NAMES[kind] ?? `CC ${kind.toUpperCase()}`} ${m[2]}`, url };
  }
  return null;
}

/**
 * Lisens fra et kort lisensnavn (Wikimedia Commons «LicenseShortName», f.eks. «CC BY-SA 4.0», «Public domain», «CC0»).
 */
export function licenceFromName(rawName: unknown, rawUrl?: unknown): Licence | null {
  const fromUrl = licenceFromUrl(rawUrl);
  if (fromUrl) return fromUrl;
  if (typeof rawName !== 'string') return null;
  const name = rawName.trim();
  if (!name) return null;
  if (/^(public domain|pd\b|pd-)/i.test(name) || /offentlig eiendom/i.test(name)) {
    return { ...PUBLIC_DOMAIN, url: typeof rawUrl === 'string' && rawUrl ? rawUrl : PUBLIC_DOMAIN.url };
  }
  if (/^cc0\b/i.test(name) || /^cc[- ]zero/i.test(name)) return { code: 'cc0', label: 'CC0 – offentlig eiendom', url: 'https://creativecommons.org/publicdomain/zero/1.0/' };
  const m = /^cc[- ](by(?:[- ]nc)?(?:[- ]sa|[- ]nd)?)(?:[- ](\d(?:\.\d)?))?/i.exec(name);
  if (m) {
    const kind = m[1]!.toLowerCase().replace(/ /g, '-');
    const ver = m[2] ?? '';
    const url = ver ? `https://creativecommons.org/licenses/${kind}/${ver}/` : null;
    return { code: `cc-${kind}`, label: `${CC_NAMES[kind] ?? `CC ${kind.toUpperCase()}`}${ver ? ` ${ver}` : ''}`, url };
  }
  return null;
}

/** Året en Archive-post er fra: `year`, ellers første firesifrede år i `date`. */
export function yearOf(doc: { year?: unknown; date?: unknown }): number | null {
  const pick = (v: unknown): number | null => {
    const s = Array.isArray(v) ? v[0] : v;
    if (typeof s === 'number' && Number.isInteger(s)) return s >= 1870 && s <= 2100 ? s : null;
    if (typeof s !== 'string') return null;
    const m = /\b(1[89]\d\d|20\d\d)\b/.exec(s);
    return m ? Number(m[1]) : null;
  };
  return pick(doc.year) ?? pick(doc.date);
}

const asList = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === 'string' ? [v] : []);

/**
 * Er denne Internet Archive-posten trygg å vise? Gir lisensen, eller null for å hoppe over den.
 *  1. En Creative Commons- eller offentlig eiendom-adresse i `licenseurl` godtas (men bare i de kuraterte samlingene).
 *  2. Uten lisens: posten må ligge i en kuratert samling og være fra før PD_CUTOFF_YEAR.
 *  3. Alt annet (nyere filmer uten lisens, ukjent år, andre samlinger) hoppes over.
 */
export function archiveLicence(doc: { licenseurl?: unknown; year?: unknown; date?: unknown; collection?: unknown; title?: unknown }): Licence | null {
  const curated = asList(doc.collection).some((c) => (CURATED_ARCHIVE_COLLECTIONS as readonly string[]).some((k) => k.toLowerCase() === c.toLowerCase()));
  if (!curated) return null;
  if (typeof doc.title === 'string' && /\b(trailer|teaser|preview)\b/i.test(doc.title)) return null;
  const lic = licenceFromUrl(Array.isArray(doc.licenseurl) ? doc.licenseurl[0] : doc.licenseurl);
  if (lic) return lic;
  const year = yearOf(doc);
  if (year == null || year > PD_CUTOFF_YEAR) return null;
  return { ...PUBLIC_DOMAIN };
}
