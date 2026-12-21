// Expo generates a new Gradle project on every release.
module.exports = function withPasskey(config) {
  const { withAndroidManifest, withAppBuildGradle, withMainApplication } = require(require.resolve('expo/config-plugins', { paths: [config._internal.projectRoot] }));
  delDomene(config, withAndroidManifest);
  withAppBuildGradle(config, mod => {
    if (!mod.modResults.contents.includes('android-login')) mod.modResults.contents += `
android.sourceSets.main.java.srcDirs("../../../../sdk/android-login/common", "../../../../sdk/android-login/expo")
dependencies {
    implementation "androidx.credentials:credentials:1.5.0"
    implementation "androidx.credentials:credentials-play-services-auth:1.5.0"
    implementation "com.squareup.okhttp3:okhttp:4.12.0"
}
`;
    return mod;
  });
  return withMainApplication(config, mod => {
    const marker = 'PackageList(this).packages.apply {';
    const add = 'add(no.kristo.skjold.login.SkjoldPackage())';
    if (!mod.modResults.contents.includes(marker)) throw new Error('Fant ikke pakkelisten for SkjoldPasskey');
    if (!mod.modResults.contents.includes(add))
      mod.modResults.contents = mod.modResults.contents.replace(marker, marker + '\n          ' + add);
    return mod;
  });
};

function delDomene(config, withAndroidManifest) {
  const gruppe = 'no.kristo.skjold.installasjon';
  const ios = config.ios ||= {};
  const rett = ios.entitlements ||= {};
  rett['keychain-access-groups'] = [...new Set([
    ...(rett['keychain-access-groups'] || ['$(AppIdentifierPrefix)$(PRODUCT_BUNDLE_IDENTIFIER)']),
    '$(AppIdentifierPrefix)' + gruppe
  ])];
  config.extra = { ...config.extra, domeneGruppe: config.extra?.domeneGruppe || (ios.appleTeamId && ios.appleTeamId + '.' + gruppe) };
  withAndroidManifest(config, mod => {
    const m = mod.modResults.manifest;
    const providers = m.application[0].provider ||= [];
    const navn = 'no.kristo.skjold.login.Domene';
    if (!providers.some(p => p.$['android:name'] === navn))
      providers.push({ $: { 'android:name':navn, 'android:authorities':'${applicationId}.skjolddomene', 'android:exported':'true' } });
    const q = m.queries ||= [{}];
    const pakker = q[0].package ||= [];
    for (const app of ['bilder','drive','musikk','dokument','regneark','presentasjon','kontor','huske','nettleser','huske.mobil','media','torden','notat','skriv','no.kristo.finanshub','no.kristo.kalender']) {
      const pkg = app.startsWith('no.') ? app : 'no.kristo.skjold.' + app;
      if (!pakker.some(p => p.$['android:name'] === pkg)) pakker.push({ $:{'android:name':pkg} });
    }
    return mod;
  });
}
