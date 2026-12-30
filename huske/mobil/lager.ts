// Den ene butikken appen bruker. ID-er kommer fra telefonens sikre tilfeldighet.
import * as Crypto from 'expo-crypto'
import { lagButikk } from './butikk'
import { filer, lesForrige } from './filer'
import { brukId } from './modell'
brukId(() => Crypto.randomUUID())
export const butikk = lagButikk(filer, lesForrige)
