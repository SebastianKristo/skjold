/** Bare køen i denne runden teller. Et Live-bilde kan ha to overføringer,
 * så behold høyeste fremdrift inntil serveren bekrefter hele bildet. */
export function ringAndel(antall: number, igjen: number, fil: number, forrige: number) {
  if (antall <= 0) return 0;
  if (igjen <= 0) return 1;
  return Math.max(forrige, (antall - igjen + Math.min(0.98, Math.max(0, fil))) / antall);
}
