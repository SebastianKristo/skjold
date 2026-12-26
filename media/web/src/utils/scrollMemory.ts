import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Location, NavigationType } from 'react-router-dom';

/** Rulleposisjonen per historikkoppføring. Bare i minnet: en ny fane eller en omlasting starter øverst. */
const positions = new Map<string, number>();
const MAX_ENTRIES = 60;
/** Så lenge venter vi på at siden blir lang nok igjen (innholdet hentes på nytt etter «tilbake»). */
const RESTORE_WINDOW_MS = 2500;

function remember(key: string, y: number) {
  positions.delete(key);
  positions.set(key, y);
  if (positions.size > MAX_ENTRIES) positions.delete(positions.keys().next().value as string);
}

/**
 * Ny side starter øverst. «Tilbake» og «fram» lander der brukeren var. Innholdet hentes på nytt, så posisjonen settes
 * når siden er blitt lang nok, og forsøket avbrytes straks brukeren selv ruller, trykker eller taster.
 * `skip` er for sider som husker rullingen sin selv (innstillingene).
 */
export function useScrollMemory(loc: Location, navType: NavigationType, skip: boolean) {
  const current = useRef(loc.key);

  useEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
    const onScroll = () => remember(current.current, window.scrollY);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const pathname = useRef(loc.pathname);
  useLayoutEffect(() => {
    const samePage = pathname.current === loc.pathname;
    pathname.current = loc.pathname;
    const target = positions.get(loc.key);
    current.current = loc.key;
    if (skip) return;
    if (navType !== 'POP') {
      if (!samePage) window.scrollTo(0, 0);
      return;
    }
    if (target === undefined) return;
    if (target <= 0) {
      window.scrollTo(0, 0);
      return;
    }
    let frame = 0;
    const started = performance.now();
    const stop = () => {
      cancelAnimationFrame(frame);
      for (const type of USER_INPUT) window.removeEventListener(type, stop);
    };
    const attempt = () => {
      const reachable = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo(0, Math.min(target, Math.max(0, reachable)));
      if (reachable >= target || performance.now() - started > RESTORE_WINDOW_MS) stop();
      else frame = requestAnimationFrame(attempt);
    };
    for (const type of USER_INPUT) window.addEventListener(type, stop, { passive: true });
    attempt();
    return stop;
  }, [loc.key, loc.pathname, navType, skip]);
}

const USER_INPUT = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
