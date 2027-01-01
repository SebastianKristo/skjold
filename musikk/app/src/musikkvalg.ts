import type { Album, Track } from './types';

export function anbefalt(album: Album[], favoritter: string[]) {
  const vekter = new Map<string,number>();
  for (const navn of favoritter) {
    const key = navn.trim().toLowerCase();
    if (key) vekter.set(key, 1 + (vekter.get(key) ?? 0));
  }
  const score = (a: Album) => vekter.get(a.artist.trim().toLowerCase()) ?? 0;
  return [...album].sort((a,b) => score(b) - score(a));
}

/** Første liste i samme rekkefølge, og så det som bare finnes i den andre. */
export function flettSpor(a: Track[], b: Track[]) {
  const har = new Set(a.map(t => t.id));
  return [...a, ...b.filter(t => !har.has(t.id))];
}

export function overgang(mode: number, a?: Track, b?: Track) {
  if (!mode || !a || !b || [a,b].some(t => t.radio || t.book || t.podcast || t.url || t.id.startsWith('youtube:'))) return 0;
  if (mode > 0) return Math.min(mode,8);
  if (a.albumId && a.albumId === b.albumId) return 0;
  return Math.min(a.durationMs ?? 0,b.durationMs ?? 0) >= 180000 ? 6 : 3;
}

// Expo Audio på nett beholder det forhåndslastede elementet ved normalt sporskifte.
// Hvis denne støtten mangler, fortsetter spillelisten uten overlapping.
export function blandNett(playlist: object, valg: () => number) {
  const pl = playlist as { _currentMedia?: HTMLAudioElement; _nextMedia?: HTMLAudioElement; volume:number };
  let next: HTMLAudioElement | undefined, current: HTMLAudioElement | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  const stop = () => {
    clearInterval(timer);
    timer = undefined;
    if (next && next !== pl._currentMedia && next.src) {
      next.pause();
      if (next.readyState) next.currentTime = 0;
      next.volume = pl.volume;
    }
    if (pl._currentMedia) pl._currentMedia.volume = pl.volume;
    next = current = undefined;
  };
  const tick = () => {
    const a = pl._currentMedia, b = pl._nextMedia, seconds = valg();
    if (!a || !b || !seconds || a.paused || a.seeking || a.readyState < 3 ||
        !Number.isFinite(a.duration) || a.duration <= seconds * 2 || a.duration-a.currentTime > seconds ||
        (next && (next !== b || current !== a))) {
      if (timer) stop();
      return;
    }
    if (!timer) {
      if (b.readyState < 3 || b.duration <= seconds*2 || !b.paused) return;
      current = a;
      next = b;
      b.volume = 0;
      b.muted = a.muted;
      timer = setInterval(tick,40);
      void b.play().catch(() => { if (next === b) stop(); });
    }
    if (!b.paused && b.readyState >= 3) {
      const progress = Math.max(0,Math.min(1,1-(a.duration-a.currentTime)/seconds));
      a.volume = pl.volume * (1-progress);
      b.volume = pl.volume * progress;
    } else if (b.readyState < 3) stop();
  };
  return tick;
}

// DC-komponenten i BlurHash er gjennomsnittsfargen i sRGB.
export function bildeFarge(hash: string) {
  const tegn = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~';
  if (hash.length < 6) return;
  let rgb = 0;
  for (const c of hash.slice(2,6)) {
    const i = tegn.indexOf(c);
    if (i < 0) return;
    rgb = rgb * 83 + i;
  }
  if (rgb <= 0xffffff) return '#' + rgb.toString(16).padStart(6,'0');
}
