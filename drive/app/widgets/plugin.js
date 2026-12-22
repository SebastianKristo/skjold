const { withPodfile } = require('expo/config-plugins');
module.exports = config => withPodfile(config, mod => {
  const line = "require_relative '../widgets/extension'";
  if (!mod.modResults.contents.includes(line)) mod.modResults.contents += '\n' + line + '\n';
  return mod;
});
