import { useEffect, useState } from 'react';
import type { Track } from '../types';
import { KAN_YT_DIREKTE } from '../ytDirekteValg';
import { hentMusikkvideo } from '../ytVideo';
import { usePodcastVideo } from './usePodcastVideo';

// Finn (og husk) den offisielle musikkvideoen til sangen som spilles, så videoknappen bare vises når den finnes.
// Telefonen spør YouTube Music selv. Nettsiden gjør det ikke.
const lager = new Map<string, string | null>();
/** Vent litt, så vi ikke søker for hver sang du hopper forbi. */
const VENT_MS = 1200;

/** Videoens nummer hos YouTube, null når sangen ikke har video, undefined mens vi leter. */
export function useMusikkvideo(t: Track | undefined | null): string | null | undefined {
  const kan = KAN_YT_DIREKTE && !!t && !t.podcast && !t.book && !t.radio && !!t.title && !!t.artist;
  const key = kan ? t!.id : undefined;
  const [video, setVideo] = useState<string | null | undefined>(key ? lager.get(key) : null);
  useEffect(() => {
    if (!key || !t) return setVideo(null);
    if (lager.has(key)) return setVideo(lager.get(key));
    setVideo(undefined);
    let lever = true;
    const ur = setTimeout(() => {
      hentMusikkvideo(t).then((id) => {
        lager.set(key, id);
        if (lager.size > 300) lager.delete(lager.keys().next().value!);
        if (lever) setVideo(id);
      // Nettfeil huskes ikke: prøv igjen neste gang sangen spilles.
      }).catch(() => { if (lever) setVideo(null); });
    }, VENT_MS);
    return () => { lever = false; clearTimeout(ur); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return video;
}

/** Har det som spilles en video å vise (podkastvideo eller musikkvideo)? */
export function useHarVideo(t: Track | undefined | null): boolean {
  const podkast = usePodcastVideo(t);
  const musikk = useMusikkvideo(t);
  return !!podkast || !!musikk;
}
