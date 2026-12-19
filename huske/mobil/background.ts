import * as Background from 'expo-background-task'
import * as Manager from 'expo-task-manager'
import { restore } from './account'
import { runSync, runHuske } from './calendarSync'
import { sync } from './device'
import { scope, visible } from './reconcile'
import { AppState } from 'react-native'

const key = 'huske-kalender-sync'
Manager.defineTask(key, async () => {
  try {
    if (AppState.currentState !== 'active') {
      const saved = await restore('lab')
      const huske = await restore('huske')
      const c = saved?.huskeOwner && saved.huskeOwner !== scope(huske) ? null : saved
      if (huske) {
        const result = await runHuske(huske)
        if (result) await sync({ ...result.data, tasks: visible(result.data, scope(c)) })
      }
      if (c) {
        const d = await runSync(c)
        if (d) await sync({ ...d, tasks: visible(d, scope(c)) })
      }
    }
    return Background.BackgroundTaskResult.Success
  } catch {
    return Background.BackgroundTaskResult.Failed
  }
})
export async function registerSync(enabled: boolean) {
  const active = await Manager.isTaskRegisteredAsync(key)
  if (enabled && !active) await Background.registerTaskAsync(key, { minimumInterval: 15 })
  if (!enabled && active) await Background.unregisterTaskAsync(key)
}
