import { api } from '../api';
import type { OutputStatus, Track } from '../types';
import { chromecast } from './chromecast';
import { lanOut } from './lan';
import { isLan as isLanLyrion } from './lanLogikk';
import { isLanDlna } from './dlnaLan';

/** Enheter appen fant selv på nettet den er på (Lyrion/Skjold og DLNA): appen styrer dem direkte. */
const isLan = (id: string) => isLanLyrion(id) || isLanDlna(id);

// Én vei til «enheten som spiller»: Skjold/Squeezebox via serveren, Chromecast direkte fra telefonen, eller
// Skjold/Squeezebox og DLNA på nettet appen er på (lan: og landlna:, appen styrer dem selv).
export const isChromecast = (id: string) => id.startsWith('cast:');

export const remoteOut = {
  play: (id: string, q: Track[], i: number, pos = 0): Promise<{ base?: number }> =>
    isChromecast(id) ? chromecast.play(q, i, pos) : isLan(id) ? lanOut.play(id, q, i, pos) : api.outputPlay(id, q, i, pos),
  add: (id: string, t: Track, next: boolean): Promise<unknown> =>
    isChromecast(id) ? chromecast.add(t, next) : isLan(id) ? lanOut.add(id, t, next) : api.outputAdd(id, t, next),
  control: (id: string, action: string, value?: number): Promise<unknown> =>
    isChromecast(id) ? chromecast.control(action, value) : isLan(id) ? lanOut.control(id, action, value) : api.outputControl(id, action, value),
  /**
   * Koble fra: Chromecast-økta avsluttes. Skjold/Squeezebox stopper og går tilbake til det den spilte
   * før du begynte å caste (radioen o.l.); eldre servere uten «release» settes bare på pause.
   */
  disconnect: (id: string): Promise<unknown> =>
    isChromecast(id) ? chromecast.disconnect() : isLan(id) ? lanOut.control(id, 'release').catch(() => lanOut.control(id, 'pause')) : api.outputControl(id, 'release').catch(() => api.outputControl(id, 'pause')),
  status: (id: string): Promise<OutputStatus> => (isChromecast(id) ? chromecast.status() : isLan(id) ? lanOut.status(id) : api.outputStatus(id)),
};
