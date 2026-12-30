import test from 'node:test'
import assert from 'node:assert/strict'
import { avatarSource, discovery, destination, profile, callback, DiscoveryError } from '../cloud.ts'
import { redirectSystemPath } from '../app/+native-intent.ts'
test('Cloud finner Lab som betjener kalenderen, uten manuelt adressefelt', () => {
  const u = new URL(discovery('xyz', 'lab', 'https://hjem.eksempel.no'))
  assert.equal(u.pathname, '/finn-tjeneste')
  assert.equal(u.searchParams.get('tjeneste'), 'lab')
  assert.equal(u.searchParams.get('redirect_uri'), callback)
  const result = callback + '?state=xyz&server=https%3A%2F%2Flab.example.org%2F'
  assert.equal(destination(result, 'xyz'), 'https://lab.example.org')
  assert.equal(redirectSystemPath({ path: result }), '/')
  assert.throws(() => destination(callback + '?state=xyz&error=ingen', 'xyz'), DiscoveryError)
})
test('Avviser uventede returer og usikre adresser', () => {
  for (const url of [
    'other://finn?state=a',
    'skjoldhuskemobil://other?state=a',
    callback + '?state=b',
    callback + '?state=a&state=b',
    callback + '?state=a&error=avbrutt',
    callback + '?state=a&server=https://b.example.org',
  ])
    assert.throws(() => destination(url + '&server=https://a.example.org', 'a'))
  for (const url of [
    'http://example.org',
    'https://example.org/sti',
    'https://bruker@example.org',
    'example.org',
  ])
    assert.throws(() => destination(callback + '?state=a&server=' + encodeURIComponent(url), 'a'))
})
test('Henter bare profil for rett bruker med lokalt bildeendepunkt', () => {
  const p = { id: 5, name: 'Kari', avatarUrl: '/api/me/avatar?v=abc123def987' }
  assert.equal(profile(p, '6'), null)
  assert.deepEqual(profile({ user: p }, '5'), profile(p, '5'))
  assert.deepEqual(profile(p, '5'), { name: 'Kari', avatar: p.avatarUrl })
  assert.equal(profile({ ...p, avatarUrl: 'https://example.org/photo' }, '5').avatar, undefined)
})

test('Profilbildet godtas bare fra egen server og fra Skjold Cloud på brukerens domene', () => {
  const c = { origin: 'https://huske.example.org', token: 'test' }, sky = 'https://hjem.example.org/oauth/bilde/abc-123?v=abc123def987'
  const bilde = (avatarUrl, domene = 'example.org') => profile({ user: { id: 'abc', avatarUrl } }, 'abc', { origin: c.origin, domene }).avatar
  // Bildet fra Cloud hentes uten tilgangen til Huske.
  assert.deepEqual(avatarSource(bilde(sky), c), { uri: sky })
  assert.equal(avatarSource(bilde('/api/me/avatar?v=abc123'), c).headers.Authorization, 'Bearer test')
  assert.deepEqual(avatarSource(bilde(c.origin + '/api/me/avatar?v=abc123'), c), { uri: c.origin + '/api/me/avatar?v=abc123', headers: { Authorization: 'Bearer test' } })
  for (const [url, domene] of [[sky, 'example.com'], [sky, null], [sky.replace('org/', 'org.example.com/'), 'example.org'], [sky.replace('https', 'http'), 'example.org'], [sky.replace('bilde/', 'bilde/../'), 'example.org'],
    [sky.replace('hjem.', ''), 'example.org'], ['https://annen.example.org/api/me/avatar?v=abc123', 'example.org'], [c.origin + '.example.com/api/me/avatar?v=abc123', 'example.org'], ['/api/me/avatar?v=abc&x=1', 'example.org']])
    assert.equal(bilde(url, domene), undefined, url)
})

test('Finner Kalender automatisk og bruker registrert innloggingsadresse', async () => {
  const { calendarOrigin } = await import('../cloud.ts')
  const calendar = { id: 'kalender', kind: 'skjold-kalender', url: 'https://kal.example.org/kalender/' }
  const lab = { id: 'lab', kind: 'skjold-lab', url: 'https://lab.example.org' }
  assert.equal(calendarOrigin({ apps: [calendar, lab] }), lab.url)
  assert.equal(calendarOrigin({ apps: [calendar] }), 'https://kal.example.org')
  assert.equal(calendarOrigin({ apps: [lab] }), undefined)
  assert.equal(
    calendarOrigin({ apps: [{ ...calendar, url: 'http://example.org/kalender/' }] }),
    undefined
  )
})
