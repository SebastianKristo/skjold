// Web: «Last opp» åpner filvelgeren med en gang. Opplastingen går i bakgrunnen med en liten fremdriftsboks nederst til
// høyre, så du kan fortsette å se på bildene. Filer kan også slippes rett på vinduet.
import { lesSlipp } from './slipp';
import { Sha1 } from '../sha1';
import { useState, useEffect, useSyncExternalStore } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { api } from '../api';
import { Icon } from '../components/Icon';
import { Progress, T } from '../components/ui';
import { Pressable } from '../components/Trykk';
import { plural } from '../format';
import { toast } from '../store';
import { colors, space } from '../theme';

export type Opplasting = { total: number; done: number; skipped: number; current: string | null; error: string | null; ferdig: boolean };

let tilstand: Opplasting | null = null;
const lyttere = new Set<() => void>();
const sett = (t: Opplasting | null) => { tilstand = t; lyttere.forEach((l) => l()); };
const oppdater = (p: Partial<Opplasting>) => tilstand && sett({ ...tilstand, ...p });

export function useOpplasting() {
  return useSyncExternalStore((l) => { lyttere.add(l); return () => lyttere.delete(l); }, () => tilstand, () => tilstand);
}

/** Bare bilder og videoer blir med (det som slippes på vinduet kan være hva som helst). */
export const erMedie = (f: { type: string; name: string }) =>
  /^(image|video)\//.test(f.type) || /\.(heic|heif|dng|cr2|cr3|nef|arw|raf|orf|rw2)$/i.test(f.name);

/** Åpner filvelgeren og laster opp det som velges. */
export function velgOgLastOpp(mappe = false) {
  if (Platform.OS !== 'web') return;
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  if (mappe === true) input.webkitdirectory = true;
  const owner = api.user?.id, server = api.serverUrl;
  input.accept = 'image/*,video/*';
  input.onchange = () => owner === api.user?.id && server === api.serverUrl && void lastOpp([...(input.files ?? [])]);
  input.click();
}

export async function lastOpp(alle: File[]) {
  const files = alle.filter(erMedie);
  if (!files.length) { if (alle.length) toast('Bare bilder og videoer kan lastes opp'); return; }
  if (tilstand && !tilstand.ferdig) { toast('Vent til opplastingen som pågår er ferdig'); return; }
  sett({ total: files.length, done: 0, skipped: 0, current: null, error: null, ferdig: false });
  try {
    const owner = api.user?.id, server = api.serverUrl;
    const check = () => {
      if (api.user?.id !== owner || api.serverUrl !== server) throw new Error('Kontoen er endret.');
    };
    const sums: string[] = [];
    for (const f of files) {
      oppdater({ current: 'Kontrollerer ' + f.name });
      const hash = new Sha1();
      const chunk = 2 * 1024 * 1024;
      for (let start = 0; start < f.size; start += chunk) {
        check();
        hash.update(new Uint8Array(await f.slice(start, start + chunk).arrayBuffer()));
      }
      sums.push(hash.hex());
    }
    check();
    const existing = new Set<string>();
    // Serveren tar imot inntil 5000 kontrollsummer per kall.
    for (let offset = 0; offset < sums.length; offset += 5000) {
      check();
      for (const sum of await api.checkChecksums(sums.slice(offset, offset + 5000))) existing.add(sum);
    }
    let done = 0, skipped = 0;
    for (let i = 0; i < files.length; i++) {
      check();
      const f = files[i];
      if (existing.has(sums[i])) { skipped++; done++; oppdater({ done, skipped }); continue; }
      oppdater({ current: f.name });
      const form = new FormData();
      form.append('file', f, f.name);
      form.append('device_asset_id', `${f.name}-${f.size}-${f.lastModified}`);
      form.append('device_id', 'web');
      form.append('taken_at', new Date(f.lastModified).toISOString());
      form.append('checksum', sums[i]);
      const res = await fetch(`${api.serverUrl}/api/assets`, { method: 'POST', body: form, headers: api.authHeaders, credentials: 'include' });
      if (!res.ok) throw new Error(`${f.name}: serveren svarte ${res.status}.`);
      existing.add(sums[i]);
      done++;
      oppdater({ done });
    }
    oppdater({ current: null, ferdig: true });
    toast(`Lastet opp ${plural(done - skipped, 'fil', 'filer')}${skipped ? `, ${skipped} fantes fra før` : ''}`);
    api.changed();
    const completed = tilstand;
    setTimeout(() => { if (tilstand === completed) sett(null); }, 6000);
    return true;
  } catch (e) {
    oppdater({ error: (e as Error).message, current: null, ferdig: true });
  }
}

