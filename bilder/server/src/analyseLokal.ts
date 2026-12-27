export function lokal(url: string, navn: string[] = []) {
  const u = new URL(url);
  if (
    !['http:', 'https:'].includes(u.protocol) ||
    u.username ||
    u.password ||
    (!navn.includes(u.hostname) &&
      !/^(?:127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|\[::1\])$/.test(
        u.hostname,
      ))
  )
    throw new Error('Analyse krever lokal IP-adresse');
  return u;
}

/** Navnene ML-tjenesten kan ha i Docker. */
export const ML_NAVN = ['bilder-ml', 'skjold-bilder-ml', 'localhost'];
/** Navnene Glimt kan ha på et internt Docker-nett. */
export const GLIMT_NAVN = ['glimt', 'skjold-glimt', 'localhost'];

/**
 * Adressen til Glimt. Over hjemmenettet kreves HTTPS, for både søket og tjenestenøkkelen sendes. Uten kryptering
 * godtas bare samme maskin og et internt Docker-nett (tjenestenavnet), som ikke går ut på nettverket.
 */
export function glimtAdresse(url: string) {
  const u = lokal(url, GLIMT_NAVN);
  if (u.protocol !== 'https:' && !['127.0.0.1', '[::1]', ...GLIMT_NAVN].includes(u.hostname))
    throw new Error('Glimt på hjemmenettet krever https');
  return u;
}
