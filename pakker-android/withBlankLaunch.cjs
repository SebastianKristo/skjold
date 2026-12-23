const { withFinalizedMod } = require("expo/config-plugins");
const fs = require("node:fs"),
  path = require("node:path");
// Android requires an icon resource even when the JS vector animation supplies the logo.
module.exports = (config) =>
  withFinalizedMod(config, [
    "android",
    async (config) => {
      const dir = path.join(
        config.modRequest.platformProjectRoot,
        "app/src/main/res/drawable",
      );
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, "splashscreen_logo.xml"),
        '<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle"><size android:height="96dp" android:width="96dp"/><solid android:color="@android:color/transparent"/></shape>',
      );
      return config;
    },
  ]);