/** Fremdriftsboksen nederst til høyre, og slipp filer hvor som helst i vinduet. */
export function OpplastingStatus() {
  const t = useOpplasting();
  const [drag, setDrag] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const harFiler = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    const over = (e: DragEvent) => { if (harFiler(e)) { e.preventDefault(); setDrag(true); } };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setDrag(false); };
    window.addEventListener('dragleave', leave);
    const slipp = (e: DragEvent) => {
      if (!harFiler(e)) return;
      e.preventDefault();
      setDrag(false);
      if (document.getElementById('editor')) return;
      const owner = api.user?.id, server = api.serverUrl;
      void lesSlipp(e.dataTransfer!).then(files => {
        if (owner === api.user?.id && server === api.serverUrl) void lastOpp(files);
      }).catch(() => toast('Kunne ikke lese mappen. Prøv igjen.'));
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', slipp);
    return () => { window.removeEventListener('dragleave', leave); window.removeEventListener('dragover', over); window.removeEventListener('drop', slipp); };
  }, []);
  if (drag) return <div style={{position:'fixed',inset:12,zIndex:999,pointerEvents:'none',display:'grid',placeItems:'center',border:'3px dashed #ffb49f',borderRadius:32,background:'#131314db',color:'#ffb49f',font:'600 22px system-ui'}}>Slipp bilder og mapper her</div>;
  if (Platform.OS !== 'web' || !t) return null;
  return (
    <View style={s.boks} accessibilityRole="progressbar" accessibilityLabel={`Laster opp ${t.done} av ${t.total}`}>
      <View style={s.topp}>
        <Icon name={t.error ? 'info' : t.ferdig ? 'check' : 'upload'} size={18} color={t.error ? colors.danger : colors.accent} />
        <T size={14} weight="semibold" style={{ flex: 1 }}>{t.error ? 'Opplastingen stoppet' : t.ferdig ? 'Ferdig' : 'Laster opp'}</T>
        {t.ferdig ? (
          <Pressable onPress={() => sett(null)} accessibilityRole="button" accessibilityLabel="Lukk">
            <Icon name="close" size={18} color={colors.dim} />
          </Pressable>
        ) : null}
      </View>
      {!t.ferdig && <progress aria-label="Opplasting" style={{width:'100%',accentColor:'#ffb49f'}}/>}
      <Progress value={t.total ? t.done / t.total : 0} />
      <T size={12.5} mono color={colors.dim}>{t.done} av {t.total}{t.skipped ? `  ·  ${t.skipped} fantes fra før` : ''}</T>
      {t.current ? <T size={13} numberOfLines={1} color={colors.dim}>{t.current}</T> : null}
      {t.error ? <T size={13} color={colors.danger}>{t.error}</T> : null}
    </View>
  );
}

const s = StyleSheet.create({
  boks: {
    position: 'absolute', right: space.lg, bottom: space.lg, width: 320, maxWidth: '90%', padding: 16, gap: 10, borderRadius: 16,
    backgroundColor: colors.card2, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.lineStrong, zIndex: 50,
    shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 24, shadowOffset: { width: 0, height: 8 },
  },
  topp: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
