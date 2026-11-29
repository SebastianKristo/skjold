import { api } from '../api';
import type { OutputStatus, Track } from '../types';
import { chromecast } from './chromecast';

// Én vei til «enheten som spiller»: Skjold/Squeezebox via serveren, eller Chromecast direkte fra telefonen.
export const isChromecast = (id: string) => id.startsWith('cast:');

export const remoteOut = {
  play: (id: string, q: Track[], i: number, pos = 0): Promise<{ base?: number }> =>
    isChromecast(id) ? chromecast.play(q, i, pos) : api.outputPlay(id, q, i, pos),
  add: (id: string, t: Track, next: boolean): Promise<unknown> =>
    isChromecast(id) ? chromecast.add(t, next) : api.outputAdd(id, t, next),
  control: (id: string, action: string, value?: number): Promise<unknown> =>
    isChromecast(id) ? chromecast.control(action, value) : api.outputControl(id, action, value),
  /**
   * Koble fra: Chromecast-økta avsluttes. Skjold/Squeezebox stopper og går tilbake til det den spilte
   * før du begynte å caste (radioen o.l.); eldre servere uten «release» settes bare på pause.
   */
  disconnect: (id: string): Promise<unknown> =>
    isChromecast(id) ? chromecast.disconnect() : api.outputControl(id, 'release').catch(() => api.outputControl(id, 'pause')),
  status: (id: string): Promise<OutputStatus> => (isChromecast(id) ? chromecast.status() : api.outputStatus(id)),
};
