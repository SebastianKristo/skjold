// Ved retur til en åpen app håndterer openAuthSessionAsync svaret.
// En ekstra navigasjon til /auth ville sendt oss hjem før tokenbyttet var ferdig.
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  if (!initial && /^skjolddrive:\/\/(auth|finn)\/?(?:[?#]|$)/i.test(path)) return null;
  return path;
}
