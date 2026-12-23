// Appen, widgeten og klokka må ha samme byggnummer. Tell fra 2024 i UTC
// slik at sommertid ikke gir to bygg med samme nummer en høstkveld.
function buildNumber(now) {
  const day = Math.floor((now.getTime() - Date.UTC(2024, 0, 1)) / 86400000) + 1;
  if (!(day >= 1 && day <= 9999)) throw Error('Ugyldig dato for iOS-bygg');
  return [day, now.getUTCHours(), now.getUTCMinutes()].join('.');
}
if (require.main === module) console.log(buildNumber(new Date()));
module.exports = { buildNumber };
