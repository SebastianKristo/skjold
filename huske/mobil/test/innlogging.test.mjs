import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { FUNKSJONER, KONTRAKT, PARING_MS, harDemo, paringsUtfall, tilstand, utfall } from '../innloggingKontrakt.ts'
import { APPNAVN, METODE, PORT, RUTER, TJENESTE, osFraTjeneste, skjoldCloud, skjoldOS, tjenesteAdresse } from '../innloggingPlassholder.ts'
import { NOKKEL, tolkDomene } from '../domene.ts'
import { MELDING } from '../innloggingTekster.ts'

test('Huske følger kontraktversjon 0.4 og har alle funksjonene', () => {
  assert.equal(KONTRAKT, '0.4')
  assert.deepEqual([TJENESTE, PORT, PARING_MS], ['huske', 18383, 180000])
  assert.deepEqual(FUNKSJONER.F9.ruter, ['/session/huske', '/finans/api/auth/logout'])
  assert.deepEqual(Object.keys(FUNKSJONER), ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'V1', 'V2', 'V3'])
  assert.deepEqual(
    Object.fromEntries(Object.entries(FUNKSJONER).map(([id, f]) => [id, f.sted])),
    { F1: 'nettleser', F2: 'nettleser', F3: 'nettleser', F4: 'nettleser', F5: 'app', F6: 'nettleser',
      F7: 'nettleser', F8: 'app', F9: 'app', V1: 'app', V2: 'app', V3: 'app' }
  )
  for (const f of Object.values(FUNKSJONER)) assert.ok(!f.ruter.some((r) => /^https?:/.test(r)), 'ingen fast adresse i rutene')
  assert.ok(Object.values(FUNKSJONER).every((f) => f.sted !== 'mangler'))
})

test('laget gir kontraktens tilstander', () => {
  assert.equal(tilstand({ harServer: false, tilkoblet: false, venter: false }), 'ingen-server')
  assert.equal(tilstand({ harServer: true, tilkoblet: false, venter: false }), 'klar')
  assert.equal(tilstand({ harServer: true, tilkoblet: false, venter: true }), 'venter')
  assert.equal(tilstand({ harServer: true, tilkoblet: true, venter: true }), 'innlogget')
  assert.equal(tilstand({ harServer: true, tilkoblet: false, venter: false, nettoppLoggetUt: true }), 'utlogget')
})

test('feil fra kontoen, paringen og nettet blir kontraktens feil', () => {
  const nett = new TypeError('Network request failed')
  const stopp = Object.assign(new Error('x'), { name: 'AbortError' })
  assert.equal(utfall(Error('Avbrutt')), 'avbrutt')
  assert.equal(utfall(stopp), 'avbrutt')
  assert.equal(utfall(Error('Avvist')), 'avslatt')
  assert.equal(utfall(Error('Serveren kunne ikke godkjenne innloggingen. Kontroller tilgangen i Skjold Cloud.')), 'avslatt')
  assert.equal(utfall(Error('Tiden er ute')), 'utlopt')
  assert.equal(utfall(Error('Feil kode')), 'feil-kode')
  assert.equal(utfall(nett), 'ingen-kontakt')
  assert.equal(utfall(Error('Fikk ikke kontakt med Huske-serveren. Sjekk adressen og nettforbindelsen.')), 'ingen-kontakt')
  assert.equal(utfall(Error('Ugyldig tilgang')), 'ingen-tilgang')
  assert.equal(utfall(Error('Adressen tilhører ikke en Huske-server.')), 'ingen-tilgang')
  assert.equal(utfall(Error('429')), 'for-mange-forsok')
  assert.equal(utfall(Error('Skriv en gyldig HTTPS-adresse uten sti.')), 'ugyldig-adresse')
  assert.equal(utfall(Error('Mangler domene')), 'ugyldig-adresse')
  assert.equal(utfall(Error('Ugyldig svar')), 'ugyldig-svar')
  assert.equal(utfall(Error('Kunne ikke lagre innloggingen. Lås opp telefonen og prøv igjen.')), 'lagring-feilet')
  assert.equal(utfall(Error('noe annet')), 'ukjent')
})

