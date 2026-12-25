plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

// Værlaget uten server (data/Lokal.kt): modulene fra torden/src og limet lokal.js fra iOS-appen kopieres inn i appen
// (assets/lokal) når den bygges. Samme filer som iOS-appen har med seg (TordenLokal.swift), så appen er lik med og
// uten server.
abstract class KopierLokal : DefaultTask() {
    @get:InputFiles
    abstract val kilder: ConfigurableFileCollection

    @get:OutputDirectory
    abstract val ut: DirectoryProperty

    @TaskAction
    fun kopier() {
        val mappe = ut.get().asFile
        mappe.deleteRecursively()
        val lokal = File(mappe, "lokal")
        lokal.mkdirs()
        kilder.files.forEach { it.copyTo(File(lokal, it.name), overwrite = true) }
    }
}

val kopierLokal = tasks.register<KopierLokal>("kopierLokal") {
    val src = rootProject.file("../../src")
    kilder.from(listOf("hent", "tid", "met", "varsel", "kilder", "sammenligning", "nordlys", "vaerside", "vaer", "vaerappen", "steder", "bad")
        .map { File(src, "$it.js") })
    kilder.from(rootProject.file("../apple/Torden/Lokal/lokal.js"))
}

// Byggnummeret settes av .github/actions/android-signering (ANDROID_VERSION_CODE, minutter siden 1.1.2020).
val bygg = System.getenv("ANDROID_VERSION_CODE")?.toIntOrNull() ?: 1

// Versjonen er den samme som TestFlight bruker for iPhone, iPad og Mac (øverste overskrift i nyheter.md).
val versjon: String = rootProject.file("../../docs/nyheter.md").takeIf { it.exists() }?.readLines()
    ?.firstNotNullOfOrNull { Regex("""^## (\d+\.\d+\.\d+)""").find(it)?.groupValues?.get(1) } ?: "0.10.0"

android {
    sourceSets.getByName("main").java.srcDirs("../../../../sdk/android-login/common", "../../../../sdk/android-login/apps")
    namespace = "no.kristo.skjold.torden"
    compileSdk = 36

    defaultConfig {
        applicationId = "no.kristo.skjold.torden"
        minSdk = 26
        targetSdk = 35
        versionCode = bygg
        // Samme versjon som appen for iPhone, iPad og Mac: den øverste «## x.y.z» i torden/docs/nyheter.md.
        versionName = versjon
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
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

    lint {
        abortOnError = false
    }
}

androidComponents {
    onVariants { v -> v.sources.assets?.addGeneratedSourceDirectory(kopierLokal, KopierLokal::ut) }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    testImplementation("junit:junit:4.13.2")
    implementation("androidx.credentials:credentials:1.5.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.5.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation(libs.androidx.core.ktx)
    implementation("androidx.browser:browser:1.8.0")
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.foundation)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.androidx.glance.appwidget)
}
