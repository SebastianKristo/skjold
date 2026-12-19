// Mål i logiske piksler. Sidemenyen og innholdet deler vindusbredden.
export function padPanel(width: number, open: boolean) {
  return open && width >= 760 ? Math.min(290, Math.round(width * 0.29)) : 0;
}

export function androidLayout(width: number, left: number, right: number, deviceDetail: boolean) {
  const railWidth = 96;
  const rail = !deviceDetail && width >= 600;
  return { rail, railWidth, contentWidth: width - left - right - (rail ? railWidth : 0) };
}

export function quickGrid(width: number, android: boolean, wide: boolean) {
  const compact = wide && !android;
  const rowsPer = compact ? 2 : 3;
  const gap = 6;
  // Hele piksler så avrunding aldri skyver tredje omslag utenfor siden.
  const tile = Math.max(1, Math.floor(Math.min(compact ? 150 : android ? 280 : 200, (width - 32 - gap * 2) / 3)));
  return { rowsPer, gap, tile, pageWidth: tile * 3 + gap * 2 };
}

// De delte rutene finnes i flere stabler. Velg fanens egen rot eksplisitt.
export function androidFaneSti(sti: string) {
  switch (sti) {
    case '/': return '/(home)';
    case '/library': return '/(library)/library';
    case '/podcasts': return '/(podcasts)/podcasts';
    case '/skjold': return '/(skjold)/skjold';
    case '/search': return '/(search)/search';
    case '/new': return '/(new)/new';
    default: return sti;
  }
}
