// Bare i den midlertidige arbeidskopien på byggetjeneren.
const fs = require('node:fs')
const { PNG } = require('pngjs')
const config = JSON.parse(fs.readFileSync('app.json', 'utf8'))
const { ios } = config.expo
if (
  ios.bundleIdentifier !== 'no.kristo.skjold.huske.mobil' ||
  ios.bundleIdentifier !== process.env.BUNDLE_ID ||
  !/^[1-9]\d+$/.test(process.env.BUILD)
)
  throw Error('Feil app eller byggnummer')
ios.buildNumber = process.env.BUILD
ios.config = { ...ios.config, usesNonExemptEncryption: false }
// Samme tre former som Huske-merket i Art.tsx, på ugjennomsiktig bakgrunn.
const image = new PNG({ width: 1024, height: 1024 })
for (let y = 0; y < 1024; y++)
  for (let x = 0; x < 1024; x++) {
    const u = (x - 512) / 36 + 12,
      v = (y - 512) / 36 + 12
    const mark =
      (u >= 4 && u <= 11 && v >= 3 && (v <= 13 || (u - 4) ** 2 + (v - 13) ** 2 <= 49)) ||
      (u >= 14 && u <= 20 && v >= 3 && v <= 10 && (v <= 4 || (u - 20) ** 2 + (v - 4) ** 2 <= 36)) ||
      (u >= 14 && v <= 20 && (u - 14) ** 2 + (v - 20) ** 2 <= 49)
    image.data.writeUInt32BE(mark ? 0xf0c46aff : 0x0b0b0cff, 4 * (1024 * y + x))
  }
fs.writeFileSync('huske-ios.png', PNG.sync.write(image, { colorType: 2 }))
ios.icon = './huske-ios.png'
fs.writeFileSync('app.json', JSON.stringify(config, null, 2))
