import test from 'node:test'
import assert from 'node:assert/strict'
import { forrige, forsteSide, medDomene, tolkSist, vert } from '../inngang.ts'

test('Lagret konto fra forrige innlogging godtas bare med navn og HTTPS-server', () => {
  assert.deepEqual(tolkSist('{"navn":" Test Person ","origin":"https://huske.eksempel.no","token":"x"}'), {
    navn: 'Test Person',
    origin: 'https://huske.eksempel.no',
  })
  for (const feil of [null, '', 'tull', '{"navn":"","origin":"https://a.no"}', '{"navn":"A","origin":"http://a.no"}', '{"navn":"A","origin":"https://a.no/sti"}'])
    assert.equal(tolkSist(feil), null)
  assert.equal(vert('https://huske.eksempel.no:8443'), 'huske.eksempel.no:8443')
  assert.equal(vert('ugyldig'), '')
})

test('Første side følger oppsett, lagret konto og kalendertilkobling', () => {
  const sist = { navn: 'Test', origin: 'https://huske.eksempel.no' }
  assert.equal(forsteSide(false, null, false), 'velkomst')
  assert.equal(forsteSide(false, null, true), 'start')
  assert.equal(forsteSide(false, null, true, false), 'server')
  assert.equal(forsteSide(false, null, false, false), 'velkomst')
  assert.equal(forsteSide(false, sist, false), 'tilbake')
  assert.equal(forsteSide(true, sist, false), 'logg')
})

test('Tilbake ender alltid på første side og lukker derfra', () => {
  assert.equal(forrige('velkomst', false, null, false), null)
  assert.equal(forrige('logg', false, null, false), 'start')
  assert.equal(forrige('start', false, null, false), 'velkomst')
  assert.equal(forrige('server', false, null, false), 'start')
  assert.equal(forrige('os', false, null, false), 'metoder')
  assert.equal(forrige('lokal', false, null, false), 'server')
  assert.equal(forrige('metoder', false, null, true), 'logg')
  assert.equal(forrige('logg', false, null, true), 'start')
  assert.equal(forrige('start', false, null, true), null)
  assert.equal(forrige('server', false, null, true, false), null)
  assert.equal(forrige('server', false, null, false, false), 'velkomst')
  assert.equal(forrige('server', true, null, true), 'logg')
  assert.equal(forrige('logg', false, { navn: 'Test', origin: 'https://a.no' }, true), 'start')
})

test('Uten Skjold-domene kommer domenefeltet før innloggingsvalgene', () => {
  for (const side of ['start', 'logg', 'metoder', 'os']) assert.equal(medDomene(side, false, false), 'server')
  for (const side of ['velkomst', 'server', 'lokal', 'tilbake']) assert.equal(medDomene(side, false, false), side)
  assert.equal(medDomene('logg', false, true), 'logg')
  assert.equal(medDomene('logg', true, false), 'logg')
})
