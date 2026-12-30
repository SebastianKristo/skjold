// Forrige innhold på Hjem og spillelistene, lagret på enheten, så appen har noe å vise med en gang den åpnes.
// Ligger i mellomlageret (systemet kan rydde det), uten innloggingsnøkkel, og slettes ved utlogging.
import { Platform } from 'react-native';
import type { Disk } from './sideLager';
import { helSide } from './utenServer';

type FS = typeof import('expo-file-system');
const fs: FS | null = Platform.OS === 'web' ? null : (() => { try { return require('expo-file-system') as FS; } catch { return null; } })();
const SIDER = ['home', 'playlists'];
const LENGST = 30 * 86_400_000;
const mappe = () => new fs!.Directory(fs!.Paths.cache, 'klang-sider');

/** Kontoen som er logget inn. Et sent svar fra en konto som er logget ut, skal ikke lagres. */
let gjelder = '';

/** `konto` skiller servere og brukere. `hemmelig` er innloggingsnøkkelen, som aldri skal havne i fila. */
export function sideDisk(konto: string, hemmelig: string): Disk | undefined {
  if (!fs) return undefined;
  gjelder = konto;
  return {
    har: (key) => SIDER.includes(key),
    les(key) {
      try {
        const f = new fs.File(mappe(), `${key}.json`);
        if (!f.exists) return undefined;
        const v = JSON.parse(f.textSync()) as { konto: string; tid: number; data: unknown };
        return v.konto === konto && Date.now() - v.tid < LENGST && helSide(key, v.data) ? v.data : undefined;
      } catch { return undefined; }
    },
    skriv(key, data) {
      // Etter at siden er tegnet, så skrivingen ikke merkes.
      setTimeout(() => {
        try {
          if (gjelder !== konto) return;
          const tekst = JSON.stringify({ konto, tid: Date.now(), data });
          if (hemmelig && tekst.includes(hemmelig)) return;
          const m = mappe();
          if (!m.exists) m.create({ intermediates: true, idempotent: true });
          new fs.File(m, `${key}.json`).write(tekst);
        } catch { /* full disk o.l.: neste oppstart henter fra serveren */ }
      }, 1500);
    },
  };
}

export function tomSideDisk() {
  gjelder = '';
  try { if (fs && mappe().exists) mappe().delete(); } catch { /* ingenting å slette */ }
}
