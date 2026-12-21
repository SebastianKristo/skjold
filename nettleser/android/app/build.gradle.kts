plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

// Byggnummeret settes av .github/actions/android-signering (ANDROID_VERSION_CODE, minutter siden 1.1.2020).
// Init-skriptet .github/android/skjold-android.gradle setter det også, men versjonsnavnet lages her.
val bygg = System.getenv("ANDROID_VERSION_CODE")?.toIntOrNull() ?: 1

android {
    sourceSets.getByName("main").java.apply {
        srcDir("../../../sdk/android-login/common")
        exclude("**/SkjoldLogin.java")
    }
    namespace = "no.kristo.skjold.nettleser"
    compileSdk = 36

    defaultConfig {
        applicationId = "no.kristo.skjold.nettleser"
        minSdk = 26
        targetSdk = 35
        versionCode = bygg
        versionName = "1.0.$bygg"
        // Bare 64-bit ARM (alle telefoner og nettbrett fra de siste årene). GeckoView har sin egen motor for hver
        // arkitektur; med alle fire ble APK-en nesten 700 MB.
        ndk { abiFilters += listOf("arm64-v8a") }
    }

    // Komprimer motoren i APK-en (mindre nedlasting; pakkes ut ved installasjon).
    packaging { jniLibs { useLegacyPackaging = true } }

    buildTypes {
        release {
            // GeckoView er stor nok fra før; ingen krymping, så navnene i Motor.kt (refleksjon) finnes i APK-en.
            isMinifyEnabled = false
            // Signeres med den felles nøkkelen i arbeidsflyten (init-skriptet). Lokalt: feilsøkingsnøkkelen.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        // GeckoView har biblioteker for alle arkitekturer. Vi beholder dem (sideloading på alle slags telefoner).
        jniLibs.useLegacyPackaging = false
    }

    lint {
        abortOnError = false
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
        freeCompilerArgs.addAll(
            "-opt-in=androidx.compose.material3.ExperimentalMaterial3Api",
            "-opt-in=androidx.compose.foundation.ExperimentalFoundationApi",
            "-opt-in=androidx.compose.foundation.layout.ExperimentalLayoutApi",
        )
    }
}

dependencies {
    implementation(project(":kjerne"))
    implementation(libs.geckoview)

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.foundation)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.kotlinx.coroutines.android)
}
