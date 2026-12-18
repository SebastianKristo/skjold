const { withDangerousMod } = require('expo/config-plugins')
const fs = require('node:fs/promises')
const path = require('node:path')
const icons = {
  index: 'M4 20h16 M2 16h20 M6 16a6 6 0 0 1 12 0 M12 3v3 M3 7l2 2 M21 7l-2 2',
  kalender: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2 M3 10h18 M8 3v4 M16 3v4 M8 15h2 M14 15h2',
  vaner: 'M21 12a9 9 0 1 1-3-7 M18 2v4h-4 M8 12l3 3 5-6',
  lister: 'M9 6h12 M9 12h12 M9 18h12 M3 6h1 M3 12h1 M3 18h1',
  sok: 'M17 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0 M15 15l6 6',
}
module.exports = (config) =>
  withDangerousMod(config, [
    'android',
    async (mod) => {
      const dir = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/drawable')
      await fs.mkdir(dir, { recursive: true })
      for (const [name, d] of Object.entries(icons)) {
        await fs.writeFile(
          path.join(dir, 'huske_' + name + '.xml'),
          `<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">
 <path android:strokeColor="#FFFFFFFF" android:strokeWidth="1.8" android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="${d}"/>
</vector>`
        )
      }
      return mod
    },
  ])
