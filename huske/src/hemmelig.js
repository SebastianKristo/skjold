// Skjold Huske · kryptering av hemmeligheter i databasen (Google-klientens secret og refresh-tokenene til brukerne).
// AES-256-GCM med en nøkkel som ligger i datamappen (<DATA_DIR>/hemmelig-nokkel, lages første gang, bare eieren kan lese den).
// Uten nøkkelfila kan ikke databasen alene brukes til å hente ut tokenene. Formatet er «v1:» + base64(iv | tag | chiffertekst).
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const FIL = 'hemmelig-nokkel';
let nokkel = null;

/** Nøkkelen (32 byte). Leses eller lages første gang den trengs, så tester og kopier uten hemmeligheter aldri skriver fila. */
function hentNokkel() {
  if (nokkel) return nokkel;
  const dir = resolve(process.env.DATA_DIR || 'data');
  const sti = join(dir, FIL);
  try {
    const k = Buffer.from(readFileSync(sti, 'utf8').trim(), 'base64');
    if (k.length === 32) return (nokkel = k);
  } catch { /* finnes ikke ennå */ }
  mkdirSync(dir, { recursive: true });
  const k = randomBytes(32);
  try { writeFileSync(sti, k.toString('base64') + '\n', { mode: 0o600, flag: 'wx' }); }
  catch (e) { if (e.code === 'EEXIST') { nokkel = null; return hentNokkelFraFil(sti); } throw e; }
  return (nokkel = k);
}
function hentNokkelFraFil(sti) {
  const k = Buffer.from(readFileSync(sti, 'utf8').trim(), 'base64');
  if (k.length !== 32) throw new Error(`${FIL} i datamappen er ødelagt`);
  return (nokkel = k);
}

/** Krypterer en tekst. → «v1:…» */
export function forsegl(tekst) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', hentNokkel(), iv);
  const ut = Buffer.concat([c.update(String(tekst), 'utf8'), c.final()]);
  return 'v1:' + Buffer.concat([iv, c.getAuthTag(), ut]).toString('base64');
}

/** Dekrypterer det forsegl() laget. → teksten, eller null hvis den ikke kan leses (feil nøkkel eller ødelagt). */
export function apne(v) {
  if (typeof v !== 'string' || !v.startsWith('v1:')) return null;
  try {
    const b = Buffer.from(v.slice(3), 'base64');
    const d = createDecipheriv('aes-256-gcm', hentNokkel(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch { return null; }
}

/** Bare for testene: glem nøkkelen i minnet. */
export const _glemNokkel = () => { nokkel = null; };
