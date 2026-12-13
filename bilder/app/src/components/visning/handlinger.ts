import { Platform } from 'react-native';
import { api } from '../../api';
import { listFolders, moveIntoFolder, moveToLibrary, nyLaastMappe } from '../../avlukket';
import { toast } from '../../store';
import type { Asset, AssetDetail } from '../../types';
import { choose, confirm, prompt } from '../Dialog';
import { lokalKilde } from '../../redigering/kilde';

// Handlingene i «…»-menyen i visningen som ikke finnes i actions.ts: kopier bildet, flytt til eller ut av en låst mappe,
// endre dato og sted, og ikke vis en person.

/** Kopier bildet (mellomstørrelsen) til utklippstavlen. */
export async function kopierBilde(id: string) {
  try {
    if (Platform.OS === 'web') {
      const nav = globalThis.navigator as Navigator & { clipboard?: Clipboard };
      const CI = (globalThis as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem;
      if (!nav?.clipboard?.write || !CI) throw new Error('Nettleseren kan ikke kopiere bilder.');
      // Utklippstavlen tar bare PNG: tegn bildet om via en canvas.
      const png = new Promise<Blob>((resolve, reject) => {
        const img = new window.Image();
        img.onload = () => {
          const c = document.createElement('canvas');
          c.width = img.naturalWidth || img.width;
          c.height = img.naturalHeight || img.height;
          c.getContext('2d')?.drawImage(img, 0, 0);
          c.toBlob((b) => (b ? resolve(b) : reject(new Error('Kunne ikke kopiere bildet.'))), 'image/png');
        };
        img.onerror = () => reject(new Error('Kunne ikke hente bildet.'));
        img.src = api.fileUrl(id, 'preview');
      });
      await nav.clipboard.write([new CI({ 'image/png': png })]);
    } else {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const FS = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Clip = require('expo-clipboard') as typeof import('expo-clipboard');
      const fil = await lokalKilde(id, 'preview');
      const b64 = await FS.readAsStringAsync(fil, { encoding: FS.EncodingType.Base64 });
      await Clip.setImageAsync(b64);
    }
    toast('Bildet er kopiert');
  } catch (e) { toast((e as Error).message || 'Kunne ikke kopiere bildet.'); }
}

/** Flytt bildet til en låst mappe (eller en ny). Gir true hvis det ble flyttet (da forsvinner det fra biblioteket). */
export async function tilAvlukketMappe(id: string, fra?: string | null): Promise<boolean> {
  try {
    const mapper = (await listFolders()).filter((m) => m.id !== fra);
    const valg = await choose('Flytt til låst mappe', [
      ...mapper.map((m) => ({ value: m.id, label: m.name, icon: m.requireUnlock ? 'lock' as const : 'vault' as const })),
      { value: '__ny', label: 'Ny låst mappe …', icon: 'plus' as const },
    ], 'Bildet tas ut av biblioteket og vises bare i mappa.');
    if (!valg) return false;
    if (valg === '__ny') {
      const ny = await nyLaastMappe([id]);
      if (ny) toast(`Flyttet til «${ny.name}»`);
      return Boolean(ny);
    }
    await moveIntoFolder(valg, [id]);
    toast(`Flyttet til «${mapper.find((m) => m.id === valg)?.name ?? 'mappa'}»`);
    return true;
  } catch (e) { toast((e as Error).message); return false; }
}

/** «Flytt ut»: tilbake til biblioteket fra den låste mappa. */
export async function utAvLaastMappe(id: string, mappe: string): Promise<boolean> {
  try {
    await moveToLibrary(mappe, [id]);
    toast('Flyttet til biblioteket');
    return true;
  } catch (e) { toast((e as Error).message); return false; }
}

const to = (n: number) => String(n).padStart(2, '0');

/** «2026-11-19 12:01» fra en ISO-tid, i lokal tid. */
export function somLokalTekst(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${to(d.getMonth() + 1)}-${to(d.getDate())} ${to(d.getHours())}:${to(d.getMinutes())}`;
}

/** Endre dato og klokkeslett. Serveren lagrer klokkeslettet slik det skrives (lokal tid). */
export async function endreDato(a: Asset): Promise<boolean> {
  const svar = await prompt('Dato og klokkeslett', { text: 'Skriv som 2026-11-19 12:01.', initial: somLokalTekst(a.takenAt), ok: 'Lagre' });
  if (!svar) return false;
  const m = svar.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2})[:.](\d{2}))?$/);
  if (!m) { toast('Skriv datoen som 2026-11-19 12:01.'); return false; }
  const tekst = `${m[1]}-${to(Number(m[2]))}-${to(Number(m[3]))}T${to(Number(m[4] ?? 12))}:${m[5] ?? '00'}:00`;
  if (Number.isNaN(new Date(tekst).getTime())) { toast('Datoen finnes ikke.'); return false; }
  try { await api.updateAsset(a.id, { taken_at: tekst }); api.changed(); toast('Datoen er endret'); return true; } catch (e) { toast((e as Error).message); return false; }
}

/** Endre stedet (breddegrad, lengdegrad), eller fjern det. */
export async function endreSted(a: Asset): Promise<boolean> {
  const svar = await prompt('Sted', {
    text: 'Skriv breddegrad og lengdegrad, for eksempel 59.91, 10.75. La feltet stå tomt for å fjerne stedet.',
    initial: a.lat != null && a.lon != null ? `${a.lat.toFixed(5)}, ${a.lon.toFixed(5)}` : '', ok: 'Lagre',
  });
  if (svar === null) return false;
  try {
    if (!svar.trim()) {
      await api.updateAsset(a.id, { lat: null, lon: null });
      toast('Stedet er fjernet');
    } else {
      const m = svar.trim().match(/^(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)$/);
      if (!m) { toast('Skriv to tall, for eksempel 59.91, 10.75.'); return false; }
      const lat = Number(m[1].replace(',', '.'));
      const lon = Number(m[2].replace(',', '.'));
      if (Math.abs(lat) > 90 || Math.abs(lon) > 180) { toast('Posisjonen finnes ikke.'); return false; }
      await api.updateAsset(a.id, { lat, lon });
      toast('Stedet er endret');
    }
    api.changed();
    return true;
  } catch (e) { toast((e as Error).message); return false; }
}

/** Personene som er gjenkjent i bildet (med navn eller uten). */
export function personerIBildet(d: AssetDetail | null): { id: string; navn: string }[] {
  const sett = new Map<string, string>();
  for (const f of d?.faces ?? []) if (f.personId && !sett.has(f.personId)) sett.set(f.personId, f.personName || 'Uten navn');
  return [...sett].map(([id, navn]) => ({ id, navn }));
}

/** Skjul en person i Personer (og i søk), som i Bibliotek → Personer → Skjul. */
export async function ikkeVisPerson(d: AssetDetail | null): Promise<boolean> {
  const p = personerIBildet(d);
  if (!p.length) return false;
  const id = p.length === 1 ? p[0].id : await choose('Ikke vis denne personen', p.map((x) => ({ value: x.id, label: x.navn, icon: 'person' as const })));
  if (!id) return false;
  const navn = p.find((x) => x.id === id)?.navn ?? 'personen';
  if (!(await confirm(`Ikke vis ${navn}?`, 'Personen skjules i Personer. Du kan vise den igjen derfra.', { ok: 'Ikke vis' }))) return false;
  try { await api.updatePerson(id, { is_hidden: true }); toast(`${navn} vises ikke lenger`); return true; } catch (e) { toast((e as Error).message); return false; }
}
