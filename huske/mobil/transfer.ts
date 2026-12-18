import { request, type Connection } from './calendar.ts'
import { changes, reconcile, scope, snapshot } from './reconcile.ts'
import type { Data } from './plan.ts'

export async function transfer(
  c: Connection,
  read: () => Data | undefined,
  save: (d: Data) => void,
  signal?: AbortSignal
): Promise<Data | undefined> {
  const owner = scope(c)
  if (!owner || !c.account) return
  let final: Data | undefined
  for (let i = 0; i < 20; i++) {
    const d = read()
    if (!d || d.syncing !== owner || signal?.aborted) return
    const sent = changes(d, owner)
    const result = await request(
      c,
      '/api/kalender/huske-sync',
      sent.length ? { changes: sent, account: c.account } : undefined,
      signal
    )
    const rows = snapshot(result, c.account)
    // En annen mobilhandling kan ha lagret mens vi ventet. Les på nytt før vi skriver.
    if (signal?.aborted) return
    if (JSON.stringify(read()) !== JSON.stringify(d)) continue
    const next = reconcile(d, owner, rows, sent, result.rejected)
    if (JSON.stringify(next) !== JSON.stringify(d)) save(next)
    final = next
    if (!changes(next, owner).length) return final
  }
  throw Error('Flere endringer venter')
}
