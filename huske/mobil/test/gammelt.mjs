// En plan slik Huske 5 (0.1.5) lagret den. Brukes bare i tester.
import { shift, colors } from '../plan.ts'
export function initial(day) {
  const lists = ['Jobb', 'Hjemme', 'Personlig', 'Handel'].map((name, i) => ({ name, id: String(i), color: colors[i], icon: ['case', 'home', 'heart', 'bag'][i] }))
  const tasks = [
    ['08:30', 'Send ukeplanen', 'Til teamet', '0'], ['10:00', 'Vann plantene', 'Husk basilikumen på kjøkkenet', '1'], ['12:30', 'Lunsj', 'Ved brygga', '2'],
    ['16:00', 'Handle til middag', 'Pasta, tomater og parmesan', '3'], ['19:30', 'Ring en venn', '', '2'], ['09:00', 'Hent pakken', 'På vei til jobb', '3'], ['17:00', 'Bytt sengetøy', '', '1'],
  ].map(([time, title, note, list], i) => ({ id: 'demo' + i, title, note, list, time, day: shift(day, Math.max(0, i - 4)), done: i === 0, flag: i === 2, alert: false, example: true }))
  return { lists, tasks }
}
const eier = (n) => JSON.stringify(['https://huske.eksempel.no', n])
export const EIER = eier('1'), EIER2 = eier('2')
/** Aktiv konto, en annen konto og en gjesteplan som var satt til side. Tatt etter filen appen skrev. */
export function gammelPlan() {
  const g = initial('2026-12-20')
  return {
    lists: [
      { id: '0', name: 'Mine', color: '#b6a1fc', icon: 'case', shared: false }, { id: 'liste-hjem1234', name: 'Hjem 🏡', color: '#91d9b6', icon: 'lists', shared: true },
      { id: '1734800000000', name: 'Ny lokal liste', color: '#F2A283', icon: 'home' },
    ],
    tasks: [
      { id: 'huske-7', title: 'Fra serveren', note: 'Les på\nto linjer', day: '2026-12-28', time: '10:00', list: '0', done: false, flag: true, alert: true, repeat: 'uke', steps: [{ id: 'a', title: 'Første', done: true }, { id: 'b', title: 'Andre', done: false }] },
      { id: '1734812345678', title: 'Bare her', note: '', day: '', time: '', list: '1734800000000', done: false, flag: false, alert: false },
      { id: 'kal-hk-abc', title: 'Møte', note: '', day: '2026-12-29', time: '12:00', list: '0', done: false, flag: false, alert: false, link: { owner: 'kal', key: 'hk-abc', wall: '2026-12-29T12:00', base: { id: 'x', key: 'hk-abc', rev: '1', title: 'Møte', done: false, at: 1798542000000 } } },
      { id: 'demo1', title: 'Vann plantene', note: '', day: '2026-12-20', time: '10:00', list: '0', done: false, flag: false, alert: false, example: true },
    ],
    habits: [{ id: 'v1', title: 'Lese', start: '2026-12-01', dates: ['2026-12-02'] }], setupDone: true, syncing: 'kal',
    mirror: {
      owner: EIER, lists: { 0: 'mine-ola', 'liste-hjem1234': 'hjem1234' },
      tasks: { 'huske-7': { id: 7, updated: 5, fields: { title: 'Fra serveren', note: 'Les på\nto linjer', list: '', done: false, flag: false, day: '2026-12-28', time: '10:00' } }, 'huske-8': { id: 8, updated: 6, fields: { title: 'Slettet her', note: '', list: '', done: false, flag: false, day: '', time: '' } } },
    },
    parked: [
      { lists: [{ id: '0', name: 'Mine', color: '#b6a1fc', icon: 'case' }], tasks: [{ id: 'huske-7', title: 'Annen konto', note: '', day: '', time: '', list: '0', done: true, flag: false, alert: false }], setupDone: true, mirror: { owner: EIER2, lists: { 0: 'mine-2' }, tasks: {} } },
      { ...g, tasks: [...g.tasks, { ...g.tasks[1], id: 'privat01', title: 'Gjestens', example: false }] },
    ],
  }
}
export function filer(start = {}) {
  const m = new Map(Object.entries(start))
  let igjen = Infinity
  return { m, stopp: (n) => (igjen = n), les: (n) => m.get(n), slett: (n) => m.delete(n), skriv(n, t) { if (igjen-- <= 0) throw Error('Strømmen gikk'); m.set(n, t) } }
}
