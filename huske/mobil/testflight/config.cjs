// Bare i den midlertidige arbeidskopien på byggetjeneren.
const fs = require('node:fs')
const config = JSON.parse(fs.readFileSync('app.json', 'utf8'))
const { ios } = config.expo
if (
  ios.bundleIdentifier !== 'no.kristo.skjold.huske' ||
  ios.bundleIdentifier !== process.env.BUNDLE_ID ||
  !/^[1-9]\d+$/.test(process.env.BUILD)
)
  throw Error('Feil app eller byggnummer')
config.expo.version = '5.10.23'
ios.buildNumber = process.env.BUILD
ios.config = { ...ios.config, usesNonExemptEncryption: false }
fs.writeFileSync('app.json', JSON.stringify(config, null, 2))
