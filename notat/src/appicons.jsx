import React from 'react';
import { ICON_VARIANTS, iconInner, iconMotif } from './brand.mjs';

// Appikonene: Skjold Notat-ikonet (Skjold-boksen) i tre varianter. Standard (b) er hvit flis med svart kloss.
// Nøklene er de samme som før, så et lagret ikonvalg peker fortsatt på et gyldig ikon.
export const APP_ICONS = Object.fromEntries(Object.entries(ICON_VARIANTS).map(([k, v]) => [k, v.label]));

export function AppIcon({ variant = 'b', size = 30 }) {
  const v = ICON_VARIANTS[variant] || ICON_VARIANTS.b;
  return <svg width={size} height={size} viewBox="0 0 1024 1024" style={{ display: 'block', flex: 'none' }} aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: iconInner(variant) + iconMotif(v) }} />;
}
