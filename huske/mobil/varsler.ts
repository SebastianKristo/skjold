// Skjold Huske 6 · varslene på telefonen. Planen regnes ut i varselplan.ts. Her settes bare forskjellen.
import * as N from 'expo-notifications'
import { Platform } from 'react-native'
import { MAKS, forskjell, type Varsel } from './varselplan'

N.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) })
const KANAL = 'huske6', GRUPPE = 'huske-oppgave'
export type Handling = 'aapne' | 'ferdig' | 'utsett'
async function klargjor() {
  if (Platform.OS === 'android')
    await N.setNotificationChannelAsync(KANAL, { name: 'Påminnelser', importance: N.AndroidImportance.HIGH, lockscreenVisibility: N.AndroidNotificationVisibility.PRIVATE })
  await N.setNotificationCategoryAsync(GRUPPE, [
    { identifier: 'ferdig', buttonTitle: 'Fullfør', options: { opensAppToForeground: true } },
    { identifier: 'utsett', buttonTitle: 'Utsett 10 min', options: { opensAppToForeground: true } },
  ])
}
let klart: Promise<void> | undefined
const klar = () => (klart ??= klargjor().catch((e) => { klart = undefined; throw e }))
export async function harTillatelse() { return (await N.getPermissionsAsync()).granted }
export async function beOmTillatelse() { await klar(); return (await N.requestPermissionsAsync()).granted }

let rekke = Promise.resolve()
/** Én oppdatering om gangen. To samtidige kunne ellers gitt doble varsler. */
export function oppdater(plan: Varsel[], visTekst: boolean): Promise<void> {
  const jobb = rekke.then(async () => {
    const finnes = await N.getAllScheduledNotificationsAsync()
    const naa = plan.slice(0, MAKS).map((v) => (visTekst ? v : { ...v, id: v.id + '-skjult', tittel: 'Huske', tekst: 'Du har en påminnelse.' }))
    const { avlys, nye } = forskjell(finnes.map((n) => n.identifier), naa)
    for (const id of avlys) await N.cancelScheduledNotificationAsync(id)
    if (!nye.length || !(await harTillatelse())) return
    await klar()
    for (const v of nye)
      await N.scheduleNotificationAsync({
        identifier: v.id,
        content: { title: v.tittel, body: v.tekst, sound: 'default', categoryIdentifier: GRUPPE, data: { oppgave: v.oppgave } },
        trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: v.tid, channelId: KANAL },
      })
  })
  rekke = jobb.catch(() => {})
  return jobb
}
/** Fjerner varsler som alt vises for oppgaver som er ferdige eller slettet. */
export async function fjernViste(borte: (oppgave: string) => boolean) {
  for (const n of await N.getPresentedNotificationsAsync()) {
    const id = n.request.content.data?.oppgave
    if (typeof id === 'string' && borte(id)) await N.dismissNotificationAsync(n.request.identifier)
  }
}
export async function prove() {
  await klar()
  await N.scheduleNotificationAsync({ content: { title: 'Slik ser et varsel ut', body: 'Huske sier fra når det trengs.', sound: 'default' }, trigger: Platform.OS === 'android' ? { channelId: KANAL } : null })
}
/** Trykk på et varsel eller en knapp i det. Gir også trykket som startet appen, én gang. */
export function lyttSvar(f: (oppgave: string, handling: Handling) => void) {
  const sett = new Set<string>()
  const ta = (r: N.NotificationResponse | null) => {
    if (!r) return
    const id = r.notification.request.content.data?.oppgave, nokkel = r.notification.request.identifier + r.notification.date + r.actionIdentifier
    if (typeof id !== 'string' || sett.has(nokkel)) return
    sett.add(nokkel)
    N.clearLastNotificationResponse()
    void N.dismissNotificationAsync(r.notification.request.identifier).catch(() => {})
    f(id, r.actionIdentifier === 'ferdig' || r.actionIdentifier === 'utsett' ? r.actionIdentifier : 'aapne')
  }
  ta(N.getLastNotificationResponse())
  const l = N.addNotificationResponseReceivedListener(ta)
  return () => l.remove()
}