test('hver feil har sin egen melding', () => {
  const feil = ['avslatt', 'utlopt', 'feil-kode', 'ingen-kontakt', 'ingen-tilgang', 'for-mange-forsok', 'ugyldig-adresse', 'ugyldig-svar', 'lagring-feilet']
  for (const f of feil) assert.ok(MELDING[f]?.length > 10, f)
  assert.equal(new Set(Object.values(MELDING)).size, Object.keys(MELDING).length)
  assert.equal('avbrutt' in MELDING, false)
})

test('Skjold-domenet lagres slik det ble skrevet, i det delte lageret', () => {
  assert.equal(NOKKEL, 'skjold.installasjon.v1')
  assert.equal(tolkDomene(' Eksempel.no '), 'eksempel.no')
  assert.equal(tolkDomene('https://sky.eksempel.no/'), 'sky.eksempel.no')
  for (const feil of ['', 'eksempel', 'http://eksempel.no', 'eksempel.no/sti', 'eksempel.no:8443', 'bruker@eksempel.no', '192.168.1.20', null, 5])
    assert.equal(tolkDomene(feil), null, String(feil))
})

test('plassholderne regner ut adressene fra domenet', () => {
  assert.deepEqual([TJENESTE, APPNAVN, PORT], ['huske', 'Huske', 18383])
  assert.equal(skjoldCloud('eksempel.no'), 'https://hjem.eksempel.no')
  assert.equal(skjoldOS('eksempel.no'), 'https://eksempel.no')
  assert.equal(tjenesteAdresse('https://eksempel.no'), 'https://eksempel.no:18383')
  assert.equal(osFraTjeneste('https://eksempel.no:18383'), 'https://eksempel.no')
  assert.equal(RUTER.okt, '/session/huske')
  assert.equal(RUTER.godkjenn, '/mobil/Huske')
  assert.deepEqual(METODE, { F2: 'passkey', F3: 'qr', F4: 'passord', F7: 'reset' })
})

test('bare plassholderfilen har adresseregler, porter og Skjold-ruter', () => {
  // Pair.ts, FirstRun.tsx og Installasjon.tsx er generatorens og fellesskapets filer. Appen bruker dem ikke.
  const unntak = ['innloggingPlassholder.ts', 'Pair.ts', 'FirstRun.tsx', 'Installasjon.tsx']
  const forbudt = /hjem\.|18383|pair-(start|claim)|\/session\/|finn-tjeneste|auth\/skjold|auth\/token|auth\/logout|\/inn\?|\/mobil\/|api\/discovery/
  const mappe = new URL('..', import.meta.url)
  const filer = readdirSync(mappe).filter((f) => /\.tsx?$/.test(f) && !unntak.includes(f))
  assert.ok(filer.includes('account.ts') && filer.includes('SkjoldInngang.tsx'))
  for (const fil of filer) {
    const kode = readFileSync(new URL(fil, mappe), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
    assert.equal(forbudt.exec(kode)?.[0], undefined, fil)
  }
  for (const fil of ['account.ts', 'innlogging.ts', 'SkjoldInngang.tsx', 'useCalendar.ts', 'domeneLager.ts'])
    assert.ok(!/from '\.\/(Pair|FirstRun|Installasjon)'/.test(readFileSync(new URL(fil, mappe), 'utf8')), fil)
})

test('statuskodene fra paringen blir kontraktens feil', () => {
  assert.equal(paringsUtfall('start', 200), null)
  assert.equal(paringsUtfall('start', 400), 'ingen-tilgang')
  assert.equal(paringsUtfall('start', 403), 'ingen-tilgang')
  assert.equal(paringsUtfall('start', 429), 'for-mange-forsok')
  assert.equal(paringsUtfall('start', 500), 'ugyldig-svar')
  assert.equal(paringsUtfall('claim', 202, 1000), null)
  assert.equal(paringsUtfall('claim', 200, 1000), null)
  assert.equal(paringsUtfall('claim', 404, 1000), 'avslatt')
  assert.equal(paringsUtfall('claim', 404, 180000), 'utlopt')
  assert.equal(paringsUtfall('claim', 401, 1000), 'utlopt')
  assert.equal(paringsUtfall('claim', 500, 1000), 'ugyldig-svar')
})

test('demo har ingen inngang på Android, og engangskode er egen tilstand', () => {
  assert.equal(harDemo('android'), false)
  assert.equal(harDemo('ios'), true)
  assert.equal(tilstand({ harServer: true, tilkoblet: false, venter: false, krevKode: true }), 'krever-kode')
})
