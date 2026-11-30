// Skjold Drive Lager: gjør en mappe på TrueNAS (eller en annen maskin) til en disk i Skjold Drive.
//
//   SKJOLD_DRIVE_URL   adressen til Drive, f.eks. https://drive.eksempel.no (påkrevd)
//   SKJOLD_DRIVE_KODE  koblingskoden fra Drive (Lagring → «Koble til en disk»). Trengs bare første gang.
//   DISK_NAVN          navnet disken får i Drive (valgfritt; standard er navnet du ga i Drive)
//   DISK_MAPPE         mappa som deles (standard /disk). Monter datasettet her.
//   CONFIG_DIR         der koblingen lagres (standard /config)
//   LESEBESKYTTET      true = Drive kan bare lese (standard false)
//   PAPIRKURV_DAGER    dager slettede filer ligger i .skjold-papirkurv på disken (standard 30)

import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Klient } from './klient.js';
import { Lager } from './lager.js';

const env = process.env;
const VERSJON = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const logg = (m) => console.log(`${new Date().toISOString()} ${m}`);

const url = env.SKJOLD_DRIVE_URL?.trim();
if (!url || !/^https?:\/\//.test(url)) {
  logg('Sett SKJOLD_DRIVE_URL til adressen til Skjold Drive, f.eks. https://drive.eksempel.no.');
  process.exit(1);
}
if (url.startsWith('http://') && !/^http:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.)/.test(url)) {
  logg('Advarsel: SKJOLD_DRIVE_URL bruker http:// over internett. Bruk https://, ellers kan andre lese filene underveis.');
}

const configDir = env.CONFIG_DIR || '/config';
mkdirSync(configDir, { recursive: true });
const lager = new Lager({ rot: env.DISK_MAPPE || '/disk', lesebeskyttet: env.LESEBESKYTTET === 'true', papirkurvDager: Number(env.PAPIRKURV_DAGER) || 30 });
try {
  await lager.init();
} catch (e) {
  logg(String(e?.message ?? e));
  process.exit(1);
}

const klient = new Klient({ driveUrl: url, kode: env.SKJOLD_DRIVE_KODE, navn: env.DISK_NAVN, configFil: join(configDir, 'lager.json'), lager, versjon: VERSJON, logg });
logg(`Skjold Drive Lager ${VERSJON}: deler ${lager.rot}${lager.lesebeskyttet ? ' (skrivebeskyttet)' : ''} med ${url}`);

// Papirkurven på disken tømmes for gamle filer én gang i døgnet.
const tøm = () => void lager.tømPapirkurv().then((n) => n && logg(`Tømte ${n} gamle elementer fra papirkurven`)).catch(() => undefined);
tøm();
setInterval(tøm, 24 * 3600_000).unref();

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { klient.stop(); setTimeout(() => process.exit(0), 500).unref(); });
await klient.start();
