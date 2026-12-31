// Lagringsgrensen i Administrasjon: byte på serveren, gigabyte med norsk desimalkomma i feltet.

const GB = 1024 ** 3;

/** Korteste desimaltall som gir nøyaktig samme antall byte igjen (0,1 og ikke 0,09999999962747097). */
export function visKvote(byte: number | null | undefined): string {
  if (!byte) return '';
  for (let d = 0; d <= 12; d++) {
    const s = (byte / GB).toFixed(d);
    if (Math.round(Number(s) * GB) === byte) return s.replace('.', ',');
  }
  return String(byte / GB).replace('.', ',');
}

/** null = ingen grense (tomt felt), undefined = ugyldig. */
export function lesKvote(tekst: string): number | null | undefined {
  const s = tekst.trim().replace(',', '.');
  if (!s) return null;
  if (!/^\d+(?:\.\d+)?$/.test(s)) return undefined;
  const byte = Math.round(Number(s) * GB);
  return Number.isSafeInteger(byte) && byte > 0 ? byte : undefined;
}
