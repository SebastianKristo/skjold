// Levende bilder i visningen: når skal bevegelsen spilles? Ren logikk (uten React Native), så den kan testes.
//
//  - «LIVE» på (automatisk avspilling): én kort avspilling når bildet åpnes, så stillbildet igjen.
//  - «LIVE» av: bare stillbildet.
//  - Uansett: trykk og hold spiller bevegelsen så lenge du holder (om og om igjen), som i Apple Bilder.

export type LiveReason = 'open' | 'hold' | null;

export interface LiveState {
  /** Automatisk avspilling er på (huskes på enheten). */
  auto: boolean;
  /** Hvorfor videoen spiller nå, eller null for stillbildet. */
  playing: LiveReason;
}

export type LiveEvent =
  | { type: 'open' } // bildet vises (åpnet eller blafret til)
  | { type: 'holdStart' }
  | { type: 'holdEnd' }
  | { type: 'ended' } // videoen er ferdig
  | { type: 'toggle' } // LIVE-knappen
  | { type: 'close' }; // bildet vises ikke lenger

export function liveReducer(s: LiveState, e: LiveEvent): LiveState {
  switch (e.type) {
    case 'open':
      return { ...s, playing: s.auto ? 'open' : null };
    case 'holdStart':
      return { ...s, playing: 'hold' };
    case 'holdEnd':
      return { ...s, playing: s.playing === 'hold' ? null : s.playing };
    case 'ended':
      // Holder du fortsatt, spilles den igjen.
      return { ...s, playing: s.playing === 'hold' ? 'hold' : null };
    case 'toggle': {
      const auto = !s.auto;
      if (s.playing === 'hold') return { auto, playing: 'hold' };
      return { auto, playing: auto ? 'open' : null };
    }
    case 'close':
      return { ...s, playing: null };
  }
}

/** Skal videoen spille i løkke (mens du holder)? */
export const liveLoops = (s: LiveState) => s.playing === 'hold';
