import { finnApp, lagAsc, ventPaaBygg } from '../../../scripts/testflight/asc.mjs'
import { pathToFileURL } from 'node:url'

export async function distribute(asc, bundle, number, name) {
  if (bundle !== 'no.kristo.skjold.huske.mobil' || !/^[1-9]\d+$/.test(number))
    throw Error('Feil app eller byggnummer')
  const app = await finnApp(asc, bundle)
  if (!app) throw Error('Fant ikke Huske Mobil i App Store Connect')
  const build = await ventPaaBygg(
    asc,
    app.id,
    { bygg: number, plattform: 'IOS', bundle },
    Date.now() + 45 * 60000
  )
  if (build?.attributes.processingState !== 'VALID' || build.attributes.version !== number)
    throw Error('Apple har ikke godkjent dette bygget ennå. Kontroller TestFlight-statusen.')
  const groups = await asc(`/v1/apps/${app.id}/betaGroups?limit=200`)
  const group = groups.data.find((g) => g.attributes.isInternalGroup && g.attributes.name === name)
  if (!group) throw Error(`Opprett den interne gruppen «${name}» i TestFlight og legg til eieren.`)
  const path = `/v1/betaGroups/${group.id}`
  if (!(await asc(path + '/betaTesters?limit=1')).data.length)
    throw Error('Legg til eieren i den interne testgruppen.')
  const hasBuild = async () =>
    (await asc(path + '/builds?limit=200')).data.some((b) => b.id === build.id)
  if (!(await hasBuild())) {
    if (!group.attributes.hasAccessToAllBuilds)
      await asc(path + '/relationships/builds', {
        method: 'POST',
        body: JSON.stringify({ data: [{ type: 'builds', id: build.id }] }),
      })
    if (!(await hasBuild()))
      throw Error('Bygget er ikke synlig i gruppen ennå. Kjør utdelingsjobben på nytt.')
  }
  console.log('Bekreftet i intern testgruppe:', number)
}
if (import.meta.url === pathToFileURL(process.argv[1]).href)
  await distribute(
    lagAsc(),
    process.env.BUNDLE_ID,
    process.env.BUILD,
    process.env.GROUP || 'Huske Mobil'
  )
