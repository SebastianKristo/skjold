// expo-network 58 velger første grensesnitt. VPN kan stå foran Wi-Fi på
// iOS, og Android kan melde både Wi-Fi og mobil på den aktive ruten.
const fs = require('node:fs');
const path = require('node:path');

const filer = {
  ios: 'ios/NetworkType.swift',
  android: 'android/src/main/java/expo/modules/network/NetworkModule.kt',
};

function rettNett(kode, plattform) {
  const [fra, til] = plattform === 'ios' ? [
    '    .other,\n    .wifi,\n    .cellular,\n    .loopback,\n    .wiredEthernet,',
    '    .wifi,\n    .wiredEthernet,\n    .cellular,\n    .other,\n    .loopback,',
  ] : [
    `      netCapabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> NetworkStateType.CELLULAR
      netCapabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || netCapabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI_AWARE) -> NetworkStateType.WIFI`,
    `      netCapabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) &&
        (!netCapabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ||
          netCapabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)) -> NetworkStateType.WIFI
      netCapabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> NetworkStateType.CELLULAR`,
  ];
  if (kode.includes(til)) return kode;
  if (kode.split(fra).length !== 2) throw Error('Kontroller Wi-Fi etter oppdatering av expo-network på ' + plattform);
  return kode.replace(fra, til);
}

// iOS bygger det innsjekkede prosjektet, Android kjører prebuild.
// Begge installerer pakkene før kompilering.
if (require.main === module) {
  const rot = path.dirname(require.resolve('expo-network/package.json'));
  for (const [plattform, fil] of Object.entries(filer)) {
    const sti = path.join(rot, fil);
    const kode = fs.readFileSync(sti, 'utf8');
    const ny = rettNett(kode, plattform);
    if (kode !== ny) fs.writeFileSync(sti, ny);
  }
}
module.exports = { rettNett, filer };
