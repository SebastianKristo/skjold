import type { Data } from './plan'
export function read(): Data | undefined {
  return JSON.parse(localStorage.getItem('huske-mobil') || 'null') ?? undefined
}
export function save(data: Data) {
  localStorage.setItem('huske-mobil', JSON.stringify(data))
}
export async function permission() {
  return false
}
export async function sync(_: Data) {}
