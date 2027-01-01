import { useEffect, useState } from 'react';
import { api } from './api';
import { player, usePlayerValue } from './player';
import { showMenu } from './components/Menu';
import { toast } from './toast';
import type { Track } from './types';
import type { RadioKanal, SpillesNa } from './radioTypes';

/**
 * En radiokanal som «sang» i spilleren. Kanaler på http går via serveren (iPhone og nettleseren vil ha https);
 * HLS spilles direkte.
 */
export function radioTrack(k: RadioKanal): Track {
  // Uten server spiller telefonen også http-kanaler selv.
  const viaServer = !api.utenServer && k.url.startsWith('http:') && !k.hls && /^(rb|egen):/.test(k.id);
  return {
    id: `radio:${k.id}`,
    sourceId: 'radio',
    title: k.navn,
    artist: 'Direkte',
    coverId: k.bilde?.startsWith('https:') ? k.bilde : undefined,
    url: viaServer ? api.radioStreamUrl(k.id) : k.url,
    radio: k,
  };
}

/** Spill kanalen der du spiller nå (denne enheten, eller rommet du har valgt). */
export function playRadio(k: RadioKanal) {
  void player.playList([radioTrack(k)], 0);
}

/** Velg rom: denne enheten, eller en Skjold-enhet/Squeezebox via Lyrion. */
export async function velgRom(k: RadioKanal) {
  const r = await api.outputs().catch(() => null);
  const rom = r?.outputs.filter((o) => o.connected) ?? [];
  showMenu({
    title: 'Spill i rom',
    subtitle: k.navn,
    actions: [
      { text: 'Denne enheten', icon: 'phone', onPress: () => { void player.setOutput(null).then(() => playRadio(k)); } },
      ...rom.map((o) => ({
        text: o.name,
        icon: 'speaker' as const,
        detail: o.playing ? 'Spiller nå' : undefined,
        onPress: () => {
          void player.setOutput(o).then(() => playRadio(k)).catch((e: Error) => toast(`${o.name}: ${e.message}`));
        },
      })),
      ...(!r?.configured ? [{ text: 'Lyrion er ikke satt opp (Innstillinger → Avspilling)', onPress: () => undefined }] : []),
    ],
  });
}

/** Kort navn til kanallogoen: «NRK P1» → «P1», «NRK Klassisk» → «KLA», «Radio Norge» → «RN». */
export function kanalForkortelse(navn: string): string {
  const ord = navn.replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter((w) => w && !/^(nrk|radio|fm|the)$/i.test(w));
  if (!ord.length) return navn.slice(0, 3).toUpperCase();
  if (ord.length === 1) return ord[0]!.length <= 4 ? ord[0]! : ord[0]!.slice(0, 3).toUpperCase();
  if (ord[0]!.length <= 3 && /\d/.test(ord[0]!)) return ord[0]!;
  if (/^radio/i.test(navn)) return `R${ord[0]![0]!.toUpperCase()}`;
  return ord.slice(0, 3).map((w) => w[0]!.toUpperCase()).join('');
}

/** «Spilles nå» for kanalen (spør serveren hvert 20. sekund mens skjermen er åpen). */
export function useSpillesNa(k?: RadioKanal | null): SpillesNa | null {
  const [v, setV] = useState<SpillesNa | null>(null);
  useEffect(() => {
    setV(null);
    if (!k?.url || k.hls) return;
    let stopp = false;
    const hent = () => api.radioSpillesNa(k).then((r) => { if (!stopp) setV(r); }).catch(() => undefined);
    void hent();
    const t = setInterval(hent, 20_000);
    return () => { stopp = true; clearInterval(t); };
  }, [k?.url, k?.hls]);
  return v;
}

/** Kanalen som spilles nå, hvis det er radio. */
export const useRadioNa = () => usePlayerValue((s) => s.queue[s.index]?.radio ?? null);
