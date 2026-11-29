import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/** Høyden på tastaturet (0 når det er skjult). Brukes på Android, der vinduet ikke krymper selv med kant-til-kant-visning. */
export function useKeyboardHeight(enabled = Platform.OS === 'android') {
  const [h, setH] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const a = Keyboard.addListener('keyboardDidShow', (e) => setH(e.endCoordinates.height));
    const b = Keyboard.addListener('keyboardDidHide', () => setH(0));
    return () => { a.remove(); b.remove(); };
  }, [enabled]);
  return h;
}
