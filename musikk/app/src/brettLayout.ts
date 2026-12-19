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

export function panelRom<T extends { vert: string; status?: { pa: boolean; spiller: boolean; tittel?: string } }>(
  bredde: number, ipad: boolean, rom: T[], valgt: string,
): T | undefined {
  if (!ipad || bredde < 820) return;
  return rom.find(r => r.vert === valgt)
    ?? rom.find(r => r.status?.pa && r.status.spiller)
    ?? rom.find(r => r.status?.pa && r.status.tittel)
    ?? rom.find(r => r.status?.pa) ?? rom.find(r => r.status) ?? rom[0];
}

// Høyden mellom toppknappene og sikkerhetsområdet under spilleren.
export function podkastOmslag(maks: number, plass: number, kontroller: number) {
  // Behold minst et lite omslag. Spilleren kan rulle ved svært stor tekst.
  return Math.min(maks, Math.max(96, Math.floor(plass - kontroller - 24)));
}
