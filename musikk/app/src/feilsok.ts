// Feilsøkingsloggen i appen: holder de siste hendelsene, også etter at appen har vært lukket.
// Se src/feilsoklogg.ts for reglene. Vises under «Feilsøking» nederst i Innstillinger.
import { AppState, Platform } from 'react-native';
import { lagLogg, lesLagret } from './feilsoklogg';

type FS = typeof import('expo-file-system');
const fs: FS | null = Platform.OS === 'web' ? null : (() => { try { return require('expo-file-system') as FS; } catch { return null; } })();
const fil = () => (fs ? new fs.File(fs.Paths.document, 'feilsok.json') : null);

export const feilsok = lagLogg();

let venter: ReturnType<typeof setTimeout> | null = null;
function lagre() {
  venter = null;
  try {
    const f = fil();
    if (!f) return;
    if (!f.exists) f.create();
    f.write(JSON.stringify(feilsok.les()));
  } catch { /* loggen er bare til hjelp: aldri la den stoppe appen */ }
}

/** Legg en hendelse i loggen. Lagres litt etter, og med en gang når appen forlates. */
export function logg(kilde: string, tekst: string) {
  feilsok.legg(kilde, tekst);
  if (!venter) venter = setTimeout(lagre, 1500);
}

export function tomLogg() {
  feilsok.tom();
  lagre();
}

let startet = false;
/** Hent forrige logg og følg med på om appen er framme eller i bakgrunnen. Trygt å kalle flere ganger. */
export function startFeilsok() {
  if (startet) return;
  startet = true;
  void (async () => {
    try {
      const f = fil();
      if (f?.exists) {
        const gamle = lesLagret(await f.text());
        feilsok.sett([...gamle, ...feilsok.les()]);
      }
    } catch { /* ingen tidligere logg */ }
    logg('app', `startet (${Platform.OS})`);
  })();
  AppState.addEventListener('change', (st) => {
    logg('app', st === 'active' ? 'framme' : st === 'background' ? 'i bakgrunnen' : String(st));
    if (st !== 'active') { if (venter) clearTimeout(venter); lagre(); }
  });
}
