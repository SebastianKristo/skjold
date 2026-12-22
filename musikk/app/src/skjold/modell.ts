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
  const tekst = [modell, navn].join(' ');
  if (/\b(?:nest|google home)\s*hub\b/i.test(tekst)) return 'nestHub';
  if (/\b(?:air\s*port[ _-]*express|airport10,115|a1392)\b/i.test(tekst)) return 'airport';
  if (/\bchromecast\s*audio\b/i.test(tekst)) return 'castAudio';
  if (/\bchromecast\b/i.test(tekst)) return /google tv/i.test(tekst) ? 'castTV' : 'cast';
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

type Enhet = { kind: string; name: string; model?: string };

export function merke(o: Enhet) {
  const modell = spillerModell(o.kind, o.model, o.name);
  switch (modell) {
    case 'airport': return 'Apple';
    case 'nestHub': case 'cast': case 'castTV': case 'castAudio': return 'Google';
    case 'rn602': return 'Yamaha';
    case 'symfoniskLampe': return 'Sonos';
    case 'argon': return 'Argon';
    case 'sbRadio': case 'sbTouch': case 'sbBoom': return 'Squeezebox';
  }
  const tekst = [o.model, o.name].join(' ');
  if (/\b(sonos|symfonisk)\b/i.test(tekst)) return 'Sonos';
  if (/\byamaha\b/i.test(tekst)) return 'Yamaha';
  if (/\b(homepod|apple tv)\b/i.test(tekst)) return 'Apple';
  if (/\b(google|nest mini|nest audio)\b/i.test(tekst)) return 'Google';
  if (o.kind === 'skjold') return 'Skjold';
  return o.kind === 'squeezebox' ? 'Squeezebox' : 'Andre';
}

export function tilkobling(o: Enhet) {
  return o.kind === 'chromecast' ? 'Google Cast' : o.kind === 'dlna' ? 'UPnP / DLNA' : 'Lyrion';
}

export function grupper<T extends Enhet>(liste: T[], etterMerke: boolean) {
  const resultat = new Map<string, T[]>();
  for (const o of liste) {
    const felt = etterMerke ? merke(o) : tilkobling(o);
    const gruppe = resultat.get(felt) ?? [];
    gruppe.push(o);
    resultat.set(felt, gruppe);
  }
  const orden = ['Squeezebox', 'Argon', 'Google', 'Apple', 'Sonos', 'Yamaha', 'Skjold', 'Andre', 'Lyrion', 'UPnP / DLNA', 'Google Cast'];
  return [...resultat].sort(([a], [b]) => orden.indexOf(a) - orden.indexOf(b));
}
