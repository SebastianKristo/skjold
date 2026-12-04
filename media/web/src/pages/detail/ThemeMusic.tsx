// Temamusikk på detaljsidene til serier, sesonger, episoder og filmer: henter temasangen (docs/API.md «Temamusikk») og gir den
// til den felles lydspilleren i player/themeMusic.ts. Stopper når en video eller «Se sammen» starter.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { api } from '../../api/endpoints';
import type { ItemDetail, ThemeInfo } from '../../api/types';
import { Icon } from '../../components/Icon';
import { usePlayerHost } from '../../player/PlayerHost';
import { holdTheme, playThemeNow, releaseTheme, setThemeMuted, setThemeSuspended, useThemeSnapshot, wantTheme } from '../../player/themeMusic';
import { useActiveParty } from '../../party/store';
import { useWebPrefs } from '../../utils/webPrefs';

const NONE: ThemeInfo = { available: false };
const cache = new Map<string, { at: number; p: Promise<ThemeInfo> }>();

/** Temainfo per element, husket i to minutter (serverens svar er også mellomlagret). Administratorer får admin-feltet. */
function themeFor(itemId: string, admin: boolean): Promise<ThemeInfo> {
  const key = `${admin ? 'a:' : ''}${itemId}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 120_000) return hit.p;
  // Ingen temamusikk er aldri en feil: alt som går galt blir «ingen sang»
  const p = api.theme(itemId, undefined, admin).catch(() => NONE);
  cache.set(key, { at: Date.now(), p });
  if (cache.size > 500) cache.clear();
  return p;
}

/* «Legg til temasang …»: etter lagring eller fjerning hentes temainfo på nytt, og siden spiller den nye sangen med en gang */
let version = 0;
const versionListeners = new Set<() => void>();
const bump = () => {
  cache.clear();
  version++;
  versionListeners.forEach((l) => l());
};
let retryTimers: ReturnType<typeof setTimeout>[] = [];

/** Temasangen er lagt til, byttet eller fjernet. `pending`: Jellyfin har ikke sett den ennå – spør igjen om litt. */
export function themeChanged(pending = false) {
  retryTimers.forEach(clearTimeout);
  retryTimers = pending ? [4000, 10_000, 25_000].map((ms) => setTimeout(bump, ms)) : [];
  bump();
}

function useThemeVersion() {
  return useSyncExternalStore(
    (cb) => {
      versionListeners.add(cb);
      return () => versionListeners.delete(cb);
    },
    () => version,
  );
}

// Episodesidene spiller seriens sang (eierens ønske 4.12.2026)
export const themeEligible = (item: ItemDetail) => item.type === 'show' || item.type === 'season' || item.type === 'episode' || item.type === 'movie';

/**
 * Spiller temasangen mens siden er åpen. Returnerer temainfo (null mens den hentes). Administratorer får også info når
 * temamusikken er slått av i nettleseren (for «Legg til temasang …»), men da spilles ingenting.
 */
export function useThemeMusic(item: ItemDetail, isAdmin = false): ThemeInfo | null {
  const prefs = useWebPrefs();
  const { session } = usePlayerHost();
  const party = useActiveParty();
  const v = useThemeVersion();
  const [info, setInfo] = useState<ThemeInfo | null>(null);
  const play = themeEligible(item) && prefs.themeMusic;
  const on = themeEligible(item) && (prefs.themeMusic || isAdmin);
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
    if (play) holdTheme(guess);
    let alive = true;
    let owner: string | null = null;
    void themeFor(item.id, isAdmin).then((t) => {
      if (!alive) return;
      setInfo(t);
      if (!play) return;
      if (t.available && t.url && t.ownerId) {
        owner = t.ownerId;
        wantTheme(t.ownerId, t.url);
      } else if (guess) releaseTheme(guess);
    });
    return () => {
      alive = false;
      if (play) releaseTheme(owner ?? guess ?? '');
    };
  }, [item.id, on, play, guess, isAdmin, v]);

  return on ? info : NONE;
}

/** Høyttalerknappen ved siden av handlingsknappene: demp/slå på for økten, eller start når nettleseren stoppet lyden. */
export function ThemeMusicButton({ info, onAdd }: { info: ThemeInfo | null; onAdd?: () => void }) {
  const snap = useThemeSnapshot();
  const prefs = useWebPrefs();
  // Ingen sang: administratorer ser en diskret pille (ikke en feil), andre ser ingenting
  if (!info?.available && info?.admin?.enabled && onAdd) {
    return (
      <button type="button" className="theme-add" onClick={onAdd} title={info.admin.reason ?? undefined} data-nav>
        <Icon name="music" size={15} />
        <span>Ingen temasang</span>
        <span className="theme-add__dot" aria-hidden>
          ·
        </span>
        <span className="theme-add__cta">Legg til</span>
      </button>
    );
  }
  // Temamusikk av i denne nettleseren: administratorer får info (for menyen), men ingen høyttaler
  if (!info?.available || !info.ownerId || !prefs.themeMusic) return null;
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
