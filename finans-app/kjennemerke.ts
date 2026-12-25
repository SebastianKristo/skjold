// Kjennemerket til en Skjold-installasjon: SHA-256 over utstedersertifikatet i DER-form.
// Appen regner det ut selv og stoler ikke på det serveren oppgir uten å sammenligne.

const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
const drei = (x: number, n: number) => (x >>> n) | (x << (32 - n));

export function sha256(data: Uint8Array): string {
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const fylt = new Uint8Array(Math.ceil((data.length + 9) / 64) * 64);
  fylt.set(data);
  fylt[data.length] = 0x80;
  const ord = new DataView(fylt.buffer);
  ord.setUint32(fylt.length - 8, Math.floor(data.length / 0x20000000));
  ord.setUint32(fylt.length - 4, (data.length * 8) >>> 0);
  const w = new Uint32Array(64);
  for (let start = 0; start < fylt.length; start += 64) {
    for (let i = 0; i < 16; i++) w[i] = ord.getUint32(start + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      w[i] = w[i - 16] + (drei(a, 7) ^ drei(a, 18) ^ (a >>> 3)) + w[i - 7] + (drei(b, 17) ^ drei(b, 19) ^ (b >>> 10));
    }
    let [a, b, c, d, e, f, g, x] = h;
    for (let i = 0; i < 64; i++) {
      const t = (x + (drei(e, 6) ^ drei(e, 11) ^ drei(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const u = ((drei(a, 2) ^ drei(a, 13) ^ drei(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      x = g; g = f; f = e; e = (d + t) | 0;
      d = c; c = b; b = a; a = (t + u) | 0;
    }
    [a, b, c, d, e, f, g, x].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
}

export type Utsteder = {
  // "sha256:" og 64 heksadesimale tegn.
  pin: string;
  // Sertifikatet i DER-form, base64. Offentlig, og trengs for å kontrollere kjeden senere:
  // serveren sender bare sitt eget sertifikat, ikke utstederen.
  der: string;
};

// Tar imot filen fra /skjold-ca.crt (PEM). Kaster hvis den ikke er nøyaktig ett sertifikat.
export function utstederFraPem(pem: string): Utsteder {
  const treff = pem.trim().match(/^-----BEGIN CERTIFICATE-----([A-Za-z0-9+/=\s]+)-----END CERTIFICATE-----$/);
  if (!treff) throw Error("Ikke et sertifikat");
  const der = treff[1].replace(/\s/g, "");
  const data = Uint8Array.from(atob(der), (tegn) => tegn.charCodeAt(0));
  // Et DER-sertifikat begynner med en SEQUENCE.
  if (data.length < 64 || data[0] !== 0x30) throw Error("Ikke et sertifikat");
  return { pin: "sha256:" + sha256(data), der };
}

// De første 20 tegnene i grupper på fire, slik nettleseren viser dem.
export const kortKjennemerke = (pin: string) =>
  (pin.replace(/^sha256:/, "").slice(0, 20).match(/.{4}/g) ?? []).join(" ").toUpperCase();
