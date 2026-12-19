import test from 'node:test'
import assert from 'node:assert/strict'
import { distribute } from './group.mjs'
const bundle = 'no.kristo.skjold.huske'
function fake({ internal = true, valid = true, members = true } = {}) {
  let writes = 0
  const api = async (url, options) => {
    if (url.startsWith('/v1/apps?')) return { data: [{ id: 'app', attributes: { bundleId: bundle } }] }
    if (url.startsWith('/v1/builds?'))
      return {
        data: [
          { id: 'new', attributes: { processingState: valid ? 'VALID' : 'INVALID', version: '23' } },
        ],
      }
    if (url.startsWith('/v1/apps/app/betaGroups?'))
      return { data: [{ id: 'group', attributes: { name: 'Kaniner', isInternalGroup: internal } }] }
    if (url.includes('/betaTesters?')) return { data: members ? [{}] : [] }
    if (url.includes('/builds?')) return { data: writes ? [{ id: 'new' }] : [] }
    assert.equal(url, '/v1/betaGroups/group/relationships/builds')
    assert.equal(options.method, 'POST')
    assert.equal(JSON.parse(options.body).data[0].id, 'new')
    writes++
  }
  return { run: () => distribute(api, bundle, '23', 'Kaniner'), count: () => writes }
}
test('Tildeler bare én gang og kontrollerer gruppen etterpå', async () => {
  const f = fake()
  await f.run()
  await f.run()
  assert.equal(f.count(), 1)
})
test('Ingen deling ved avvist bygg, ekstern eller tom gruppe', async () => {
  for (const option of [{ internal: false }, { valid: false }, { members: false }]) {
    const f = fake(option)
    await assert.rejects(f.run)
    assert.equal(f.count(), 0)
  }
})

test('Avviser den separate Mobil-appen før kontakt med Apple', async () => {
  await assert.rejects(distribute(assert.fail, bundle + '.mobil', '23', 'Kaniner'), /Feil app/)
})
