// The player lives above the routes so playback survives navigation: `/play/:id` opens it full screen, leaving the
// route (chevron, Esc, browser back, a link) shrinks it to the mini player at the bottom of the app, and ■ / the end of
// playback closes it. The <video> element, hls.js, casting, the queue and «Se sammen» stay with the one Player.
import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { PageLoader } from '../components/Feedback';
import { PartyPresence } from '../party/store';
import { stopTheme } from './themeMusic';
import { loadHls } from './hlsLoader';
import { preferNativeHls } from './deviceProfile';
import { noteItemStarted, noteUserInput } from './autoNext';

export type PlayerMode = 'full' | 'mini';

export interface PlayerSession {
  itemId: string;
  /** start position from `?t=` (null = resume from the saved position) */
  t: number | null;
  /** `?sub=`: subtitle id, «off» or null (preferences) */
  channel?: string;
  sub: string | null;
  /** «Se sammen» room code the player follows */
  party: string | null;
  mode: PlayerMode;
  /** a new value re-creates the player (same item started again with `?t=`) */
  nonce: number;
}

export interface OpenOptions {
  t?: number | null;
  channel?: string;
  sub?: string | null;
  /** undefined: keep the room for the same item, none for another item */
  party?: string | null;
  mode?: PlayerMode;
}

interface HostApi {
  session: PlayerSession | null;
  open: (itemId: string, opts?: OpenOptions) => void;
  minimize: () => void;
  close: () => void;
  setParty: (code: string | null) => void;
}

const Ctx = createContext<HostApi>({ session: null, open: () => undefined, minimize: () => undefined, close: () => undefined, setParty: () => undefined });
export const usePlayerHost = () => useContext(Ctx);

export function PlayerHostProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<PlayerSession | null>(null);

  const open = useCallback((itemId: string, o: OpenOptions = {}) => {
    // «Neste episode»: noe brukeren starter selv nullstiller telleren for episoder som har startet av seg selv.
    noteItemStarted(itemId);
    setSession((s) => {
      const party = o.party === undefined ? (s && s.itemId === itemId ? s.party : null) : o.party;
      const mode = o.mode ?? s?.mode ?? 'full';
      // Same item already playing: expand / keep going, unless a new start position was asked for outside a room.
      if (s && s.itemId === itemId && (o.t == null || (party && party === s.party))) {
        return s.mode === mode && s.party === party ? s : { ...s, mode, party };
      }
      return { itemId, channel: o.channel, t: o.t ?? null, sub: o.sub ?? null, party, mode, nonce: (s?.nonce ?? 0) + 1 };
    });
  }, []);
  const minimize = useCallback(() => setSession((s) => (s && s.mode !== 'mini' ? { ...s, mode: 'mini' } : s)), []);
  const close = useCallback(() => setSession(null), []);
  const setParty = useCallback((code: string | null) => setSession((s) => (s && s.party !== code ? { ...s, party: code } : s)), []);

  // Et tastetrykk, klikk eller berøring hvor som helst i appen betyr at noen ser på: telleren for «Neste episode»
  // starter på null igjen. Å bare bevege musen teller ikke.
  useEffect(() => {
    const on = () => noteUserInput();
    const o = { capture: true, passive: true } as const;
    window.addEventListener('keydown', on, o);
    window.addEventListener('pointerdown', on, o);
    window.addEventListener('wheel', on, o);
    return () => {
      window.removeEventListener('keydown', on, o);
      window.removeEventListener('pointerdown', on, o);
      window.removeEventListener('wheel', on, o);
    };
  }, []);

  const value = useMemo(() => ({ session, open, minimize, close, setParty }), [session, open, minimize, close, setParty]);
  // En video starter: temamusikken på detaljsiden tones ut med en gang (player/themeMusic.ts)
  const playing = session ? `${session.itemId}:${session.nonce}` : null;
  useEffect(() => {
    if (playing) stopTheme();
  }, [playing]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {/* «Se sammen»: stay in the room while browsing, also without the player */}
      <PartyPresence />
    </Ctx.Provider>
  );
}

const loadPlayer = () => import('./PlayerPage');
const HostedPlayer = lazy(() => loadPlayer().then((m) => ({ default: m.HostedPlayer })));

/**
 * Spilleren og hls.js er egne biter av appen. De hentes når nettleseren er ledig, så «Spill av» ikke må vente på
 * nedlastingen før serveren i det hele tatt blir spurt.
 */
function usePrefetchPlayer() {
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    const go = () => {
      loadPlayer().catch(() => undefined);
      try {
        if (!preferNativeHls(document.createElement('video'))) loadHls().catch(() => undefined);
      } catch {
        /* ingen <video> (test/forhåndsvisning) */
      }
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(go, { timeout: 4000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(go, 2500);
    return () => window.clearTimeout(t);
  }, []);
}

/** Rendered once, outside <Routes>. */
export function PlayerHostView() {
  const { session } = usePlayerHost();
  const mini = session?.mode === 'mini';
  usePrefetchPlayer();
  useEffect(() => {
    if (!mini) return;
    document.body.classList.add('has-miniplayer');
    return () => document.body.classList.remove('has-miniplayer');
  }, [mini]);
  if (!session) return null;
  return (
    <Suspense fallback={session.mode === 'full' ? <PageLoader /> : null}>
      <HostedPlayer key={`${session.itemId}:${session.nonce}`} session={session} />
    </Suspense>
  );
}

/** `/play/:id[?t=&sub=&party=]`: opens (or expands) the player; leaving the route shrinks it to the mini player. */
export function PlayRoute() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const { open, minimize } = usePlayerHost();
  const query = params.toString();
  useEffect(() => {
    const t = params.get('t');
    open(id, {
      t: t != null ? Math.max(0, Number(t) || 0) : null,
      sub: params.get('sub'),
      channel: params.get('channel') ?? undefined,
      party: params.get('party') ?? undefined,
      mode: 'full',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, query, open]);
  useEffect(() => () => minimize(), [minimize]);
  return null;
}
