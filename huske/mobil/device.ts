import { File, Paths } from 'expo-file-system'
import * as N from 'expo-notifications'
import { Platform } from 'react-native'
import { alarms, when, type Data } from './plan'

N.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
})
const file = new File(Paths.document, 'plan.json')
const previous = new File(Paths.document, 'plan-forrige.json')
export function read(): Data | undefined {
  const source = file.exists ? file : previous
  if (source.exists) return JSON.parse(source.textSync())
}
export function save(data: Data) {
  const temp = new File(Paths.document, 'plan-ny.json')
  temp.write(JSON.stringify(data))
  if (file.exists) {
    if (previous.exists) previous.delete()
    new File(file.uri).move(previous)
  }
  temp.move(file)
}
export async function permission() {
  if (Platform.OS === 'android')
    await N.setNotificationChannelAsync('huske', {
      name: 'Påminnelser',
      importance: N.AndroidImportance.HIGH,
    })
  return (await N.requestPermissionsAsync()).granted
}
export async function sync(data: Data) {
  const all = alarms(data.tasks, Date.now())
  const active = all.slice(0, 60)
  const id = (t: (typeof all)[number]) => 'huske-' + t.id + '-' + when(t).getTime()
  const wanted = new Set(active.map(id))
  const scheduled = await N.getAllScheduledNotificationsAsync()
  for (const n of scheduled)
    if (n.identifier.startsWith('huske-') && !wanted.has(n.identifier))
      await N.cancelScheduledNotificationAsync(n.identifier)
  if (all.length && !(await N.getPermissionsAsync()).granted)
    throw Error('Tillat varsler i telefonens innstillinger.')
  for (const t of active)
    if (!scheduled.some((n) => n.identifier === id(t)))
      await N.scheduleNotificationAsync({
        identifier: id(t),
        content: { title: 'Huske', body: 'Du har en påminnelse.', sound: 'default' },
        trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: when(t), channelId: 'huske' },
      })
  if (all.length > 60) throw Error('Bare de 60 neste varslene er planlagt. Åpne appen igjen senere.')
}
