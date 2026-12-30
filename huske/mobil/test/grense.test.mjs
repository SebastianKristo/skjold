// Serveren svarer 429 når grensen er nådd, og Skjold OS svarer 401 med ren tekst uten økt. Køen skal bli stående begge ganger.
import test from 'node:test'
import assert from 'node:assert/strict'
import { NettFeil, synk } from '../synk6.ts'
import { tomtLager, utfor } from '../modell.ts'
const EIER = '["https://huske.eksempel.no","1"]', c = { origin: 'https://huske.eksempel.no', token: 't', account: '1' }
for (const [status, kropp] of [[429, '{"error":"For mange forespørsler. Vent litt."}'], [401, 'Ikke innlogget'], [503, '<html>']])
  test(status + ' beholder køen og sender det samme på nytt', async () => {
    const ekte = globalThis.fetch, sendt = []
    let l = utfor({ ...tomtLager(EIER), rev: 5 }, [{ kind: 'task', id: 'a', ny: { title: 'Husk' } }]).lager, stopp = true
    globalThis.fetch = async (u, o) => {
      if (o.method !== 'POST') return Response.json({ rev: 6, items: [], lists: l.list.map((x) => x.id) })
      const b = JSON.parse(o.body); sendt.push(b.ops)
      return stopp ? new Response(kropp, { status }) : Response.json({ rev: 6, results: b.ops.map((x) => ({ op: x.op, status: 'ok' })) })
    }
    try {
      const lagring = { les: () => l, lagre: (n) => { l = n } }
      await assert.rejects(synk(c, EIER, 'klient', lagring), (e) => e instanceof NettFeil && e.status === status)
      assert.equal(l.ko.length, 1)
      assert.equal(l.task[0].title, 'Husk')
      stopp = false
      await synk(c, EIER, 'klient', lagring)
      assert.equal(l.ko.length, 0)
      assert.deepEqual(sendt[1], sendt[0])
    } finally { globalThis.fetch = ekte }
  })
