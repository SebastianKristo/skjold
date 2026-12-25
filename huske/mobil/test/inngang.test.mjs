import test from 'node:test'
import assert from 'node:assert/strict'
import { forrige, forsteSide, igjen, medDomene, punkter, tolkSist, vert } from '../inngang.ts'
import { kanSoke, tolkSoknad, trinn } from '../soknad.ts'
import { SOKNAD } from '../innloggingTekster.ts'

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

const sist = { navn: 'Test', origin: 'https://huske.eksempel.no' }

test('Første side følger lagret konto, domene og kalendertilkobling', () => {
  assert.equal(forsteSide(false, null, false), 'domene')
  assert.equal(forsteSide(false, null, true), 'logg')
  assert.equal(forsteSide(false, sist, false), 'tilbake')
  assert.equal(forsteSide(true, sist, false), 'logg')
})

test('Tilbake ender alltid på første side og lukker derfra', () => {
  assert.equal(forrige('domene', false, null, false), null)
  assert.equal(forrige('lokal', false, null, false), 'domene')
  assert.equal(forrige('logg', false, null, true), null)
  assert.equal(forrige('domene', false, null, true), 'logg')
  for (const side of ['kode', 'soknad']) assert.equal(forrige(side, false, null, true), 'logg')
  assert.equal(forrige('tilbake', false, sist, true), null)
  assert.equal(forrige('logg', false, sist, true), 'tilbake')
  assert.equal(forrige('domene', false, sist, false), 'tilbake')
  assert.equal(forrige('logg', true, sist, true), null)
  assert.equal(forrige('domene', true, null, false), 'logg')
  // Uansett hvor brukeren er, kommer Tilbake til slutt til første side.
  for (const konto of [null, sist]) for (const har of [true, false]) for (const start of ['domene', 'logg', 'kode', 'soknad', 'lokal']) {
    let side = start, steg = 0
    while (side && steg++ < 9) side = forrige(side, false, konto, har)
    assert.equal(side, null, start)
  }
})

test('Uten Skjold-domene kommer domenefeltet før innloggingsvalgene', () => {
  for (const side of ['logg', 'kode', 'soknad']) assert.equal(medDomene(side, false, false), 'domene')
  for (const side of ['domene', 'lokal', 'tilbake']) assert.equal(medDomene(side, false, false), side)
  assert.equal(medDomene('logg', false, true), 'logg')
  assert.equal(medDomene('logg', true, false), 'logg')
})

test('Ett punkt i oppsettet er åpent om gangen', () => {
  assert.deepEqual(punkter('domene'), ['na', 'venter', 'venter'])
  assert.deepEqual(punkter('logg'), ['ferdig', 'na', 'venter'])
  for (const side of ['domene', 'logg', 'kode', 'soknad', 'lokal', 'tilbake']) assert.equal(punkter(side).filter((p) => p === 'na').length, 1)
  assert.deepEqual([igjen(180000), igjen(61000), igjen(500), igjen(-1)], ['3:00', '1:01', '0:01', '0:00'])
})

test('Søknaden om konto har alle tilstandene og gjelder ett domene', () => {
  assert.deepEqual(Object.keys(SOKNAD), ['ny', 'apnet', 'sendt', 'venter', 'godkjent', 'avslatt', 'utlopt'])
  for (const s of Object.keys(SOKNAD)) assert.equal(trinn(s).filter((p) => p === 'na').length, 1, s)
  assert.deepEqual(trinn('sendt'), ['ferdig', 'na', 'venter'])
  assert.deepEqual(trinn('godkjent'), ['ferdig', 'ferdig', 'na'])
  assert.deepEqual(['ny', 'sendt', 'venter', 'godkjent', 'avslatt', 'utlopt'].filter(kanSoke), ['ny', 'avslatt', 'utlopt'])
  assert.deepEqual(tolkSoknad('{"domene":"eksempel.no","sendt":5,"navn":"x"}', 'eksempel.no'), { domene: 'eksempel.no', sendt: 5 })
  for (const [l, d] of [[null, 'eksempel.no'], ['tull', 'eksempel.no'], ['{"domene":"eksempel.no","sendt":5}', 'annet.no'], ['{"domene":"eksempel.no"}', 'eksempel.no'], ['{"domene":"eksempel.no","sendt":5}', null]])
    assert.equal(tolkSoknad(l, d), null)
})
