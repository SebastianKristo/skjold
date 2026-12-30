import type { Preferences } from '../preferences.js';

type Settings = Pick<Preferences, 'subtitleMode' | 'subtitleLanguage' | 'subtitleFallbacks' | 'preferSDH'>;

// Both engines use the same language order. A forced track covers only selected dialogue.
export function chooseSubtitle<T extends { language: string | null; forced: boolean | number }>(
  tracks: T[],
  prefs: Settings,
  audio: string | null,
  rank: (track: T) => number
): T | null {
  const primary = prefs.subtitleLanguage;
  if (prefs.subtitleMode === 'off' || !primary) return null;
  const onlyForced = prefs.subtitleMode === 'forcedOnly' || (prefs.subtitleMode === 'auto' && audio === primary);
  for (const forced of onlyForced ? [true] : [false, true]) {
    for (const language of [primary, ...(prefs.subtitleFallbacks ?? [])]) {
      const matches = tracks.filter((t) => t.language === language && Boolean(t.forced) === forced);
      if (matches.length) return matches.sort((a, b) => rank(b) - rank(a))[0]!;
    }
  }
  return null;
}
