// Bare modellfeltet bestemmer bildet. Romnavn som «Touch» sier ingenting om maskinvaren.
export const modeller = ['s1', 'touch', 'rost', 'node', 'generisk'] as const;
export type Modell = typeof modeller[number];

export function skjoldModell(produkt?: string): Modell | undefined {
  const kode = produkt?.trim().toLowerCase().replace(/^skjold\s+/, '');
  if (kode === 'røst') return 'rost';
  if (kode === 'core' || kode === 'generic') return 'generisk';
  return modeller.find(m => m === kode);
}

export function spillerModell(type: string, modell?: string) {
  const kode = modell?.trim().toLowerCase().replace(/^(logitech )?squeezebox\s+/, '');
  if (type === 'squeezebox') {
    if (kode === 'fab4' || kode === 'touch') return 'sbTouch';
    if (kode === 'baby' || kode === 'radio') return 'sbRadio';
    if (kode === 'boom') return 'sbBoom';
  }
  return /\b(receiver|avr)\b/i.test(modell ?? '') ? 'receiver' : 'hoyttaler';
}
