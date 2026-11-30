// QR-innlogging i Hytte (Skjold Backup): appen sender Musikk-tokenet sitt til adressen i QR-koden. Lenken
// (skjoldklang://qr-login?app=hytte&server=…) kan komme fra hvilken som helst nettside eller QR-kode, så tokenet
// skal bare sendes til en adresse på hjemmenettet eller Tailscale (der Hytte kjører), eller til Musikk-serveren selv.

/** Privat IPv4 (10/8, 172.16/12, 192.168/16), Tailscale (100.64/10), localhost, *.local, *.lan, *.ts.net eller et navn uten punktum. */
export function lokalVert(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return false;
  if (h === 'localhost' || /\.(local|lan|home\.arpa|ts\.net)$/.test(h)) return true;
  if (/^[a-z0-9-]+$/.test(h)) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return /^f[cd][0-9a-f]{2}:/.test(h);
  const [a, b] = [Number(m[1]), Number(m[2])];
  if ([m[1], m[2], m[3], m[4]].some((x) => Number(x) > 255)) return false;
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127);
}

/** Adressen til Hytte fra QR-koden, eller null hvis tokenet ikke skal sendes dit. */
export function tryggHytteAdresse(server: string, musikkServer?: string | null): string | null {
  let u: URL;
  try {
    u = new URL(server);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  if (u.username || u.password) return null;
  let egen = '';
  try {
    egen = musikkServer ? new URL(musikkServer).hostname.toLowerCase() : '';
  } catch {
    egen = '';
  }
  if (!lokalVert(u.hostname) && u.hostname.toLowerCase() !== egen) return null;
  return u.origin;
}
