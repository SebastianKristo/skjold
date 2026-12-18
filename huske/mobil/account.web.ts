// Nettforhåndsvisningen skal aldri motta en mobiløkt.
export async function restore() {
  return null
}
export async function connect() {
  throw Error('Åpne mobilappen.')
}
export async function disconnect() {
  return false
}
