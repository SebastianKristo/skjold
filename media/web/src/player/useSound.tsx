import { useEffect, useRef, useState, type RefObject } from 'react';

// Opprett bare lydgrafen når brukeren aktivt ber om lydbehandling.
function connect(video: HTMLVideoElement) {
  const context = new AudioContext();
  const delay = context.createDelay(2);
  const compressor = context.createDynamicsCompressor();
  const level = context.createGain();
  const source = context.createMediaElementSource(video);
  source.connect(delay);
  level.connect(context.destination);
  delay.connect(level);
  return { context, delay, compressor, level };
}
export function useSound(video: RefObject<HTMLVideoElement>) {
  const graph = useRef<ReturnType<typeof connect>>();
  const [ms, set] = useState(0),
    [night, toggle] = useState(false),
    [failed, fail] = useState(false);
  useEffect(
    () => () => {
      void graph.current?.context.close();
      graph.current = undefined;
    },
    [],
  );
  function apply(next: number, quiet: boolean) {
    if (!video.current) return;
    try {
      const v = video.current;
      if (v.currentSrc && new URL(v.currentSrc).origin !== location.origin) throw Error();
      const g = (graph.current ??= connect(v));
      void g.context.resume().catch(() => fail(true));
      g.delay.delayTime.setTargetAtTime(next / 1000, g.context.currentTime, 0.015);
      g.delay.disconnect();
      g.compressor.disconnect();
      if (quiet) {
        g.compressor.threshold.value = -32;
        g.compressor.ratio.value = 9;
        g.delay.connect(g.compressor).connect(g.level);
      } else g.delay.connect(g.level);
      set(next);
      toggle(quiet);
      fail(false);
    } catch {
      fail(true);
    }
  }
  return (
    <>
      <button role="menuitemcheckbox" aria-checked={night} className="menu__item" onClick={() => apply(ms, !night)}>
        Nattmodus · {night ? 'På' : 'Av'}
      </button>
      <label className="menu__item">
        Lydforsinkelse · {ms} ms
        <input type="range" min={0} max={2000} step={25} value={ms} onChange={(e) => apply(+e.target.value, night)} />
      </label>
      {failed && <span role="alert">Kunne ikke justere lyden i denne nettleseren.</span>}
    </>
  );
}
