// Opplasting i biter for store filer (kontrakten: > 50 MB går via /api/uploads).

export const CHUNK_THRESHOLD = 50 * 1024 * 1024;
/** Brukes hvis serveren ikke sier noe om bitstørrelsen. */
export const DEFAULT_CHUNK = 8 * 1024 * 1024;

export function useChunks(size: number): boolean {
  return size > CHUNK_THRESHOLD;
}

/** Bitene som gjenstår fra `offset` (når opplastingen fortsetter etter et brudd). */
export function chunkPlan(size: number, chunkSize: number, offset = 0): { offset: number; length: number }[] {
  const cs = chunkSize > 0 ? chunkSize : DEFAULT_CHUNK;
  const out: { offset: number; length: number }[] = [];
  for (let o = Math.max(0, Math.min(offset, size)); o < size; o += cs) out.push({ offset: o, length: Math.min(cs, size - o) });
  return out;
}

/** Samlet fremdrift (0–1) når `done` byte er ferdige og `current` av neste bit er sendt. */
export function progressOf(size: number, done: number, current = 0): number {
  if (size <= 0) return 1;
  return Math.max(0, Math.min(1, (done + current) / size));
}
