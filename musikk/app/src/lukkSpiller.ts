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
