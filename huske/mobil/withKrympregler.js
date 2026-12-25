const { withDangerousMod } = require('expo/config-plugins')
const fs = require('node:fs/promises')
const path = require('node:path')

// R8 krymper release-bygget. WorkManager (bakgrunnssynken) lager databasen sin med refleksjon, og uten disse reglene
// fjernes konstruktøren, slik at appen krasjer før den rekker å åpne seg. Samme regler som i Skjold Bilder.
const regler = `
# Huske: behold det WorkManager og bakgrunnssynken lager med refleksjon.
-keep class androidx.work.impl.WorkDatabase_Impl { <init>(...); }
-keep class * extends androidx.room.RoomDatabase { <init>(...); }
-keep class androidx.work.** { *; }
-keep class expo.modules.backgroundtask.** { *; }
-keep class expo.modules.taskManager.** { *; }
`

module.exports = (config) =>
  withDangerousMod(config, [
    'android',
    async (mod) => {
      const fil = path.join(mod.modRequest.platformProjectRoot, 'app/proguard-rules.pro')
      const gammel = await fs.readFile(fil, 'utf8').catch(() => '')
      if (!gammel.includes('# Huske: behold')) await fs.writeFile(fil, gammel + regler)
      return mod
    },
  ])
