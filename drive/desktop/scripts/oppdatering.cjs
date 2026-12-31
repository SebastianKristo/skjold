// Oppdateringsindeks for både NSIS- og MSI-installasjoner.
const fs = require('node:fs');
const {version} = require('../src-tauri/tauri.conf.json');
const base = 'https://github.com/SebastianKristo/skjold/releases/download/drive-windows-latest/';
function pakke(ext) {
  const navn = `SkjoldDrive-${version}-x64.${ext}`;
  const signature = fs.readFileSync('ut/' + navn + '.sig', 'utf8').trim();
  const kommentar = Buffer.from(signature, 'base64').toString('utf8').split('\n')[2];
  if (!kommentar?.split('\t').includes('version:' + version)) throw Error('Versjonen mangler i signaturen');
  return {signature, url: base + navn};
}
const exe = pakke('exe');
const platforms = {'windows-x86_64-nsis':exe, 'windows-x86_64-msi':pakke('msi'), 'windows-x86_64':exe};
fs.writeFileSync('ut/latest.json', JSON.stringify({version, pub_date:new Date().toISOString(), platforms}, null, 2));
