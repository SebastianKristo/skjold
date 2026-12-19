import test from 'node:test'
import assert from 'node:assert/strict'
import { discovery, destination, profile, callback, DiscoveryError } from '../cloud.ts'
import { redirectSystemPath } from '../app/+native-intent.ts'
test('Cloud finner Lab som betjener kalenderen, uten manuelt adressefelt', () => {
  const u = new URL(discovery('xyz', 'lab'))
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
  assert.deepEqual(profile({user: p}, '5'), profile(p, '5'))
  assert.deepEqual(profile(p, '5'), { name: 'Kari', avatar: p.avatarUrl })
  assert.equal(profile({ ...p, avatarUrl: 'https://example.org/photo' }, '5').avatar, undefined)
})
