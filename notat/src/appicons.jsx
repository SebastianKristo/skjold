import React, { useId } from 'react';
import { ICON_VARIANTS, iconInner, iconMotif } from './brand.mjs';

// Appikonene: Skjold Notat-ikonet i tre fargevarianter. Mørk (b) er standard.
// Nøklene er de samme som før, så et lagret ikonvalg peker fortsatt på et gyldig ikon.
export const APP_ICONS = Object.fromEntries(Object.entries(ICON_VARIANTS).map(([k, v]) => [k, v.label]));

export function AppIcon({ variant = 'b', size = 30 }) {
  const v = ICON_VARIANTS[variant] || ICON_VARIANTS.b;
  // Gradientene og skyggen trenger id-er som er unike på siden (flere ikoner kan stå samtidig, f.eks. i innstillingene)
  const id = 'notat-ikon-' + useId().replace(/[^a-zA-Z0-9]/g, '') + '-';
  return <svg width={size} height={size} viewBox="0 0 1024 1024" style={{ display: 'block', flex: 'none' }} aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: iconInner(variant, { id }) + iconMotif(v, id) }} />;
}
