// Bytter ikonet på hjemskjermen (iOS/Android) eller i Dock (Mac-appen).
// Interne ikonnavn i iOS-/Android-prosjektet. Beholdes uendret for eksisterende installasjoner;
// bildene bak dem er Skjold-variantene Lys (a), Mørk (b) og Gull (c).
const NAMES = { a: 'Ark', b: 'Krystall', c: 'Marg' };

// pad: andel tom kant rundt flisen. Dock-ikoner på Mac har flisen på 824 av 1024 px (som build/icon.png).
async function svgToPng(svg, size = 512, pad = 0) {
  const img = new Image();
  img.src = 'data:image/svg+xml,' + encodeURIComponent(svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'));
  await img.decode();
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), o = Math.round(size * pad), t = size - 2 * o;
  if (pad) { g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = size * .03; g.shadowOffsetY = size * .01; }
  g.drawImage(img, o, o, t, t);
  return c.toDataURL('image/png');
}

// fromUser: false ved oppstart (Mac nullstiller Dock-ikonet ved hver start; mobil husker selv)
export async function applyNativeIcon(k, svg, fromUser) {
  const name = NAMES[k] || 'Krystall';
  try {
    if (window.Capacitor?.isNativePlatform?.()) {
      if (!fromUser) return;
      const { AppIcon } = await import('@capacitor-community/app-icon');
      if (!(await AppIcon.isSupported()).value) return 'unsupported';
      await AppIcon.change({ name, suppressNotification: true, disable: Object.values(NAMES).filter(n => n !== name) });
      return 'changed';
    }
    if (window.margDesktop?.setDockIcon && svg) { window.margDesktop.setDockIcon(await svgToPng(svg, 512, 100 / 1024)); return 'changed'; }
  } catch (e) { console.warn('Appikon', e); return 'failed'; }
}
