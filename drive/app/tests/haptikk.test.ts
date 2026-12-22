import { afterEach, expect, it, vi } from 'vitest';
const { sendt, plattform } = vi.hoisted(() => ({ sendt: [] as string[], plattform: { OS: 'android', Version: 34 } }));
vi.mock('react-native', () => ({ Platform: plattform }));
vi.mock('expo-haptics', () => ({
  AndroidHaptics: new Proxy({}, { get: (_, k) => k }),
  performAndroidHapticsAsync: async (k: string) => sendt.push(k),
  NotificationFeedbackType: { Success: 'ok', Error: 'feil' },
  ImpactFeedbackStyle: { Light: 'lett', Medium: 'middels' },
  impactAsync: async (k: string) => sendt.push(k),
  selectionAsync: async () => sendt.push('valg'),
}));
async function enhet(OS = 'android', Version = 34) {
  vi.resetModules();
  sendt.length = 0;
  Object.assign(plattform, { OS, Version });
  vi.useFakeTimers();
  return import('../src/haptikk');
}
afterEach(() => { vi.useRealTimers(); });
it('Android er stille ved sideåpning og demper doble signaler i 42 ms', async () => {
  const h = await enhet();
  h.autoTap();
  expect(sendt).toEqual([]);
  h.holdFeedback();
  vi.advanceTimersByTime(41);
  h.autoTap(true);
  vi.advanceTimersByTime(1);
  h.autoTap(true);
  for (const klikk of [h.dragStart, h.gestureTick, () => h.toggleFeedback(true), () => h.toggleFeedback(false), () => h.Haptics.notificationAsync()]) {
    vi.advanceTimersByTime(60);
    klikk();
  }
  expect(sendt).toEqual(['Long_Press', 'Segment_Tick', 'Drag_Start', 'Segment_Tick', 'Toggle_On', 'Toggle_Off', 'Confirm']);
});
it('eldre Android bruker kompatible signaler', async () => {
  const h = await enhet('android', 29);
  h.dragStart();
  vi.advanceTimersByTime(60);
  h.toggleFeedback(false);
  vi.advanceTimersByTime(60);
  await h.Haptics.notificationAsync();
  expect(sendt).toEqual(['Long_Press', 'Clock_Tick', 'Context_Click']);
});
it('iOS beholder trykk og valg, web er stille', async () => {
  for (const os of ['ios', 'web']) {
    const h = await enhet(os);
    h.autoTap();
    await h.Haptics.selectionAsync();
    h.dragStart();
    expect(sendt).toEqual(os === 'ios' ? ['lett', 'valg'] : []);
  }
});
