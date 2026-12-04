// Temamusikk på detaljsidene til serier, sesonger, episoder og filmer: henter temasangen (docs/API.md «Temamusikk») og gir den
// til den felles lydspilleren i player/themeMusic.ts. Stopper når en video eller «Se sammen» starter.
import { useEffect, useState } from 'react';
import { api } from '../../api/endpoints';
import type { ItemDetail, ThemeInfo } from '../../api/types';
import { Icon } from '../../components/Icon';
import { usePlayerHost } from '../../player/PlayerHost';
import { holdTheme, playThemeNow, releaseTheme, setThemeMuted, setThemeSuspended, useThemeSnapshot, wantTheme } from '../../player/themeMusic';
import { useActiveParty } from '../../party/store';
import { useWebPrefs } from '../../utils/webPrefs';

const NONE: ThemeInfo = { available: false };
const cache = new Map<string, { at: number; p: Promise<ThemeInfo> }>();

/** Temainfo per element, husket i to minutter (serverens svar er også mellomlagret). */
function themeFor(itemId: string): Promise<ThemeInfo> {
  const hit = cache.get(itemId);
  if (hit && Date.now() - hit.at < 120_000) return hit.p;
  // Ingen temamusikk er aldri en feil: alt som går galt blir «ingen sang»
  const p = api.theme(itemId).catch(() => NONE);
  cache.set(itemId, { at: Date.now(), p });
  if (cache.size > 500) cache.clear();
  return p;
}

// Episodesidene spiller seriens sang (eierens ønske 4.12.2026)
const eligible = (item: ItemDetail) => item.type === 'show' || item.type === 'season' || item.type === 'episode' || item.type === 'movie';

/** Spiller temasangen mens siden er åpen. Returnerer temainfo (null mens den hentes). */
export function useThemeMusic(item: ItemDetail): ThemeInfo | null {
  const prefs = useWebPrefs();
  const { session } = usePlayerHost();
  const party = useActiveParty();
  const [info, setInfo] = useState<ThemeInfo | null>(null);
  const on = eligible(item) && prefs.themeMusic;
  // Serien eller filmen siden (trolig) hører til – så sangen ikke tones ut mens temainfo hentes
  const guess = item.type === 'season' || item.type === 'episode' ? item.showId : item.id;

  // Spilleren (også minispilleren) eller et «Se sammen»-rom bruker lyden
  useEffect(() => {
    setThemeSuspended(!!session || !!party);
  }, [session, party]);

  useEffect(() => {
    if (!on) {
      setInfo(NONE);
      return;
    }
    holdTheme(guess);
    let alive = true;
    let owner: string | null = null;
    void themeFor(item.id).then((t) => {
      if (!alive) return;
      setInfo(t);
      if (t.available && t.url && t.ownerId) {
        owner = t.ownerId;
        wantTheme(t.ownerId, t.url);
      } else if (guess) releaseTheme(guess);
    });
    return () => {
      alive = false;
      releaseTheme(owner ?? guess ?? '');
    };
  }, [item.id, on, guess]);

  return on ? info : NONE;
}

/** Høyttalerknappen ved siden av handlingsknappene: demp/slå på for økten, eller start når nettleseren stoppet lyden. */
export function ThemeMusicButton({ info }: { info: ThemeInfo | null }) {
  const snap = useThemeSnapshot();
  if (!info?.available || !info.ownerId) return null;
  const mine = snap.ownerId === info.ownerId;
  const playing = mine && !snap.muted && (snap.status === 'playing' || snap.status === 'waiting');
  const blocked = mine && !snap.muted && snap.status === 'blocked';
  const label = playing ? 'Slå av temamusikk' : blocked ? 'Spill av temamusikk' : 'Slå på temamusikk';
  const click = () => {
    if (playing) setThemeMuted(true);
    else if (snap.muted) setThemeMuted(false);
    else playThemeNow();
  };
  return (
    <button
      type="button"
      className={`dbtn theme-btn ${playing ? 'is-playing' : ''} ${blocked ? 'is-blocked' : ''}`}
      onClick={click}
      aria-label={label}
      aria-pressed={playing}
      title={info.title ? `${label} – ${info.title}` : label}
      data-nav
    >
      <Icon name={playing ? 'volume' : blocked ? 'music' : 'mute'} size={21} />
      {playing && (
        <span className="theme-btn__bars" aria-hidden>
          <span />
          <span />
          <span />
        </span>
      )}
    </button>
  );
}
