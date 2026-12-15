plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

// Byggnummeret settes av .github/actions/android-signering (ANDROID_VERSION_CODE, minutter siden 1.1.2020).
val bygg = System.getenv("ANDROID_VERSION_CODE")?.toIntOrNull() ?: 1

android {
    namespace = "no.kristo.skjold.ikoner"
    compileSdk = 36

    defaultConfig {
        applicationId = "no.kristo.skjold.ikoner"
        minSdk = 26
        targetSdk = 35
        versionCode = bygg
        versionName = "1.0.$bygg"
    }

    buildTypes {
        release {
            // Ikke krymp: launcherne henter ikonene ved navn (appfilter.xml), og da må alle bildene være med.
            isMinifyEnabled = false
            isShrinkResources = false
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
    }

    lint {
        abortOnError = false
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.foundation)
    implementation(libs.androidx.compose.material3)
}
