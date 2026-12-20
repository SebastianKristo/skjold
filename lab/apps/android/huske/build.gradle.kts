plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

// Skjold Huske: påminnelser og huskelister (lab/docs/huske-kontrakt.md). Egen app med eget ikon, som Kalender.
// Samme versjonering og signering som Homelab-appen (:app):
//   ./gradlew :huske:testDebugUnitTest                                     (tolkeren mot shared/testvektorer/huske-tolker.json)
//   ./gradlew :huske:assembleRelease -PversionCode=42                       (→ huske/build/outputs/apk/release/huske-release.apk)
val appVersionName = providers.gradleProperty("versionName").orNull?.takeIf { it.isNotBlank() } ?: rootProject.extra["appVersjon"] as String
val appVersionCode = providers.gradleProperty("versionCode").orNull?.toIntOrNull() ?: 1 // CI setter 1000 + kjøringens nummer

// Signering fra miljøet (ANDROID_KEYSTORE_*), regnet ut én gang i ../build.gradle.kts. Samme nøkkel som de andre appene.
@Suppress("UNCHECKED_CAST")
val sign86 = rootProject.extra["sign86"] as Map<String, String>

android {
    sourceSets.getByName("main").java.srcDirs("../../../../sdk/android-login/common", "../../../../sdk/android-login/apps")
    namespace = "no.kristo.skjold.huske"
    compileSdk = 35

    defaultConfig {
        applicationId = "no.kristo.skjold.huske"
        minSdk = 26
        targetSdk = 35
        versionCode = appVersionCode
        versionName = appVersionName
    }

    signingConfigs {
        if (sign86.isNotEmpty()) {
            create("release") {
                storeFile = file(sign86.getValue("file"))
                storePassword = sign86["storePassword"]
                keyAlias = sign86["keyAlias"]
                keyPassword = sign86["keyPassword"]
            }
        }
    }

    buildTypes {
        debug {
            if (sign86.isNotEmpty()) signingConfig = signingConfigs.getByName("release")
        }
        release {
            isMinifyEnabled = false
            if (sign86.isNotEmpty()) signingConfig = signingConfigs.getByName("release")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { compose = true }
}

dependencies {
    implementation("androidx.credentials:credentials:1.5.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.5.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    // Delt kode: serveradresse, klartekstregelen, HTTP-klient, feilsvar og «i dag» (Oslo).
    implementation(project(":felles"))
    // Kryptert lagring av tokenet.
    implementation(project(":felles-android"))
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.foundation)
    implementation(libs.compose.material3)
    // Én, to eller tre ruter etter vindusstørrelsen (telefon, Fold, nettbrett).
    implementation(libs.compose.material3.windowsize)
    implementation(libs.activity.compose)
    implementation(libs.lifecycle.viewmodel.compose)
    implementation(libs.lifecycle.runtime.compose)
    implementation(libs.core.ktx)
    // play-services-location drar inn en gammel fragment-versjon; ActivityResult-API-et krever ≥ 1.3 (lintVitalRelease).
    implementation(libs.fragment.ktx)
    implementation(libs.coroutines.android)
    // «Nå»-widgeten (Glance), synk hvert 15. minutt og lokale varsler uten nett (WorkManager + AlarmManager).
    implementation(libs.glance.appwidget)
    implementation(libs.work.runtime.ktx)
    // Sanntid (WebSocket mot /api/ws).
    implementation(libs.okhttp)
    // Stedsvarsler (Geofencing API) og «legg til der jeg er nå».
    implementation(libs.play.location)
    // Tolkeren testes på JVM mot shared/testvektorer/huske-tolker.json. org.json fra Maven, fordi org.json i android.jar
    // bare er stubber i enhetstester.
    testImplementation(libs.junit)
    testImplementation(libs.org.json)
}

// Testvektorene ligger i lab/shared (to nivåer over apps/android).
tasks.withType<Test>().configureEach {
    systemProperty("homelab.repo", rootProject.projectDir.parentFile.parentFile.absolutePath)
}
