import { createElement, useEffect, useRef } from 'react';

// Nettleseren: <video>. HLS spilles med hls.js der nettleseren ikke kan det selv (Chrome, Firefox).
export function VideoSurface({ uri, kind, startSec, onTime, onError }: { uri: string; kind: 'hls' | 'mp4'; startSec: number; headers?: Record<string, string>; onTime: (sec: number) => void; onError?: (msg: string) => void }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    let hls: { destroy: () => void } | null = null;
    let alive = true;
    const start = () => {
      if (startSec > 3) v.currentTime = startSec;
      v.play().catch(() => undefined);
    };
    v.addEventListener('loadedmetadata', start, { once: true });
    if (kind === 'hls' && !v.canPlayType('application/vnd.apple.mpegurl')) {
      import('hls.js').then(({ default: Hls }) => {
        if (!alive) return; // lukket før hls.js var lastet: ikke start en spiller som ingen rydder
        if (!Hls.isSupported()) { v.src = uri; return; }
        const h = new Hls();
        h.loadSource(uri);
        h.attachMedia(v);
        hls = h;
      }).catch(() => onError?.('Videoen kunne ikke spilles'));
    } else v.src = uri;
    const t = () => onTime(v.currentTime);
    v.addEventListener('error', () => onError?.('Videoen kunne ikke spilles'), { once: true });
    v.addEventListener('timeupdate', t);
    return () => {
      alive = false;
      v.removeEventListener('timeupdate', t);
      hls?.destroy();
      v.pause();
      v.removeAttribute('src');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri, kind]);
  return createElement('video', { ref, controls: true, playsInline: true, style: { position: 'absolute', inset: 0, width: '100%', height: '100%', background: '#000', objectFit: 'contain' } });
}
