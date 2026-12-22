import type { OutputStatus, Track } from '../types';

// Chromecast finnes i appene (se chromecast.native.ts). På web: ingenting.
export const CHROMECAST = false;
export const chromecast = {
  play: async (_q: Track[], _i: number, _pos = 0): Promise<{ base: number }> => { throw new Error('Chromecast støttes ikke her'); },
  add: async (_t: Track, _next: boolean) => undefined,
  control: async (_action: string, _value?: number) => undefined,
  status: async (): Promise<OutputStatus> => { throw new Error('Chromecast støttes ikke her'); },
  showDialog: () => undefined,
  disconnect: async () => undefined,
};

export function finnCast(_oppdater: (liste: import('../types').Output[]) => void): (() => void) | undefined { return undefined; }
export async function velgCast(_id: string) { chromecast.showDialog(); }
