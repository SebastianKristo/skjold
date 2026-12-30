import { useRef, type ReactNode } from 'react';
import { usePresence } from '../utils/hooks';

/**
 * Lar innholdet bli stående mens det går ut (150 ms), også når dataene det viste er borte: det som sist ble
 * tegnet, vises til animasjonen er ferdig. Selve boksen tar ingen plass (display: contents); barnet toner ut
 * (`.linger.is-leaving > *` i motion.css) og tar ikke imot trykk. Skriv `<Linger show={x}>{x && …}</Linger>`.
 */
export function Linger({ show, children }: { show: boolean; children: ReactNode }) {
  const { shown, leaving } = usePresence(show);
  const last = useRef<ReactNode>(null);
  if (show) last.current = children;
  if (!shown) {
    last.current = null;
    return null;
  }
  return (
    <div className={`linger ${leaving ? 'is-leaving' : ''}`} aria-hidden={leaving || undefined}>
      {show ? children : last.current}
    </div>
  );
}
