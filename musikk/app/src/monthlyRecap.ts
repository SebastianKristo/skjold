import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { api } from './api';
import { getItem, setItem } from './storage';

// Månedlig Recap (som Spotify og YouTube Music): den 1. i hver måned kommer et varsel
// «Dette hørte du mest på i oktober», og Hjem viser en Recap-brikke for forrige måned.

export const MONTH_NAMES = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const SEEN_KEY = 'klang.monthlyRecapSeen';
const ID = 'monthly-recap';

/** Forrige måned, som { year, month } med month 1–12. */
export function lastMonth(now = new Date()) {
  const m = now.getMonth(); // 0–11; forrige måned som 1–12 er m (eller 12 i januar)
  return m === 0 ? { year: now.getFullYear() - 1, month: 12 } : { year: now.getFullYear(), month: m };
}

export const recapUrl = (year: number, month: number) => `/recap?year=${year}&month=${month}`;

let handlerSet = false;

/** Planlegger varselet for den 1. neste måned kl. 10, og åpner Recap når du trykker på det. */
export async function setupMonthlyRecap() {
  if (Platform.OS === 'web') return;
  try {
    if (!handlerSet) {
      handlerSet = true;
      Notifications.setNotificationHandler({
        handleNotification: async n => ({ shouldShowBanner: !n.request.content.data?.skjoldRid, shouldShowList: !n.request.content.data?.skjoldRid, shouldPlaySound: false, shouldSetBadge: false }),
      });
      Notifications.addNotificationResponseReceivedListener((r) => {
        const url = r.notification.request.content.data?.url;
        if (r.notification.request.identifier === ID && typeof url === 'string') router.push(url as never);
      });
      const last = await Notifications.getLastNotificationResponseAsync();
      const url = last?.notification.request.content.data?.url;
      if (typeof url === 'string' && last?.notification.request.identifier === ID) router.push(url as never);
    }
    const perm = await varseltillatelse();
    if (!perm.granted && perm.ios?.status !== Notifications.IosAuthorizationStatus.PROVISIONAL) return;

    const now = new Date();
    const at = new Date(now.getFullYear(), now.getMonth() + 1, 1, 10, 0, 0);
    const { year, month } = lastMonth(at); // måneden varselet handler om
    const name = MONTH_NAMES[month - 1];
    await Notifications.cancelScheduledNotificationAsync(ID).catch(() => undefined);
    await Notifications.scheduleNotificationAsync({
      identifier: ID,
      content: {
        title: `Recap for ${name} er klar`,
        body: `Se hva du hørte mest på i ${name}: toppsangene, artistene og minuttene dine.`,
        data: { url: recapUrl(year, month) },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
    });
  } catch {
    // Varsler er ikke tilgjengelige (f.eks. i simulator uten tillatelse) — Hjem viser fortsatt brikken.
  }
}

/** Forrige måneds Recap, når den har avspillinger og du ikke har sett den (de første 14 dagene). */
export function usePendingMonthlyRecap() {
  const [pending, setPending] = useState<{ year: number; month: number; name: string } | null>(null);
  useEffect(() => {
    if (new Date().getDate() > 14) return;
    const lm = lastMonth();
    const key = `${lm.year}-${lm.month}`;
    let alive = true;
    (async () => {
      if ((await getItem(SEEN_KEY)) === key) return;
      const r = await api.recap(lm.year, lm.month).catch(() => null);
      if (alive && r && r.plays > 0) setPending({ ...lm, name: MONTH_NAMES[lm.month - 1] });
    })();
    return () => {
      alive = false;
    };
  }, []);
  return pending;
}

export function markMonthlyRecapSeen(year: number, month: number) {
  setItem(SEEN_KEY, `${year}-${month}`);
}

let tillatelse: Promise<Notifications.NotificationPermissionsStatus> | undefined;
export function varseltillatelse() {
  return tillatelse ??= (async () => {
    const p = await Notifications.getPermissionsAsync();
    return !p.granted && p.canAskAgain
      ? Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: false, allowSound: true } })
      : p;
  })().finally(() => { tillatelse = undefined; });
}
