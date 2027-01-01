export const androidNavHoyde = 60;
export function androidLayout(width: number, height: number, left: number, right: number, deviceDetail: boolean) {
  // En mobil i liggende retning skal fortsatt ha flytende faner.
  const railWidth = !deviceDetail && Math.min(width, height) >= 600 ? 96 : 0;
  const contentWidth = Math.max(0, width - left - right - railWidth);
  return { railWidth, contentWidth, navHeight: deviceDetail || railWidth > 0 ? 0 : androidNavHoyde + 8 };
}

// Fire faner, en frittstående søkeknapp og plass til systemets tekstskalering.
export function faneVisning(width: number, fontScale: number) {
  const plass = Math.min(540, width) - androidNavHoyde - 8 - 12;
  if (plass < 3 * 48 + 48 + 64 * fontScale) return 'ikoner';
  return plass < 84 + 181 * fontScale ? 'kompakt' : 'tekst';
}

export function quickGrid(width: number, android: boolean, wide: boolean) {
  const rowsPer = wide ? 2 : 3;
  const gap = 6;
  // Med sidemeny gir vi bredden til flere omslag i stedet for høyere rader.
  const columns = android && wide ? Math.max(4, Math.round((width - 32 + gap) / 126)) : 3;
  const available = (width - 32 - gap * (columns - 1)) / columns;
  const tile = Math.max(1, Math.floor(Math.min(android ? 300 : wide ? 150 : 200, available)));
  return { columns, rowsPer, gap, tile, pageWidth: tile * columns + gap * (columns - 1) };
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

// Først må kontrollene være tilgjengelige, også når de fyller mer enn én skjerm.
// Omslaget flyttes inne i rullelisten, så vi må legge til rulleavstanden i y.
export function koOvergang(bredde: number, hoyde: number, spillerHoyde: number, storrelse: number, senterFraTopp: number, radHoyde: number) {
  const skille = Math.max(1, spillerHoyde, hoyde);
  const start = skille - Math.max(1, hoyde);
  // Køen følger spillerens underkant helt til den møter minispilleren.
  const koStopp = Math.max(start + 1, skille - radHoyde);
  // Omslagets nedre kant må aldri flyttes ned over sangtittelen.
  // I minispilleren ligger nedre kant 6 + 48 punkter under sikkerhetsområdet.
  const lengde = Math.max(1, Math.min(koStopp - start, hoyde * 0.68, senterFraTopp + storrelse / 2 - 54 - start));
  const slutt = start + lengde;
  return {
    skille, koStopp, start, lengde, slutt,
    x: 16 + 24 - bredde / 2,
    y: slutt + 6 + 24 - senterFraTopp,
    skala: 48 / Math.max(1, storrelse),
  };
}

// På åpen Fold er bredden målt innenfor sidemenyen. Bruk plassen til flere kort.
export function podkastKort(bredde: number, sidemeny: boolean, bred: boolean, ipad = false) {
  if (ipad) return { cardW: Math.min(231, bredde - 32), contW: Math.min(380, bredde - 48), size: 168 };
  if (!sidemeny) return {
    cardW: Math.round(Math.min(bred ? 320 : bredde * 0.62, 340)),
    contW: Math.round(Math.min(bred ? 420 : bredde - 56, 460)),
    size: bred ? 180 : 140,
  };
  const plass = bredde - 32;
  const kolonner = Math.max(2, Math.floor((plass + 14) / 222));
  return {
    cardW: Math.min(224, Math.floor((plass + 14) / kolonner) - 14),
    contW: Math.max(304, Math.min(360, Math.floor((plass - 20) / 2))),
    size: 140,
  };
}

// Et raskt, kort sveip skal aldri tømme køen.
export const FJERN_BREDDE = 108;
export function miniSveip(dx: number, dy: number, bredde: number, aapen: boolean) {
  if (Math.abs(dx) <= Math.abs(dy) * 1.5) return aapen ? 'vis' : 'lukk';
  if (dx > 0) return aapen && dx < 24 ? 'vis' : 'lukk';
  const avstand = -dx + (aapen ? FJERN_BREDDE : 0);
  if (-dx >= 64 && avstand >= bredde * 0.68) return 'fjern';
  return avstand >= FJERN_BREDDE / 2 ? 'vis' : 'lukk';
}

// Bredden er det som står igjen etter biblioteket og margene rundt spillerkortet.
export function nettspillerLayout(bredde: number, hoyderom: number) {
  const kant = bredde < 820 ? 16 : 40;
  const mellom = bredde < 820 ? 16 : 48;
  const plass = bredde - 2 * kant - mellom;
  const ko = Math.min(460, Math.max(300, Math.round(plass * 0.54)));
  const omslag = Math.min(plass - ko, Math.max(96, hoyderom), 640);
  return { kant, mellom, ko, omslag };
}

// Spilleren ligger oppå fanen. Markeringen må være synlig mens den sveipes ned.
export function androidBakSpiller(rute: string, forrige: string) {
  return rute === '/player' ? forrige : rute;
}

export function bibliotekRute(bredde: number, bred: boolean) {
  const kolonner = bred ? Math.max(5, Math.min(10, Math.floor((bredde - 20) / 212))) : 3;
  return Math.max(1, Math.floor((bredde - 32 - (kolonner - 1) * 12) / kolonner));
}

export function albumRutenett(bredde: number) {
  const plass = Math.max(1, bredde - 32);
  const gap = 16;
  const kolonner = Math.max(1, Math.round((plass + gap) / 196));
  return { gap, kolonner, size: Math.floor((plass + gap) / kolonner - gap) };
}

// På iPad kommer innrykket fra den øvre fanelinjen etter første layout.
export function sokTopp(inset: number, status: number, ipad: boolean) {
  return (ipad ? Math.max(inset, status + 64) : inset) + 6;
}

// Kapselen må ha plass til omslag, tittel og faste mellomrom i delt visning.
export function padSpillerLayout(width: number) {
  const bredde = Math.min(Math.max(width * 0.58, 600), 820, width - 40);
  return { bredde, kompakt: bredde < 520, smal: bredde < 350 };
}

export function androidAktivFane(path: string, treff: number) {
  return treff < 0 && (path === '/new' || path.startsWith('/genre')) ? 0 : treff;
}
