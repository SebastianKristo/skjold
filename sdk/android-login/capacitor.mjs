// Run after cap sync from the Capacitor root. Notat generates MainActivity at build time.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = resolve('android/app');
const sdk = relative(dir, fileURLToPath(new URL('.', import.meta.url)));
const file = dir + '/build.gradle';
const gradle = readFileSync(file,'utf8');
if (!gradle.includes('android-login')) writeFileSync(file,gradle + `
android.sourceSets.main.java.srcDirs("${sdk}/common", "${sdk}/cap")
dependencies {
    implementation "androidx.credentials:credentials:1.5.0"
    implementation "androidx.credentials:credentials-play-services-auth:1.5.0"
    implementation "com.squareup.okhttp3:okhttp:4.12.0"
}
`);
const java = dir + '/src/main/java/';
const main = java + readdirSync(java,{recursive:true}).find(x=>x.endsWith('MainActivity.java'));
const src = readFileSync(main,'utf8');
if (!src.includes('PasskeyPlugin')) {
  const marker = 'extends BridgeActivity {';
  if (!src.includes(marker) || src.includes('onCreate(')) throw Error('Uventet MainActivity');
  writeFileSync(main,src.replace(marker,marker + `
    @Override public void onCreate(android.os.Bundle state) {
        registerPlugin(no.kristo.skjold.login.PasskeyPlugin.class);
        super.onCreate(state);
    }
`));
}

const manifest = dir + '/src/main/AndroidManifest.xml';
const xml = readFileSync(manifest,'utf8');
if (!xml.includes('.skjolddomene')) {
  const apper = ['bilder','drive','musikk','dokument','regneark','presentasjon','kontor','huske','nettleser','huske.mobil','media','torden','notat','skriv'];
  const queries = '<package android:name="no.kristo.finanshub"/><package android:name="no.kristo.kalender"/>'+apper.map(n => '<package android:name="no.kristo.skjold.' + n + '"/>').join('\n');
  writeFileSync(manifest, xml.replace('</application>', '<provider android:name="no.kristo.skjold.login.Domene" android:authorities="${applicationId}.skjolddomene" android:exported="true"/></application>').replace('</manifest>', '<queries>'+queries+'</queries></manifest>'));
}
