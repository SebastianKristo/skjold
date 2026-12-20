// Expo generates a new Gradle project on every release.
module.exports = function withPasskey(config) {
  const { withAppBuildGradle, withMainApplication } = require(require.resolve('expo/config-plugins', { paths: [config._internal.projectRoot] }));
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
