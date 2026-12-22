// En ny fane på /player har ingen tidligere side i appen.
export function lukkSpiller(nav: { canGoBack(): boolean; back(): void; replace(sti: '/'): void }) {
  if (nav.canGoBack()) nav.back();
  else nav.replace('/');
}

export function sveipNed(dx: number, dy: number, vedToppen: boolean) {
  return vedToppen && dy > 4 && dy > Math.abs(dx) * 1.4;
}

export function slippSpiller(dy: number, vy: number, hoyde: number) {
  return dy >= Math.min(108, hoyde * 0.15) || (dy > 24 && vy > 0.8);
}

export type MiniRamme = { x: number; y: number; w: number; h: number };

// Avvis gamle mål etter rotasjon og skjulte kopier av iOS-tilbehøret.
export function synligMini(r: MiniRamme, width: number, height: number) {
  return r.w >= 80 && r.h >= 24 && r.h <= 100 && r.x >= -1 && r.y > height / 2 &&
    r.x + r.w <= width + 1 && r.y + r.h <= height + 1;
}

// Flytt overkanten med fingeren. Ved slipp går den siste biten til baren
// mens underkanten trekkes opp. Innholdet beholder sin egen størrelse.
export function spillerRamme(width: number, height: number, bar: MiniRamme, dy: number, p: number) {
  'worklet';
  const y = Math.min(bar.y, Math.max(0, dy));
  return {
    left: bar.x * p, top: y + (bar.y - y) * p,
    width: width + (bar.w - width) * p, height: height + (bar.h - height) * p,
  };
}
