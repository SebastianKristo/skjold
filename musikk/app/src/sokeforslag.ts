export function sokeforslag(tekst: string, treff: string[], historikk: string[]) {
  const normal = (s: string) => s.trim().toLocaleLowerCase('nb');
  const q = normal(tekst);
  const sett = new Set([q, '']);
  const svar: string[] = [];
  for (const navn of [...treff, ...historikk]) {
    if (!navn) continue;
    const key = normal(navn);
    if (sett.has(key) || !key.includes(q)) continue;
    sett.add(key);
    svar.push(navn.trim());
    if (svar.length === 6) break;
  }
  return svar;
}

export function flyttForslag(valgt: number, antall: number, ned: boolean) {
  if (!antall) return -1;
  if (valgt < 0) return ned ? 0 : antall - 1;
  return (valgt + (ned ? 1 : antall - 1)) % antall;
}
