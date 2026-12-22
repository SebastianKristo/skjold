// Expo SDK 58 sender ekstra felt videre til UploadOptions, men mangler
// URLRequest.allowsCellularAccess. Behold Expos fremdrift, avbrudd og multipart.
// Stopp iOS-bygget hvis strukturen endres ved oppgradering.
const { withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

function leggTilWifiValg(rot) {
  const mappe = path.join(path.dirname(require.resolve('expo-file-system/package.json', { paths: [rot] })), 'ios/Legacy');
  for (const [fil, start, tillegg] of [
    ['FileSystemLegacyRecords.swift', 'struct UploadOptions: Record {', '@Field var allowsCellularAccess: Bool = true'],
    ['NetworkingHelpers.swift', 'var request = createUrlRequest(url: targetUrl, headers: options.headers)', 'request.allowsCellularAccess = options.allowsCellularAccess'],
  ]) {
    const sti = path.join(mappe, fil);
    const kode = fs.readFileSync(sti, 'utf8');
    const endret = start + '\n  ' + tillegg;
    if (kode.includes(endret)) continue;
    if (kode.split(start).length !== 2) throw Error('Sjekk Wi-Fi-valget i expo-file-system før bygg av ' + fil);
    fs.writeFileSync(sti, kode.replace(start, endret));
  }
}

module.exports = config => withDangerousMod(config, ['ios', async mod => {
  leggTilWifiValg(mod.modRequest.projectRoot);
  return mod;
}]);
