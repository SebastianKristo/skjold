// Ren logikk for avlukkede mapper og «Importer fra Immich til en annen bruker» (uten React Native, så den kan testes
// med Node). Skjermene ligger i app/(tabs)/(bibliotek)/mappe/[id].tsx og admin/immich.tsx.

type Raw = Record<string, unknown>;

/** En avlukket mappe slik lista og mappe-skjermen bruker den. */
export interface PrivateFolder {
  id: string;
  name: string;
  /** «Krev Face ID/PIN for å åpne». */
  requireUnlock: boolean;
  /** Mappa har en egen kode (PIN-kode eller passord; til web, og når telefonen ikke har Face ID). */
  hasPin: boolean;
  /** Hva koden er: 'pin' (sifre) eller 'password'. null = ingen egen kode (passordet til kontoen brukes). */
  lockType: KodeType | null;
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
    lockType: r.lock_type === 'password' ? 'password' : r.has_pin === true ? 'pin' : null,
    count: Number(r.asset_count ?? 0) || 0,
    coverId: typeof r.cover_asset_id === 'string' ? r.cover_asset_id : null,
  };
}

/** «12 bilder · låst med passord» / «… · låst med PIN-kode» / «… · vises bare her». */
export function folderSubtitle(f: Pick<PrivateFolder, 'count' | 'requireUnlock'> & { lockType?: KodeType | null }): string {
  const n = `${f.count} ${f.count === 1 ? 'bilde' : 'bilder'}`;
  if (!f.requireUnlock) return `${n} · vises bare her`;
  return f.lockType === 'password' ? `${n} · låst med passord` : f.lockType === 'pin' ? `${n} · låst med PIN-kode` : `${n} · låst`;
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

/** Valgene for «Hold åpen» i opplåsingsarket (minutter). Serveren gir nøkler på høyst 15 minutter. */
export const HOLD_APEN = [1, 5, 15] as const;

export type KodeType = 'pin' | 'password';

/** Er koden en PIN-kode (4–8 sifre)? Ellers et passord. */
export const gjettKodeType = (kode: string): KodeType => (/^\d{4,8}$/.test(kode) ? 'pin' : 'password');

/**
 * Hva er galt med den nye koden (samme krav som serveren)? null = god nok. `gjenta` er feltet «Skriv den igjen».
 */
export function kodeProblem(type: KodeType, kode: string, gjenta?: string): string | null {
  if (type === 'pin' && !/^\d{4,8}$/.test(kode)) return 'PIN-koden må være 4 til 8 sifre.';
  if (type === 'password' && kode.trim().length < 6) return 'Passordet må ha minst 6 tegn.';
  if (type === 'password' && kode.length > 200) return 'Passordet kan ha høyst 200 tegn.';
  if (gjenta !== undefined && gjenta !== kode) return type === 'pin' ? 'PIN-kodene er ikke like.' : 'Passordene er ikke like.';
  return null;
}

/** Feilmeldingen under feltet når opplåsingen feiler (status og kroppen fra serveren). */
export function opplasingsfeil(status: number, data: { retry_after?: number; error?: string } | null | undefined, type: KodeType | 'konto'): string {
  if (status === 429) {
    const s = Number(data?.retry_after) || 0;
    const tid = s >= 90 ? `${Math.ceil(s / 60)} minutter` : `${Math.max(1, s)} sekunder`;
    return `For mange forsøk. Prøv igjen om ${tid}.`;
  }
  if (status === 401) return type === 'pin' ? 'Feil PIN-kode. Prøv igjen.' : type === 'konto' ? 'Feil passord til kontoen.' : 'Feil passord. Prøv igjen.';
  return data?.error || 'Kunne ikke låse opp mappa.';
}

/** «Åpen i 4 min» / «Åpen i under 1 min» (resten av tiden til mappa låses igjen). */
export function apenTekst(restMs: number): string {
  const m = Math.floor(restMs / 60_000);
  return m < 1 ? 'Åpen i under 1 min' : `Åpen i ${m} min`;
}

/**
 * Husker hvilke mapper som er låst opp, og opplåsingsnøkkelen fra serveren. Ny opplåsing trengs etter `UNLOCK_MS`
 * (serverens nøkkel varer litt lenger), eller når appen går i bakgrunnen.
 */
export class UnlockMemory {
  private open = new Map<string, { at: number; key: string | null; ms: number }>();
  private ls = new Set<() => void>();
  /** `ms`: hvor lenge mappa holdes åpen (standard `UNLOCK_MS`, valgt med «Hold åpen»). */
  unlock(id: string, key: string | null = null, now = Date.now(), ms = UNLOCK_MS) { this.open.set(id, { at: now, key, ms }); this.varsle(); }
  isOpen(id: string, now = Date.now()): boolean {
    const t = this.open.get(id);
    return t !== undefined && now - t.at < t.ms;
  }
  /** Millisekunder til mappa låses igjen (0 = låst). */
  rest(id: string, now = Date.now()): number {
    const t = this.open.get(id);
    return t ? Math.max(0, t.at + t.ms - now) : 0;
  }
  /** Mappene som er åpne nå. */
  apne(now = Date.now()): string[] { return [...this.open.keys()].filter((id) => this.isOpen(id, now)); }
  /** Si fra når noe låses eller åpnes (skjermene viser låsen igjen). */
  abonner(l: () => void) { this.ls.add(l); return () => { this.ls.delete(l); }; }
  private varsle() { this.ls.forEach((l) => l()); }
  /** Nøklene til mappene som er åpne nå (sendes som `X-Mappe-Nokkel`, eller `?mk=` på bildeadressene på web). */
  keys(now = Date.now()): string[] {
    const out: string[] = [];
    for (const [id, v] of this.open) {
      if (now - v.at >= v.ms) this.open.delete(id);
      else if (v.key) out.push(v.key);
    }
    return out;
  }
  lock(id: string) { if (this.open.delete(id)) this.varsle(); }
  lockAll() { if (this.open.size) { this.open.clear(); this.varsle(); } }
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
  if (d.kind === 'folder' && !d.folderId && !d.folderName?.trim()) return 'Velg en mappe eller gi den nye mappa et navn, f.eks. «Tronds bilder»';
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

/** «Avlukket mappe «Tronds bilder»», «Album «Fra Trond»», «Biblioteket». */
export function destLabel(d: { kind?: string; name?: string | null } | null | undefined): string {
  if (!d || !d.kind || d.kind === 'library') return 'Biblioteket';
  const n = d.name ? ` «${d.name}»` : '';
  return d.kind === 'folder' ? `Avlukket mappe${n}` : `Album${n}`;
}
