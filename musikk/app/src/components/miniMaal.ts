import type { ComponentRef } from 'react';
import type { View } from 'react-native';
import { synligMini, type MiniRamme } from '../lukkSpiller';

const visninger = new Set<ComponentRef<typeof View>>();

export function registrerMini(view: ComponentRef<typeof View> | null) {
  if (!view) return;
  visninger.add(view);
  return () => { visninger.delete(view); };
}

export function maalMini(width: number, height: number, sett: (r: MiniRamme) => void) {
  for (const v of visninger) {
    v.measureInWindow((x, y, w, h) => {
      if (visninger.has(v) && synligMini({ x, y, w, h }, width, height)) sett({ x, y, w, h });
    });
  }
}
