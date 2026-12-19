// Bare modellfeltet bestemmer bildet. Romnavn som «Touch» sier ingenting om maskinvaren.
export const modeller = ['s1', 'touch', 'rost', 'node', 'generisk'] as const;
export type Modell = typeof modeller[number];

export function skjoldModell(produkt?: string): Modell | undefined {
  const kode = produkt?.trim().toLowerCase().replace(/^skjold\s+/, '');
  if (kode === 'røst') return 'rost';
  if (kode === 'core' || kode === 'generic') return 'generisk';
  return modeller.find(m => m === kode);
}

export function spillerModell(type: string, modell?: string, navn?: string) {
  if (/^r-?n/i.test(navn?.trim() ?? '') || /\br-?n602\b/i.test(modell ?? '')) return 'rn602';
  if ([modell, navn].some(v => /\bsymfonisk\s+(table\s*lamp|bordlampe)\b/i.test(v ?? ''))) return 'symfoniskLampe';
  if ([modell, navn].some(v => /\bargon(?:audio)?(?=[^a-z]|$)/i.test(v ?? ''))) return 'argon';
  const kode = modell?.trim().toLowerCase().replace(/^(logitech )?squeezebox\s+/, '');
  if (type === 'squeezebox') {
    if (kode === 'fab4' || kode === 'touch') return 'sbTouch';
    if (kode === 'baby' || kode === 'radio') return 'sbRadio';
    if (kode === 'boom') return 'sbBoom';
  }
  return /\b(receiver|avr)\b/i.test(modell ?? '') ? 'receiver' : 'hoyttaler';
}
