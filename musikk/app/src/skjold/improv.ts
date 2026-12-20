// Samme Improv Wi-Fi-protokoll som pi/skjold_improv.py.
export const tjeneste = '00467768-6228-2272-4663-277478268000';
export const felt = (nr: number) => tjeneste.slice(0, -1) + nr;
const sum = (b: Uint8Array) => b.reduce((a, v) => a + v, 0) & 255;

export function wifiPakke(ssid: string, passord: string) {
  const kod = new TextEncoder();
  const s = kod.encode(ssid), p = kod.encode(passord);
  if (!ssid.trim() || s.length > 32 || p.length > 63 || (p.length && p.length < 8))
    throw Error('Bruk 1–32 byte for nettverksnavn og 8–63 byte for passord på sikrede nett.');
  const b = Uint8Array.of(1, s.length + p.length + 2, s.length, ...s, p.length, ...p, 0);
  b[b.length - 1] = sum(b);
  return b;
}

export function lokalAdresse(b: Uint8Array) {
  if (b[0] !== 1 || b[1] !== b.length - 3 || b[2] !== b.length - 4 ||
      sum(b.subarray(0, -1)) !== b[b.length - 1]) return null;
  const url = String.fromCharCode(...b.subarray(3, -1));
  const vert = /^http:\/\/([a-z0-9.-]+):8765\/$/i.exec(url)?.[1];
  if (!vert) return null;
  const ip = vert.split('.');
  const privat = /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(vert) &&
    ip.length === 4 && ip.every(n => /^(0|[1-9]\d{0,2})$/.test(n) && Number(n) <= 255);
  return privat || /^[a-z0-9][a-z0-9-]*\.local$/i.test(vert) ? vert + ':8765' : null;
}

export async function settWifi(pakke: Uint8Array, les: (nr: number) => Promise<Uint8Array>,
  skriv: (b: Uint8Array) => Promise<void>) {
  const status = (await les(1))[0];
  if (status !== 2) throw Error(status === 1 ? 'Bekreft paring på enheten først.' : 'Enheten er ikke klar. Start Bluetooth-oppsett på nytt.');
  await skriv(pakke);
  // Ved nytt forsøk kan forrige feilkode ligge igjen til enheten starter tilkoblingen.
  let startet = false;
  for (let i = 0; i < 105; i++) {
    await new Promise(r => setTimeout(r, 1000));
    const s = (await les(1))[0];
    if (s === 4) return lokalAdresse(await les(4).catch(() => new Uint8Array()));
    if (s === 3) { startet = true; continue; }
    const feil = (await les(2))[0];
    if (feil && (startet || i >= 1)) throw Error(feil === 3
      ? 'Sjekk nettverksnavn og passord. Bruk et nett med 2,4 GHz.'
      : 'Enheten avviste oppsettet. Start paring på nytt.');
  }
  throw Error('Ingen bekreftelse. Sjekk om enheten har kommet på nett.');
}
