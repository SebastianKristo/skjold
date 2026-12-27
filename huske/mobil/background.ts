import * as Background from 'expo-background-task'
import * as Manager from 'expo-task-manager'
import { restore } from './account'
import { runSync, runHuske } from './calendarSync'
import { butikk } from './lager'
import { settVarsler } from './planleggVarsler'
import { scope } from './reconcile'
import { AppState } from 'react-native'

const key = 'huske-kalender-sync'
Manager.defineTask(key, async () => {
  try {
    if (AppState.currentState !== 'active') {
      const saved = await restore('lab')
      const huske = await restore('huske')
      const c = saved?.huskeOwner && saved.huskeOwner !== scope(huske) ? null : saved
      if (!butikk.aapne(scope(huske))) return Background.BackgroundTaskResult.Failed
      try {
        if (huske) await runHuske(huske)
        if (c && butikk.lager?.syncing === scope(c)) await runSync(c)
      } finally {
        if (butikk.lager) await settVarsler(butikk.lager, scope(c))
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
