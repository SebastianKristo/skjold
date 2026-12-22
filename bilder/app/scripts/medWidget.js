const { withEntitlementsPlist, withFinalizedMod } = require('expo/config-plugins');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'),
  path = require('node:path');
module.exports = (config) => {
  config = withEntitlementsPlist(config, (mod) => {
    const field = 'com.apple.security.application-groups';
    mod.modResults[field] = [...new Set([...(mod.modResults[field] || []), 'group.no.kristo.skjold.bilder'])];
    return mod;
  });
  return withFinalizedMod(config, [
    'ios',
    async (mod) => {
      const cwd = mod.modRequest.platformProjectRoot;
      const env = { ...process.env };
      const home = ['/opt/homebrew', '/usr/local'].map((p) => p + '/opt/cocoapods/libexec').find((p) => fs.existsSync(p));
      if (home) env.GEM_HOME = home;
      execFileSync('ruby', [path.join(__dirname, 'widget.rb'), mod.version, mod.ios.buildNumber], { cwd, env, stdio: 'inherit' });
      return mod;
    },
  ]);
};
