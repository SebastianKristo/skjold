plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

android {
    sourceSets.getByName("main").java.srcDirs("../../../../sdk/android-login/common", "../../../../sdk/android-login/apps")
    namespace = "no.skjold.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "no.kristo.skjold.media"
        minSdk = 26
        targetSdk = 35
        // GitHub Actions passes -PversionCode=<run number>, so every APK can be installed over the previous one
        versionCode = (project.findProperty("versionCode") as String?)?.toIntOrNull() ?: 1
        versionName = "1.0.4"
        // Målebygg: -PidSuffix=.maal installerer appen ved siden av den vanlige, uten å røre den eller dataene dens.
        (project.findProperty("idSuffix") as String?)?.let { applicationIdSuffix = it }
    }

    buildTypes {
        release {
            // R8 krymper og optimaliserer koden (app/proguard-rules.pro). Uten dette tolkes appen umodifisert på enheten.
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // Self-hosted app: sign release with the debug key unless you configure your own.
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

    testOptions.unitTests.isIncludeAndroidResources = true
    lint {
        abortOnError = false
        disable += "UnsafeOptInUsageError"
    }
}

dependencies {
    implementation("androidx.credentials:credentials:1.5.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.5.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    testImplementation("org.robolectric:robolectric:4.16.1")
    testImplementation("junit:junit:4.13.2")
    implementation(project(":core"))
    implementation(project(":player"))

    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.foundation)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material3.navigation.suite)
    implementation(libs.androidx.compose.adaptive)
    implementation(libs.androidx.compose.material.icons)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.navigation.compose)
    implementation(libs.coil.compose)
    // Passkey / Skjold-ID sign-in through Chrome Custom Tabs, QR scanning for «Koble til en enhet».
    implementation(libs.androidx.browser)
    implementation(libs.play.services.code.scanner)
    // Chromecast: Media3 CastPlayer + Cast framework (Default Media Receiver), MediaRouteButton.
    // FragmentActivity is needed by MediaRouteButton's device dialog.
    implementation(libs.media3.cast)
    implementation(libs.play.services.cast.framework)
    implementation(libs.androidx.mediarouter)
    // MediaRouteChooserDialog og MediaRouteControllerDialog arver fra AppCompat-dialogene
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.fragment.ktx)
    debugImplementation(libs.androidx.compose.ui.tooling)
}
