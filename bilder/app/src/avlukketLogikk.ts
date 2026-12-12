// Ren logikk for avlukkede mapper og «Importer fra Immich til en annen bruker» (uten React Native, så den kan testes
// med Node). Skjermene ligger i app/(tabs)/(bibliotek)/mappe/[id].tsx og admin/immich.tsx.

type Raw = Record<string, unknown>;

/** En avlukket mappe slik lista og mappe-skjermen bruker den. */
export interface PrivateFolder {
  id: string;
  name: string;
  /** «Krev Face ID/PIN for å åpne». */
  requireUnlock: boolean;
  /** Mappa har en egen PIN-kode (til web, og når telefonen ikke har Face ID). */
  hasPin: boolean;
  count: number;
  /** Omslaget. Tomt for låste mapper, så ingenting synes før mappa er åpnet. */
  coverId: string | null;
}

export function folderFrom(r: Raw): PrivateFolder {
  return {
    id: String(r.id ?? ''),
    name: String(r.name ?? ''),
    requireUnlock: r.require_unlock === true,
    hasPin: r.has_pin === true,
    count: Number(r.asset_count ?? 0) || 0,
    coverId: typeof r.cover_asset_id === 'string' ? r.cover_asset_id : null,
  };
}

/** «12 bilder · låst med Face ID/PIN». */
export function folderSubtitle(f: Pick<PrivateFolder, 'count' | 'requireUnlock'>): string {
  const n = `${f.count} ${f.count === 1 ? 'bilde' : 'bilder'}`;
  return f.requireUnlock ? `${n} · låst` : `${n} · vises bare her`;
}

export type UnlockMethod = 'biometri' | 'pin' | 'passord' | 'ny-pin';

/**
 * Hvordan mappa låses opp, i rekkefølgen de prøves. Serveren gir innholdet bare mot en opplåsingsnøkkel, som den gir
 * etter riktig PIN-kode eller passord. På telefonen huskes PIN-koden i nøkkelringen bak Face ID / Touch ID
 * (`biometri`), så Face ID er nok når mappa har en PIN-kode. Ellers PIN-koden, eller passordet til kontoen. Har
 * verken mappa PIN-kode eller kontoen passord (Skjold-innlogging), må brukeren lage en PIN-kode først (`ny-pin`).
 */
export function unlockMethods(o: { platform: string; biometrics: boolean; hasPin: boolean; hasPassword?: boolean }): UnlockMethod[] {
  const out: UnlockMethod[] = [];
  if (o.platform !== 'web' && o.biometrics && o.hasPin) out.push('biometri');
  if (o.hasPin) out.push('pin');
  else out.push(o.hasPassword === false ? 'ny-pin' : 'passord');
  return out;
}

/** Hvor lenge en mappe er åpen etter opplåsing (så man kan bla og åpne bilder uten å låse opp hver gang). */
export const UNLOCK_MS = 5 * 60_000;

/**
 * Husker hvilke mapper som er låst opp, og opplåsingsnøkkelen fra serveren. Ny opplåsing trengs etter `UNLOCK_MS`
 * (serverens nøkkel varer litt lenger), eller når appen går i bakgrunnen.
 */
export class UnlockMemory {
  private open = new Map<string, { at: number; key: string | null }>();
  unlock(id: string, key: string | null = null, now = Date.now()) { this.open.set(id, { at: now, key }); }
  isOpen(id: string, now = Date.now()): boolean {
    const t = this.open.get(id);
    return t !== undefined && now - t.at < UNLOCK_MS;
  }
  /** Nøklene til mappene som er åpne nå (sendes som `X-Mappe-Nokkel`, eller `?mk=` på bildeadressene på web). */
  keys(now = Date.now()): string[] {
    const out: string[] = [];
    for (const [id, v] of this.open) {
      if (now - v.at >= UNLOCK_MS) this.open.delete(id);
      else if (v.key) out.push(v.key);
    }
    return out;
  }
  lock(id: string) { this.open.delete(id); }
  lockAll() { this.open.clear(); }
}

/** Mappene som er låst opp i appen nå (api.ts sender nøklene med). */
export const unlocked = new UnlockMemory();

/** Valget i admin: hvor bildene fra Immich-brukeren skal. */
export type DestChoice =
  | { kind: 'library' }
  | { kind: 'album'; albumId?: string; albumName?: string }
  | { kind: 'folder'; folderId?: string; folderName?: string; requireUnlock?: boolean };

export interface ImportPlan {
  immichId: string;
  userId: string;
  dest: DestChoice;
  /** Samme fil finnes i biblioteket: «flytt til mappa» eller «hopp over». */
  onDuplicate: 'move' | 'skip';
}

/** Hva som mangler før importen kan starte (null = klar). */
export function planProblem(p: Partial<ImportPlan>): string | null {
  if (!p.immichId) return 'Velg Immich-brukeren bildene skal hentes fra';
  if (!p.userId) return 'Velg hvem bildene skal høre til';
  const d = p.dest;
  if (!d) return 'Velg hvor bildene skal';
  if (d.kind === 'album' && !d.albumId && !d.albumName?.trim()) return 'Velg et album eller gi det nye albumet et navn';
  if (d.kind === 'folder' && !d.folderId && !d.folderName?.trim()) return 'Velg en mappe eller gi den nye mappa et navn, f.eks. «Runes bilder»';
  return null;
}

/** Kroppen til POST /api/admin/immich/imports. */
export function importBody(p: ImportPlan, opts: Record<string, unknown> = {}) {
  const d = p.dest;
  const dest =
    d.kind === 'album' ? (d.albumId ? { kind: 'album', album_id: d.albumId } : { kind: 'album', album_name: d.albumName?.trim() })
    : d.kind === 'folder' ? (d.folderId ? { kind: 'folder', folder_id: d.folderId } : { kind: 'folder', folder_name: d.folderName?.trim(), require_unlock: Boolean(d.requireUnlock) })
    : { kind: 'library' };
  return { ...opts, immich_id: p.immichId, user_id: p.userId, dest, on_duplicate: d.kind === 'folder' ? p.onDuplicate : 'skip', albums: false };
}

/** «Avlukket mappe «Runes bilder»», «Album «Fra Rune»», «Biblioteket». */
export function destLabel(d: { kind?: string; name?: string | null } | null | undefined): string {
  if (!d || !d.kind || d.kind === 'library') return 'Biblioteket';
  const n = d.name ? ` «${d.name}»` : '';
  return d.kind === 'folder' ? `Avlukket mappe${n}` : `Album${n}`;
}
