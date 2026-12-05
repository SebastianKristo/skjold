// Ren Kotlin uten Android: nøkkel, blokker, fletting, Skjold Cloud-klienten og oppdateringssjekken.
// Testene kjører på JVM: ./gradlew :kjerne:test
plugins {
    alias(libs.plugins.kotlin.jvm)
}

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

kotlin {
    compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) }
}

dependencies {
    api(libs.kotlinx.serialization.json)
    testImplementation(libs.junit)
}

tasks.test {
    // ./gradlew :kjerne:test -DlagKotlinVektor=true skriver en ny «fraKotlin»-blokk (se KryptoTest).
    systemProperty("lagKotlinVektor", System.getProperty("lagKotlinVektor") ?: "false")
    outputs.upToDateWhen { System.getProperty("lagKotlinVektor") != "true" }
    testLogging { events("failed"); exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL }
}
