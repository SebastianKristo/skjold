import * as Background from 'expo-background-task'
import * as Manager from 'expo-task-manager'
import { restore } from './account'
import { runSync } from './calendarSync'
import { sync } from './device'
import { scope, visible } from './reconcile'
import { AppState } from 'react-native'

const key = 'huske-kalender-sync'
Manager.defineTask(key, async () => {
  try {
    if (AppState.currentState !== 'active') {
      const c = await restore('lab')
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
