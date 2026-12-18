import type { Connection } from './calendar'
import { transfer } from './transfer'
import { read, save } from './device'
import type { Data } from './plan'

// Samme kø brukes av tidsuret, lokale endringer og bakgrunnsjobben.
let tail = Promise.resolve()
export function runSync(c: Connection, signal?: AbortSignal): Promise<Data | undefined> {
  const job = tail.then(() => transfer(c, read, save, signal))
  tail = job.then(
    () => {},
    () => {}
  )
  return job
}
