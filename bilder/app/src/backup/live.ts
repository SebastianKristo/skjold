// Levende bilder i backupen (ren logikk, uten React Native, så den kan testes).

export interface DeviceAsset { id: string; mediaType: string; mediaSubtypes?: string[]; modificationTime: number }

/** Live Photo på iPhone (bildet har en sammenkoblet video). */
export const isLivePhoto = (a: { mediaType: string; mediaSubtypes?: string[] }) => a.mediaType === 'photo' && Boolean(a.mediaSubtypes?.includes('livePhoto'));

/** Skal denne med i runden? Ny eller endret, eller et Live Photo der videoen ikke er lastet opp ennå. */
export function needsBackup(a: DeviceAsset, done: Record<string, number>, liveDone: Record<string, number>): boolean {
  if (done[a.id] !== a.modificationTime) return true;
  return isLivePhoto(a) && liveDone[a.id] !== a.modificationTime;
}
