import { useFarger } from '../tema';
import { useRef, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { scrollTick } from '../haptics';
import { T } from './ui';

// Bokstavlista langs høyre kant (som i Musikk-appen): trykk eller dra for å hoppe i lista.

export const LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZÆØÅ'.split('')];

/** Bokstaven et navn sorteres under: tall og tegn under «#». */
export function letterOf(name: string) {
  const c = name.trim().replace(/^the\s+/i, '').charAt(0).toUpperCase();
  if (LETTERS.includes(c)) return c;
  const base = c.normalize('NFD').charAt(0);
  return /[A-Z]/.test(base) ? base : '#';
}

export function AlphaIndex({ letters, onLetter, top = 0, bottom = 0 }: { letters: Set<string>; onLetter: (l: string) => void; top?: number; bottom?: number }) {
  const colors = useFarger();
  const box = useRef<ComponentRef<typeof View>>(null);
  const geo = useRef({ y: 0, h: 1 });
  const last = useRef('');
  const pick = (pageY: number) => {
    const i = Math.max(0, Math.min(LETTERS.length - 1, Math.floor(((pageY - geo.current.y) / geo.current.h) * LETTERS.length)));
    const l = LETTERS[i];
    if (l === last.current) return;
    last.current = l;
    if (letters.has(l)) { scrollTick(); onLetter(l); }
  };
  return (
    <View
      ref={box}
      style={[s.wrap, { top, bottom }]}
      onLayout={() => box.current?.measure((_x, _y, _w, h, _px, py) => { geo.current = { y: py, h: Math.max(1, h) }; })}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={(e) => { last.current = ''; box.current?.measure((_x, _y, _w, h, _px, py) => { geo.current = { y: py, h: Math.max(1, h) }; pick(e.nativeEvent.pageY); }); }}
      onResponderMove={(e) => pick(e.nativeEvent.pageY)}
      onResponderTerminationRequest={() => false}
      accessibilityLabel="Hopp til bokstav"
    >
      {LETTERS.map((l) => (
        <T key={l} size={11} weight="bold" color={letters.has(l) ? colors.accent : colors.textFaint} style={s.letter}>{l}</T>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', right: 2, bottom: 0, width: 22, justifyContent: 'center', alignItems: 'center', paddingVertical: 8 },
  letter: { lineHeight: 15, textAlign: 'center', width: 22 },
});
